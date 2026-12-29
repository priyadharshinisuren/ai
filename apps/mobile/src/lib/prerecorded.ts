import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  AvatarScriptSegment,
  AvatarVideoChapter,
  PrerecordedAvatarVideo,
  Product,
} from '../types';
import { formatINR } from '../types';
import { getAvatar } from './avatars';

// Pre-recorded exactly-human avatar video (10-minute explaining video).
//
// A seller records (or generates with Nuance Labs / HeyGen / D-ID /
// Tavus) ONE 10-minute vertical video where a human-like avatar
// explains products. ShopOn plays it full-screen with chapters; the
// product card overlay switches at each chapter timestamp. It is
// always labelled "Pre-recorded avatar video" — never fake-live.
//
// This module is pure logic + local persistence (mock/demo mode and
// offline drafts). Real mode persists via POST /avatar-videos.

export const TARGET_DURATION_SECONDS = 600; // 10 minutes

export const formatTimecode = (totalSeconds: number): string => {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${String(sec).padStart(2, '0')}`;
};

/** Parse "2:30", "150", "2m30s" into seconds; null when unparseable. */
export function parseTimecode(input: string): number | null {
  const text = input.trim().toLowerCase();
  if (!text) return null;
  const colon = text.match(/^(\d+):([0-5]?\d)$/);
  if (colon) return parseInt(colon[1], 10) * 60 + parseInt(colon[2], 10);
  const unit = text.match(/^(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?$/);
  if (unit && (unit[1] || unit[2])) {
    return parseInt(unit[1] ?? '0', 10) * 60 + parseInt(unit[2] ?? '0', 10);
  }
  const plain = parseInt(text, 10);
  return Number.isFinite(plain) ? plain : null;
}

export const sortChapters = (
  chapters: AvatarVideoChapter[],
): AvatarVideoChapter[] =>
  [...chapters].sort((a, b) => a.startSeconds - b.startSeconds);

/** Chapter active at a playback position (last chapter that started). */
export function chapterAt(
  chapters: AvatarVideoChapter[],
  positionSeconds: number,
): AvatarVideoChapter | null {
  const sorted = sortChapters(chapters);
  let active: AvatarVideoChapter | null = sorted[0] ?? null;
  for (const chapter of sorted) {
    if (chapter.startSeconds <= positionSeconds) active = chapter;
    else break;
  }
  return active;
}

/**
 * 10-minute explaining-video script template, grounded ONLY in the
 * product facts given (title/description/price/stock). Segments:
 * hook → product explanation → demo → offer → Q&A pause → auction →
 * closing. Sellers paste this into Nuance Labs (system prompt /
 * directed lines), HeyGen/D-ID/Tavus, or read it while recording.
 * Extra products get their own explanation chapters inside the demo
 * block so the overlay card can switch per product.
 */
export function build10MinuteScript(
  products: Product[],
  avatarId = 'emma',
  offerCode?: string,
): AvatarScriptSegment[] {
  const persona = getAvatar(avatarId);
  const main = products[0];
  const mainName = main?.title ?? 'today\'s featured product';
  const mainPrice = main ? formatINR(main.pricePaise) : '';
  const compare =
    main?.compareAtPaise && main.compareAtPaise > main.pricePaise
      ? `, down from ${formatINR(main.compareAtPaise)}`
      : '';
  const description = main?.description?.trim()
    ? ` ${main.description.trim()}`
    : '';
  const stockLine =
    main && main.stock > 0 && main.stock <= 20
      ? ` Only ${main.stock} pieces are left in stock, so please do not wait too long.`
      : '';

  const segments: AvatarScriptSegment[] = [
    {
      startSeconds: 0,
      endSeconds: 40,
      title: 'Hook & welcome',
      productId: main?.id ?? null,
      script:
        `${persona.greeting} In the next ten minutes I will explain ` +
        `${mainName} in full detail — what it is, who it is for, how to ` +
        `use it, and the best price you can get it at today. Stay with ` +
        `me till the end, because there is a special offer and a live ` +
        `auction coming up. Tap the heart if you can see me clearly!`,
    },
    {
      startSeconds: 40,
      endSeconds: 160,
      title: `Product explanation — ${mainName}`,
      productId: main?.id ?? null,
      script:
        `Let us start with ${mainName}.${description} ` +
        `The price today is ${mainPrice}${compare}.${stockLine} ` +
        `I will go slowly, point by point, so you can decide with full ` +
        `confidence. If any question comes to your mind, type it in the ` +
        `comments — I will answer the most asked questions in our ` +
        `question break later in this video.`,
    },
  ];

  // Demo block 2:40–6:00 split across the attached products.
  const demoStart = 160;
  const demoEnd = 360;
  const demoProducts = products.length > 0 ? products : [undefined];
  const slice = Math.floor((demoEnd - demoStart) / demoProducts.length);
  demoProducts.forEach((product, i) => {
    const start = demoStart + i * slice;
    const end = i === demoProducts.length - 1 ? demoEnd : start + slice;
    segments.push({
      startSeconds: start,
      endSeconds: end,
      title: product
        ? `Demo — ${product.title}`
        : 'Demo — see it in action',
      productId: product?.id ?? null,
      script: product
        ? `Now watch closely. This is ${product.title}. ` +
          `${product.description?.trim() ?? ''} ` +
          `Notice the finish, the size in hand, and how simple it is to ` +
          `use every day. It is available today for ` +
          `${formatINR(product.pricePaise)}. The Buy Now button on your ` +
          `screen is for exactly this product, so you can order while ` +
          `you keep watching.`
        : 'Now watch closely while I demonstrate the product step by step.',
    });
  });

  segments.push(
    {
      startSeconds: 360,
      endSeconds: 440,
      title: 'Offer reveal',
      productId: main?.id ?? null,
      script:
        `Here is the best part. For everyone watching this video, ` +
        (offerCode
          ? `use code ${offerCode} at checkout for an extra discount. `
          : `check the live offer banner in the app for today's extra discount. `) +
        `${mainName} is ${mainPrice}${compare} before the offer. ` +
        `Shipping is a flat ₹49, and you can pay safely with UPI, card ` +
        `or netbanking through Razorpay.`,
    },
    {
      startSeconds: 440,
      endSeconds: 520,
      title: 'Q&A pause',
      productId: main?.id ?? null,
      script:
        `Question break. The most common questions are about delivery ` +
        `time, returns, and whether this is right for you. Delivery ` +
        `details and the return policy are on the product page — tap ` +
        `the product card to read them. For anything else, tap Ask ` +
        `host below this video and I will answer from the seller's ` +
        `product details right away.`,
    },
    {
      startSeconds: 520,
      endSeconds: 580,
      title: 'Auction invitation',
      productId: main?.id ?? null,
      script:
        `Feeling lucky? Selected pieces also go into our live auction, ` +
        `where bidding can start as low as ₹1. Join the live room from ` +
        `the Live tab, place your bid, and I will announce the winner ` +
        `live. Winners get their order created instantly and can pay ` +
        `from the Wins tab.`,
    },
    {
      startSeconds: 580,
      endSeconds: 600,
      title: 'Closing & call to action',
      productId: main?.id ?? null,
      script:
        `That is everything about ${mainName} — explained in full, no ` +
        `hidden details. Tap Buy Now to order at ${mainPrice}, follow ` +
        `the shop for the next video, and thank you for watching. ` +
        `Every Win Matters — see you in the next one!`,
    },
  );
  return segments;
}

