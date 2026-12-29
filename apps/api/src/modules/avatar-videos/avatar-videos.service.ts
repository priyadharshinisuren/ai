import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth.types';
import type {
  CreateAvatarVideoDto,
  NuanceSessionDto,
  UpdateAvatarVideoDto,
} from './avatar-videos.dto';
import {
  TARGET_DURATION_SECONDS,
  build10MinuteScript,
  buildNuanceSystemPrompt,
  normalizeChapters,
  nuanceApiKey,
  nuanceConfigured,
  providerStatus,
  type ScriptProductFact,
} from './avatar-videos.util';

/**
 * Pre-recorded avatar videos (10-minute explaining videos) +
 * Nuance Labs (Nuance Live / Nuplex) session-token minting.
 *
 * Nuance flow (docs.nuancelabs.ai, verified 2026-12-26):
 *   1. Server mints a session token: POST https://api.nuancelabs.ai/session-tokens
 *      with Authorization: Bearer <NUANCE_LABS_API_KEY> (nk_…), body
 *      { personality: { persona_id: 'mira', system_prompt },
 *        end_user_id, expressiveness }.
 *      Response: { token: 'st_…', expires_at, warnings }.
 *   2. App creates the conversation with that token
 *      (POST /conversation), polls GET /conversation/{id}/events,
 *      and joins the LiveKit room from the `admitted` event
 *      (livekit_url + token) — native apps use LiveKit's RN library,
 *      which ShopOn already ships for live shows.
 * The API key NEVER leaves this server. Without a key (or with
 * AVATAR_PROVIDER != nuance) every endpoint degrades honestly to
 * the built-in realistic portrait presenter.
 *
 * Preview limits (documented, not hidden): English only, one API
 * persona today (Mira — Emma/Nora are NOT available via API), no
 * custom face/voice upload, visible AI label until spend threshold,
 * ~$0.10/min billed by the second (10 min ≈ $1.00 per conversation),
 * conversations up to 60 minutes, limited preview capacity.
 */
@Injectable()
export class AvatarVideosService {
  private readonly logger = new Logger(AvatarVideosService.name);

  constructor(private readonly prisma: PrismaService) {}

  providerStatus() {
    return providerStatus();
  }

  private view(row: any) {
    return {
      id: row.id,
      sellerId: row.sellerId,
      title: row.title || row.caption || 'Avatar explaining video',
      videoUrl: row.playbackUrl || null,
      posterUrl: row.thumbnailUrl ?? null,
      durationSeconds: row.durationSeconds ?? TARGET_DURATION_SECONDS,
      avatarId: row.avatarId ?? 'emma',
      provider: row.provider ?? 'upload',
      chapters: Array.isArray(row.chapters) ? row.chapters : [],
      script: Array.isArray(row.script) ? row.script : [],
      productIds: row.productIds ?? (row.productId ? [row.productId] : []),
      status: row.status ?? 'PUBLISHED',
      isDemo: false,
      createdAt: row.createdAt?.toISOString?.() ?? row.createdAt,
    };
  }

