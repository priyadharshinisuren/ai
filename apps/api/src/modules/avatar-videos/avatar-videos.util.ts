// Pure helpers for pre-recorded avatar videos + provider config.
// No Nest/DB deps so scripts can import the compiled dist copy.

export const TARGET_DURATION_SECONDS = 600; // 10 minutes

export type AvatarProviderKind =
  | 'nuance'
  | 'heygen'
  | 'did'
  | 'tavus'
  | 'portrait';

export interface AvatarChapterInput {
  startSeconds: number;
  title: string;
  productId?: string | null;
  script?: string;
}

export interface AvatarScriptSegment {
  startSeconds: number;
  endSeconds: number;
  title: string;
  script: string;
  productId?: string | null;
}

export interface ScriptProductFact {
  id?: string;
  title: string;
  description?: string;
  pricePaise: number;
  compareAtPaise?: number | null;
  stock?: number;
}

const inr = (paise: number) =>
  `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;

/** Which avatar provider the API is configured for (env-driven). */
export function avatarProviderFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): AvatarProviderKind {
  const raw = (env.AVATAR_PROVIDER ?? 'portrait').trim().toLowerCase();
  if (raw === 'nuance' || raw === 'nuance-labs' || raw === 'nuplex')
    return 'nuance';
  if (raw === 'heygen' || raw === 'did' || raw === 'tavus') return raw;
  return 'portrait';
}

export function nuanceApiKey(env: NodeJS.ProcessEnv = process.env): string {
  // NUANCE_LABS_API_KEY is the ShopOn name; NUANCE_API_KEY matches
  // Nuance's own docs examples. Either works, server-side only.
  return (env.NUANCE_LABS_API_KEY ?? env.NUANCE_API_KEY ?? '').trim();
}

export function nuanceConfigured(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return avatarProviderFromEnv(env) === 'nuance' && nuanceApiKey(env).length > 0;
}

export function providerStatus(env: NodeJS.ProcessEnv = process.env) {
  const provider = avatarProviderFromEnv(env);
  const configured =
    provider === 'portrait'
      ? true
      : provider === 'nuance'
        ? nuanceConfigured(env)
        : Boolean(
            env[
              provider === 'heygen'
                ? 'HEYGEN_API_KEY'
                : provider === 'did'
                  ? 'DID_API_KEY'
                  : 'TAVUS_API_KEY'
            ]?.trim(),
          );
  return {
    provider,
    configured,
    nuanceConfigured: nuanceConfigured(env),
    fallback: 'portrait' as const,
    personaId: env.NUANCE_PERSONA_ID?.trim() || 'mira',
    notes:
      provider === 'nuance' && !configured
        ? 'Set AVATAR_PROVIDER=nuance and NUANCE_LABS_API_KEY in apps/api/.env (never in the mobile app). Until then the realistic portrait presenter is used.'
        : 'Portrait presenter always available as fallback.',
  };
}

/**
 * System prompt for a Nuance Labs persona acting as ShopOn seller
 * host. Grounded only in the product facts passed in; English only
 * (Nuance Live preview limitation). Keep under Nuance's 20k limit.
 */
export function buildNuanceSystemPrompt(input: {
  shopName?: string | null;
  products: ScriptProductFact[];
  offerCode?: string;
}): string {
  const lines = input.products.map(
    (p) =>
      `- ${p.title}: ${inr(p.pricePaise)}` +
      (p.compareAtPaise && p.compareAtPaise > p.pricePaise
        ? ` (was ${inr(p.compareAtPaise)})`
        : '') +
      (p.description ? `. ${p.description}` : ''),
  );
  return [
    `You are Emma, the friendly live-shopping host for ${input.shopName ?? 'a ShopOn seller'} on ShopOn, a live shopping app.`,
    'You explain products clearly in simple English, one product at a time, like a 10-minute product explaining video: hook, explanation, demo, offer, questions, auction invitation, closing.',
    'Only state facts listed below. If a customer asks something not listed, say the seller has not specified that yet and suggest checking the product page. Never invent prices, specs, delivery times or discounts.',
    input.offerCode
      ? `Today's offer code is ${input.offerCode}. Mention it during the offer segment.`
      : 'Mention any live offer shown in the app; do not invent a code.',
    'Shipping is a flat ₹49. Payment is by UPI, card or netbanking through Razorpay. Tell viewers to tap Buy Now on the product card to order.',
    'Speak in short plain sentences. No lists, headings, emoji or links — everything you say is spoken aloud.',
    'Products you may talk about:',
    ...lines,
  ]
    .join('\n')
    .slice(0, 19000);
}