export const chaptersFromScript = (
  script: AvatarScriptSegment[],
): AvatarVideoChapter[] =>
  script.map((segment) => ({
    startSeconds: segment.startSeconds,
    title: segment.title,
    productId: segment.productId ?? null,
    script: segment.script,
  }));

/**
 * Demo pre-recorded session. NO bundled fake human video: videoUrl is
 * null, so the player shows the realistic portrait poster with a
 * simulated 10-minute timeline. Clearly labelled demo everywhere.
 */
export function buildDemoPrerecordedVideo(
  products: Product[],
  sellerId = 's3',
): PrerecordedAvatarVideo {
  const picked = products.slice(0, 3);
  const script = build10MinuteScript(picked, 'emma', 'LIVE10');
  return {
    id: 'demo-prerecorded-10min',
    sellerId,
    title: 'Emma explains today\'s picks — 10 min (Emma-style preview)',
    videoUrl: null,
    posterUrl: null,
    durationSeconds: TARGET_DURATION_SECONDS,
    avatarId: 'emma',
    provider: 'portrait',
    chapters: chaptersFromScript(script),
    script,
    productIds: picked.map((p) => p.id),
    status: 'PUBLISHED',
    isDemo: true,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Auto-create Emma's 10-minute explaining show from ONE seller product
 * (uploaded image + video + description). Chapters/script are grounded
 * in the product facts; Emma voiceover TTS speaks in preview; the
 * uploaded product video/image appear in demo/explanation chapters.
 * videoUrl stays null (Emma-style preview) until a real Nuance MP4 is
 * uploaded — the product demo video is productVideoUrl, not Emma.
 */
export function buildEmmaProductVideo(
  product: Product,
  sellerId = product.sellerId,
): Omit<PrerecordedAvatarVideo, 'id' | 'createdAt'> {
  const script = build10MinuteScript([product], 'emma', 'LIVE10');
  return {
    sellerId,
    title: `Emma explains ${product.title} — 10 min video`,
    videoUrl: null,
    posterUrl: product.imageUrl ?? product.imageUrls?.[0] ?? null,
    productVideoUrl: product.videoUrl ?? null,
    productImageUrl: product.imageUrl ?? product.imageUrls?.[0] ?? null,
    durationSeconds: TARGET_DURATION_SECONDS,
    avatarId: 'emma',
    provider: 'portrait',
    chapters: chaptersFromScript(script),
    script,
    productIds: [product.id],
    status: 'PUBLISHED',
    isDemo: true,
  };
}

// --- Local persistence (mock mode + seller drafts) -------------------

const STORAGE_KEY = 'shopon.prerecordedAvatarVideos.v1';

/**
 * Repair one stored/remote video record so a stale or partial entry
 * (older app version, interrupted save) can never blank the player or
 * hide the whole list. Returns null only when there is no usable id.
 */
export function sanitizePrerecordedVideo(
  raw: Partial<PrerecordedAvatarVideo> | null | undefined,
): PrerecordedAvatarVideo | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id) return null;
  const script = Array.isArray(raw.script) ? raw.script : [];
  const chapters =
    Array.isArray(raw.chapters) && raw.chapters.length > 0
      ? raw.chapters
      : chaptersFromScript(script);
  return {
    id: raw.id,
    sellerId: raw.sellerId ?? 'demo-seller',
    title: raw.title?.trim() ? raw.title : 'Emma explains — 10 min video',
    videoUrl: raw.videoUrl ?? null,
    posterUrl: raw.posterUrl ?? null,
    productVideoUrl: raw.productVideoUrl ?? null,
    productImageUrl: raw.productImageUrl ?? null,
    durationSeconds:
      raw.durationSeconds && raw.durationSeconds > 0
        ? raw.durationSeconds
        : TARGET_DURATION_SECONDS,
    avatarId: raw.avatarId ?? 'emma',
    provider: raw.provider ?? 'portrait',
    chapters,
    script,
    productIds: Array.isArray(raw.productIds) ? raw.productIds : [],
    status: raw.status ?? 'PUBLISHED',
    isDemo: raw.isDemo ?? !raw.videoUrl,
    createdAt: raw.createdAt ?? new Date().toISOString(),
  };
}