  async list(sellerId?: string) {
    const rows = await this.prisma.video.findMany({
      where: {
        kind: 'PRERECORDED_AVATAR',
        status: 'PUBLISHED',
        ...(sellerId ? { sellerId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => this.view(r));
  }

  async listMine(user: AuthUser) {
    const rows = await this.prisma.video.findMany({
      where: { kind: 'PRERECORDED_AVATAR', sellerId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => this.view(r));
  }

  async get(id: string) {
    const row = await this.prisma.video.findFirst({
      where: { id, kind: 'PRERECORDED_AVATAR' },
    });
    if (!row) throw new NotFoundException('Avatar video not found.');
    return this.view(row);
  }

  private async productFacts(
    productIds: string[],
  ): Promise<ScriptProductFact[]> {
    if (!productIds?.length) return [];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds.slice(0, 10) } },
    });
    const byId = new Map(products.map((p) => [p.id, p]));
    return productIds
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((p: any) => ({
        id: p.id,
        title: p.title,
        description: p.description,
        pricePaise: p.pricePaise,
        compareAtPaise: p.compareAtPaise,
        stock: p.stock,
      }));
  }

  async scriptTemplate(productIds: string[], offerCode?: string) {
    const facts = await this.productFacts(productIds);
    if (facts.length === 0) {
      throw new BadRequestException(
        'Give at least one valid productId to build the 10-minute script.',
      );
    }
    const script = build10MinuteScript(facts, offerCode);
    return {
      durationSeconds: TARGET_DURATION_SECONDS,
      script,
      chapters: script.map((s) => ({
        startSeconds: s.startSeconds,
        title: s.title,
        productId: s.productId ?? null,
        script: s.script,
      })),
      nuanceSystemPrompt: buildNuanceSystemPrompt({
        products: facts,
        offerCode,
      }),
    };
  }

  async create(user: AuthUser, dto: CreateAvatarVideoDto) {
    const durationSeconds = dto.durationSeconds ?? TARGET_DURATION_SECONDS;
    const productIds = dto.productIds ?? [];
    const facts = await this.productFacts(productIds);
    const script = build10MinuteScript(facts, undefined);
    const chapters = normalizeChapters(
      dto.chapters ??
        script.map((s) => ({
          startSeconds: s.startSeconds,
          title: s.title,
          productId: s.productId ?? null,
          script: s.script,
        })),
      durationSeconds,
    );
    const row = await this.prisma.video.create({
      data: {
        sellerId: user.id,
        productId: productIds[0] ?? null,
        playbackUrl: dto.videoUrl?.trim() ?? '',
        thumbnailUrl: dto.posterUrl ?? null,
        caption: dto.title.trim(),
        title: dto.title.trim(),
        kind: 'PRERECORDED_AVATAR',
        durationSeconds,
        avatarId: dto.avatarId ?? 'emma',
        provider: dto.provider ?? (dto.videoUrl ? 'upload' : 'portrait'),
        chapters: chapters as any,
        script: script as any,
        productIds,
        status: dto.status ?? 'PUBLISHED',
      },
    });
    return this.view(row);
  }

  private async owned(user: AuthUser, id: string) {
    const row = await this.prisma.video.findFirst({
      where: { id, kind: 'PRERECORDED_AVATAR' },
    });
    if (!row) throw new NotFoundException('Avatar video not found.');
    if (row.sellerId !== user.id && user.accountType !== 'ADMIN') {
      throw new ForbiddenException('This avatar video belongs to another seller.');
    }
    return row;
  }

  async update(user: AuthUser, id: string, dto: UpdateAvatarVideoDto) {
    const row = await this.owned(user, id);
    const durationSeconds = dto.durationSeconds ?? row.durationSeconds ?? TARGET_DURATION_SECONDS;
    const updated = await this.prisma.video.update({
      where: { id },
      data: {
        ...(dto.title ? { title: dto.title.trim(), caption: dto.title.trim() } : {}),
        ...(dto.videoUrl !== undefined
          ? { playbackUrl: dto.videoUrl?.trim() ?? '' }
          : {}),
        ...(dto.posterUrl !== undefined ? { thumbnailUrl: dto.posterUrl } : {}),
        durationSeconds,
        ...(dto.avatarId ? { avatarId: dto.avatarId } : {}),
        ...(dto.provider ? { provider: dto.provider } : {}),
        ...(dto.chapters
          ? { chapters: normalizeChapters(dto.chapters, durationSeconds) as any }
          : {}),
        ...(dto.productIds
          ? { productIds: dto.productIds, productId: dto.productIds[0] ?? null }
          : {}),
        ...(dto.status ? { status: dto.status } : {}),
      },
    });
    return this.view(updated);
  }

  async remove(user: AuthUser, id: string) {
    await this.owned(user, id);
    await this.prisma.video.delete({ where: { id } });
    return { deleted: true, id };
  }

  /**
   * Mint a Nuance Live session token server-side. Returns
   * configured:false + portrait fallback when Nuance is not set up —
   * never throws for missing config, never leaks the API key.
   */
  async mintNuanceSession(user: AuthUser, dto: NuanceSessionDto) {
    const status = providerStatus();
    if (!nuanceConfigured()) {
      return {
        configured: false as const,
        provider: status.provider,
        fallback: 'portrait' as const,
        message:
          'Nuance Labs is not configured on the API. Set AVATAR_PROVIDER=nuance and NUANCE_LABS_API_KEY in apps/api/.env, then restart the API. The realistic portrait presenter is used until then.',
      };
    }
    const facts = await this.productFacts(dto.productIds ?? []);
    const profile = await this.prisma.sellerProfile.findUnique({
      where: { userId: user.id },
    });
    const apiBase = (
      process.env.NUANCE_API_URL ?? 'https://api.nuancelabs.ai'
    ).replace(/\/$/, '');
    // Nuance end_user_id: letters/digits/_ . : - up to 128 chars,
    // never an email/name — send a hash of our user id.
    const endUserId = `shopon_${createHash('sha256')
      .update(user.id)
      .digest('hex')
      .slice(0, 32)}`;
    const expressiveness =
      typeof dto.expressiveness === 'number'
        ? Math.min(2, Math.max(0, dto.expressiveness))
        : 1;
    let response: Response;
    try {
      response = await fetch(`${apiBase}/session-tokens`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${nuanceApiKey()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personality: {
            persona_id: status.personaId,
            system_prompt: buildNuanceSystemPrompt({
              shopName: profile?.shopName ?? null,
              products: facts,
              offerCode: dto.offerCode,
            }),
          },
          expressiveness,
          end_user_id: endUserId,
        }),
      });
    } catch (error) {
      this.logger.error(`Nuance session-token request failed: ${String(error)}`);
      throw new ServiceUnavailableException(
        'Could not reach Nuance Labs. Check NUANCE_API_URL / network, or use the portrait presenter.',
      );
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      this.logger.error(
        `Nuance session-token refused: ${response.status} ${detail.slice(0, 300)}`,
      );
      throw new ServiceUnavailableException(
        `Nuance Labs refused the session token (${response.status}). Check the API key, credits and persona in platform.nuancelabs.ai.`,
      );
    }
    const data = (await response.json()) as {
      token: string;
      expires_at?: string;
      warnings?: string[];
    };
    return {
      configured: true as const,
      provider: 'nuance' as const,
      sessionToken: data.token,
      expiresAt: data.expires_at ?? null,
      warnings: data.warnings ?? [],
      apiBaseUrl: apiBase,
      personaId: status.personaId,
      nextStep:
        'App: POST /conversation with this session token as Bearer, poll GET /conversation/{id}/events, then join the LiveKit room from the admitted event (livekit_url + token) and publish the microphone. Record that session (with consent/labels) to produce the 10-minute pre-recorded MP4, or upload an MP4 directly.',
    };
  }
}