/** 10-minute explaining-video script (server mirror of mobile lib). */
export function build10MinuteScript(
  products: ScriptProductFact[],
  offerCode?: string,
): AvatarScriptSegment[] {
  const main = products[0];
  const mainName = main?.title ?? "today's featured product";
  const mainPrice = main ? inr(main.pricePaise) : '';
  const compare =
    main?.compareAtPaise && main.compareAtPaise > main.pricePaise
      ? `, down from ${inr(main.compareAtPaise)}`
      : '';
  const segments: AvatarScriptSegment[] = [
    {
      startSeconds: 0,
      endSeconds: 40,
      title: 'Hook & welcome',
      productId: main?.id ?? null,
      script: `Hi everyone, I am Emma, your ShopOn presenter! In the next ten minutes I will explain ${mainName} in full detail, with a special offer and auction invitation at the end.`,
    },
    {
      startSeconds: 40,
      endSeconds: 160,
      title: `Product explanation — ${mainName}`,
      productId: main?.id ?? null,
      script: `Let us start with ${mainName}. ${main?.description ?? ''} The price today is ${mainPrice}${compare}. Type questions in the comments; I will answer the most asked ones in the question break.`,
    },
  ];
  const demoProducts: (ScriptProductFact | undefined)[] =
    products.length > 0 ? products : [undefined];
  const slice = Math.floor(200 / demoProducts.length);
  demoProducts.forEach((product, i) => {
    segments.push({
      startSeconds: 160 + i * slice,
      endSeconds: i === demoProducts.length - 1 ? 360 : 160 + (i + 1) * slice,
      title: product ? `Demo — ${product.title}` : 'Demo — see it in action',
      productId: product?.id ?? null,
      script: product
        ? `Now watch closely. This is ${product.title}. ${product.description ?? ''} It is available today for ${inr(product.pricePaise)}. The Buy Now button is for exactly this product.`
        : 'Now watch closely while I demonstrate the product step by step.',
    });
  });
  segments.push(
    {
      startSeconds: 360,
      endSeconds: 440,
      title: 'Offer reveal',
      productId: main?.id ?? null,
      script: offerCode
        ? `Use code ${offerCode} at checkout for an extra discount. ${mainName} is ${mainPrice}${compare} before the offer. Shipping is a flat ₹49.`
        : `Check the live offer banner for today's extra discount. ${mainName} is ${mainPrice}${compare}. Shipping is a flat ₹49.`,
    },
    {
      startSeconds: 440,
      endSeconds: 520,
      title: 'Q&A pause',
      productId: main?.id ?? null,
      script:
        'Question break. Delivery and returns are on the product page. Tap Ask host below the video for anything else and I will answer from the seller product details.',
    },
    {
      startSeconds: 520,
      endSeconds: 580,
      title: 'Auction invitation',
      productId: main?.id ?? null,
      script:
        'Selected pieces also go into our live auction, where bidding can start as low as ₹1. Join the live room from the Live tab to bid.',
    },
    {
      startSeconds: 580,
      endSeconds: 600,
      title: 'Closing & call to action',
      productId: main?.id ?? null,
      script: `That is everything about ${mainName}. Tap Buy Now to order at ${mainPrice}, follow the shop, and thank you for watching. Every Win Matters!`,
    },
  );
  return segments;
}

export function normalizeChapters(
  chapters: AvatarChapterInput[] | undefined,
  durationSeconds: number,
): AvatarChapterInput[] {
  const cleaned = (chapters ?? [])
    .filter((c) => c && typeof c.title === 'string' && c.title.trim())
    .map((c) => ({
      startSeconds: Math.min(
        Math.max(0, Math.floor(c.startSeconds || 0)),
        Math.max(0, durationSeconds - 1),
      ),
      title: c.title.trim().slice(0, 160),
      productId: c.productId ?? null,
      script: c.script?.slice(0, 2000),
    }))
    .sort((a, b) => a.startSeconds - b.startSeconds);
  return cleaned.length > 0
    ? cleaned
    : [{ startSeconds: 0, title: 'Introduction', productId: null }];
}