export async function loadLocalPrerecordedVideos(): Promise<
  PrerecordedAvatarVideo[]
> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((v) => sanitizePrerecordedVideo(v as Partial<PrerecordedAvatarVideo>))
      .filter((v): v is PrerecordedAvatarVideo => v !== null);
  } catch {
    return [];
  }
}

export async function saveLocalPrerecordedVideo(
  video: PrerecordedAvatarVideo,
): Promise<PrerecordedAvatarVideo> {
  const existing = await loadLocalPrerecordedVideos();
  const next = [video, ...existing.filter((v) => v.id !== video.id)];
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(
    () => undefined,
  );
  return video;
}

export async function deleteLocalPrerecordedVideo(
  id: string,
): Promise<void> {
  const existing = await loadLocalPrerecordedVideos();
  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(existing.filter((v) => v.id !== id)),
  ).catch(() => undefined);
}

/** v0.3.8: ALL shows are pre-recorded 10-min Emma videos — one demo
 * Emma show per product so Home/Explore listings are full of
 * PRE-RECORDED 10:00 shows (no fake LIVE, no Home/10-min shows). */
export function buildDemoPrerecordedVideos(
  products: Product[],
): PrerecordedAvatarVideo[] {
  return products.slice(0, 12).map((product) => ({
    ...buildEmmaProductVideo(product),
    id: `demo-emma-${product.id}`,
    createdAt: new Date().toISOString(),
  }));
}
