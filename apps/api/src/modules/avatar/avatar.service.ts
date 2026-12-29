import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth.types';
import {
  productSummary,
  sellerSummarySelect,
} from '../catalog/catalog.views';
import { OffersService, offerSummary } from '../offers/offers.service';
import {
  AVATARS,
  DEFAULT_AVATAR_ID,
  answerProductQuestion,
  generateAvatarScript,
  getAvatar,
  normalizeAvatarId,
  productHighlights,
  type AvatarPersona,
  type ProductFacts,
} from './avatar.util';

/**
 * AI avatar presenters (Aria/Kabir/Meera/Pip — see avatar.util catalog)
 * + grounded product Q&A.
 *
 * Answers are grounded in the product row + active offers only. When
 * GEMINI_API_KEY or OPENAI_API_KEY is configured, an LLM rephrases with
 * a strict "use only these facts" prompt; any error/timeout falls back
 * to the rule-based answer. Every Q&A is persisted to product_questions.
 */
@Injectable()
export class AvatarService {
  private readonly logger = new Logger(AvatarService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly offers: OffersService,
  ) {}

  private async loadProduct(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { seller: { select: sellerSummarySelect } },
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  private async facts(
    product: Awaited<ReturnType<AvatarService['loadProduct']>>,
  ): Promise<{ facts: ProductFacts; offers: ReturnType<typeof offerSummary>[] }> {
    const { items } = await this.offers.listLive({
      sellerId: product.sellerId,
      productId: product.id,
    });
    // listLive with sellerId+productId returns seller offers that are
    // unscoped or scoped to this product.
    const facts: ProductFacts = {
      title: product.title,
      brand: product.brand,
      type: product.type,
      category: product.category,
      description: product.description,
      pricePaise: product.pricePaise,
      compareAtPaise: product.compareAtPaise,
      stock: product.stock,
      rating: product.rating,
      ratingCount: product.ratingCount,
      auctionStartPricePaise: product.auctionStartPricePaise,
      auctionIncrementPaise: product.auctionIncrementPaise,
      sellerShopName: product.seller.sellerProfile?.shopName ?? null,
      offers: items.map((o) => ({
        code: o.code,
        title: o.title,
        kind: o.kind,
        value: o.value,
        minOrderPaise: o.minOrderPaise,
      })),
    };
    return { facts, offers: items };
  }

  /** GET /avatars — public persona catalog for the picker UI. */
  listAvatars() {
    return { items: AVATARS, defaultId: DEFAULT_AVATAR_ID };
  }

  /** Validate a client-supplied avatarId (legacy 'mia' -> 'aria'). */
  private requireAvatar(avatarId?: string): AvatarPersona | null {
    if (avatarId === undefined || avatarId === '') return null;
    const normalized = normalizeAvatarId(avatarId);
    if (!normalized) {
      throw new BadRequestException(
        `Invalid avatarId "${avatarId}". Valid ids: ${AVATARS.map((a) => a.id).join(', ')}.`,
      );
    }
    return getAvatar(normalized);
  }

  /**
   * GET /products/:id/avatar — presenter card + script. Defaults to the
   * product's own avatar (script cached on the product row); ?avatarId=
   * is a shopper preview override: script is generated fresh for that
   * persona, never cached and never persisted on the product. Only the
   * owner/admin may force a cached-script regeneration via ?refresh=1.
   */
  async getAvatar(
    id: string,
    refresh: boolean,
    user?: AuthUser | null,
    avatarId?: string,
  ) {
    const preview = this.requireAvatar(avatarId);
    const product = await this.loadProduct(id);
    const productAvatar = getAvatar(product.avatarId);
    const avatar = preview ?? productAvatar;
    const isPreview = avatar.id !== productAvatar.id;
    const { facts, offers } = await this.facts(product);
    let script: string;
    if (isPreview) {
      script = generateAvatarScript(facts, avatar);
    } else {
      const canRefresh =
        refresh &&
        user !== null &&
        user !== undefined &&
        (user.id === product.sellerId || user.accountType === 'ADMIN');
      // A cached script that doesn't name this avatar predates avatar
      // selection (legacy "Mia" script) or an avatar switch — regenerate.
      script =
        product.avatarScript && product.avatarScript.includes(avatar.name)
          ? product.avatarScript
          : '';
      if (!script || canRefresh) {
        script = generateAvatarScript(facts, avatar);
        await this.prisma.product
          .update({ where: { id }, data: { avatarScript: script } })
          .catch(() => undefined);
      }
    }
    return {
      productId: product.id,
      avatar,
      availableAvatars: AVATARS,
      script,
      highlights: productHighlights(facts),
      product: productSummary(product),
      offers,
    };
  }

  /**
   * POST /products/:id/ask — grounded answer, persisted with the avatar
   * that answered (shopper's choice, else the product's own avatar).
   */
  async ask(user: AuthUser, id: string, question: string, avatarId?: string) {
    const chosen = this.requireAvatar(avatarId);
    const product = await this.loadProduct(id);
    const avatar = chosen ?? getAvatar(product.avatarId);
    const { facts } = await this.facts(product);
    const rule = answerProductQuestion(facts, question, avatar);
    let answer = rule.answer;
    let source: 'rule' | 'llm' = 'rule';
    const llm = await this.tryLlmAnswer(facts, question, rule.answer, avatar).catch(
      () => null,
    );
    if (llm) {
      answer = llm;
      source = 'llm';
    }
    await this.prisma.productQuestion
      .create({
        data: {
          productId: id,
          userId: user.id,
          question,
          answer,
          source,
          avatarId: avatar.id,
        },
      })
      .catch(() => undefined);
    return { answer, source, grounded: true as const, avatar };
  }

  /** GET /products/:id/questions — recent Q&A for the product page. */
  async listQuestions(id: string, limit = 20) {
    await this.loadProduct(id);
    const rows = await this.prisma.productQuestion.findMany({
      where: { productId: id },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 50),
      select: {
        id: true,
        question: true,
        answer: true,
        source: true,
        avatarId: true,
        createdAt: true,
      },
    });
    return { items: rows };
  }

  /**
   * Optional LLM rephrase with strict grounding. Returns null (caller
   * falls back to rules) when no key is set or anything goes wrong.
   */
  private async tryLlmAnswer(
    facts: ProductFacts,
    question: string,
    ruleAnswer: string,
    avatar: AvatarPersona,
  ): Promise<string | null> {
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    const openaiKey = process.env.OPENAI_API_KEY?.trim();
    if (!geminiKey && !openaiKey) return null;
    const prompt = [
      `You are ${avatar.name}, a ShopOn product presenter (${avatar.personality}).`,
      'Answer in that persona\'s tone, but never let tone change the facts.',
      'Answer the shopper question using ONLY the product facts JSON below.',
      'Never invent specs, warranty, delivery times, materials, sizes or',
      'anything not in the facts. If the facts do not answer the question,',
      'reply exactly: "The seller hasn\'t specified that yet — you can',
      'message the seller to ask." Keep it to 1-3 short sentences.',
      `Facts: ${JSON.stringify(facts)}`,
      `Question: ${question}`,
    ].join('\n');
    try {
      const text = geminiKey
        ? await this.callGemini(geminiKey, prompt)
        : await this.callOpenAi(openaiKey!, prompt);
      const clean = text?.trim();
      if (!clean || clean.length > 1000) return null;
      // Guardrail: if rules said "not specified", the LLM must not
      // hallucinate a spec — only accept its answer if it agrees.
      if (
        ruleAnswer.includes("hasn't specified") &&
        !clean.includes("hasn't specified")
      ) {
        return null;
      }
      return clean;
    } catch (err) {
      this.logger.warn(`LLM Q&A failed, using rules: ${String(err)}`);
      return null;
    }
  }

  private async callGemini(apiKey: string, prompt: string): Promise<string | null> {
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.0-flash';
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    return body.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
  }

  private async callOpenAi(apiKey: string, prompt: string): Promise<string | null> {
    const model = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 200,
        temperature: 0.2,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return body.choices?.[0]?.message?.content ?? null;
  }
}
