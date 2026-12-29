import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AvatarPersona } from '../types';

// AI avatar presenter catalog. Mirrors the API contract (GET /avatars).
// Aria/Kabir/Meera/Sana are realistic human portrait presenters
// (bundled photos in assets/avatars, animated by AnimatedAvatar);
// Pip stays as the cute mascot option. The `look` block is the
// client-only cartoon drawing detail (Pip + fallback) — API personas
// arrive without it and are merged back via normalizeAvatarPersona().
// Default presenter: Aria.

export const DEFAULT_AVATAR_ID = 'aria';

export const AVATARS: AvatarPersona[] = [
  {
    id: 'emma',
    name: 'Emma',
    label: 'Emma-style Preview Host',
    personality: 'Warm exactly-human explaining host',
    specialty: 'Pre-recorded explaining videos',
    description:
      'Emma-style preview presenter (long dark wavy hair, lavender sweater, warm home) for 10-minute pre-recorded explaining videos. Built-in portrait is an Emma-style preview, not an actual Nuance Labs recording.',
    greeting: "Hi everyone, I'm Emma! Let me explain this for you.",
    voice: { pitch: 1.08, rate: 0.97 },
    colors: { primary: '#8b5cf6', secondary: '#c4b5fd' },
    accessory: '💜',
    look: { hairStyle: 'long', hairColor: '#3a2418', skinTone: '#ffe0cc' },
  },
  {
    id: 'aria',
    name: 'Aria',
    label: 'Friendly Host',
    personality: 'Warm, friendly & upbeat',
    specialty: 'Fashion & beauty',
    description:
      'Your friendly ShopOn host — warm, upbeat and always happy to help you find a deal.',
    greeting: "Hi there! I'm Aria, your friendly ShopOn host!",
    voice: { pitch: 1.05, rate: 0.98 },
    colors: { primary: '#f4005f', secondary: '#ff8fab' },
    accessory: '🎀',
    look: { hairStyle: 'long', hairColor: '#3b1030', skinTone: '#ffe0cc' },
  },
  {
    id: 'kabir',
    name: 'Kabir',
    label: 'Energetic Host',
    personality: 'High-energy & fun',
    specialty: 'Deals & auctions',
    description:
      'High-energy live host who brings the hype to every drop and auction.',
    greeting: "Yo! Kabir here — let's find you a deal!",
    voice: { pitch: 0.9, rate: 1.02 },
    colors: { primary: '#2563eb', secondary: '#38bdf8' },
    accessory: '🎤',
    look: { hairStyle: 'short', hairColor: '#1f2937', skinTone: '#f2c79b' },
  },
  {
    id: 'meera',
    name: 'Meera',
    label: 'Calm Expert',
    personality: 'Calm, clear & expert',
    specialty: 'Beauty & skincare',
    description:
      'Calm product expert who walks you through the details, specs and fine print.',
    greeting: "Hello, I'm Meera. I'll walk you through the details.",
    voice: { pitch: 1.0, rate: 0.9 },
    colors: { primary: '#059669', secondary: '#6ee7b7' },
    accessory: '🌿',
    look: {
      hairStyle: 'bun',
      hairColor: '#111827',
      skinTone: '#e8b48c',
      glasses: true,
    },
  },
  {
    id: 'sana',
    name: 'Sana',
    label: 'Home & Gifting Host',
    personality: 'Warm, thoughtful & homely',
    specialty: 'Home & gifting',
    description:
      'Warm home-and-gifting host who helps you pick the perfect gift and cosy home finds.',
    greeting: "Hello! I'm Sana — let's find something lovely for your home!",
    voice: { pitch: 1.02, rate: 0.95 },
    colors: { primary: '#d97706', secondary: '#fbbf24' },
    accessory: '🏡',
    look: { hairStyle: 'long', hairColor: '#241423', skinTone: '#f0c297' },
  },
  {
    id: 'pip',
    name: 'Pip',
    label: 'Cute Mascot',
    personality: 'Cute, playful & cheerful',
    specialty: 'Fun finds & collectibles',
    description:
      'ShopOn’s cute mascot buddy — playful, cheerful and full of surprises.',
    greeting: "Hiya! I'm Pip, your pocket shopping buddy!",
    voice: { pitch: 1.25, rate: 1.0 },
    colors: { primary: '#f59e0b', secondary: '#fcd34d' },
    accessory: '⭐',
    look: {
      hairStyle: 'none',
      hairColor: '#b45309',
      skinTone: '#fff3c4',
      mascot: true,
    },
  },
];

/** Persona by id; unknown/missing ids fall back to the default (Aria). */
export const getAvatar = (id?: string | null): AvatarPersona =>
  AVATARS.find((a) => a.id === id) ?? AVATARS[0];

export const isAvatarId = (id?: string | null): id is string =>
  AVATARS.some((a) => a.id === id);

// --- Realistic human portraits (bundled, work offline/mock) --------
// 800x1000 JPEGs in assets/avatars. Pip has no portrait (mascot art).
const PORTRAITS: Record<string, number> = {
  emma: require('../../assets/avatars/emma.jpg'),
  aria: require('../../assets/avatars/aria.jpg'),
  kabir: require('../../assets/avatars/kabir.jpg'),
  meera: require('../../assets/avatars/meera.jpg'),
  sana: require('../../assets/avatars/sana.jpg'),
};

export const getAvatarPortrait = (id?: string | null): number | null =>
  (id && PORTRAITS[id]) || null;

export const isHumanAvatar = (id?: string | null): boolean =>
  getAvatarPortrait(id) !== null;

/**
 * Mouth centre as a fraction of the square cover-cropped portrait
 * frame, tuned per photo so the subtle lip-sync overlay sits on the
 * lips. x/y in 0..1 of the rendered square.
 */
const MOUTH_ANCHORS: Record<string, { x: number; y: number; w: number }> = {
  emma: { x: 0.5, y: 0.42, w: 0.14 },
  aria: { x: 0.5, y: 0.444, w: 0.15 },
  kabir: { x: 0.505, y: 0.42, w: 0.14 },
  meera: { x: 0.5, y: 0.506, w: 0.15 },
  sana: { x: 0.5, y: 0.519, w: 0.15 },
};

export const getAvatarMouthAnchor = (id?: string | null) =>
  (id && MOUTH_ANCHORS[id]) || { x: 0.5, y: 0.47, w: 0.15 };

/**
 * Merge an API persona (no `look`, possibly partial during rollout) over
 * the local catalog entry so drawing/voice always have complete data.
 * API fields win over catalog fields.
 */
export function normalizeAvatarPersona(
  raw?: Partial<AvatarPersona> | null,
  fallbackId?: string | null,
): AvatarPersona {
  const base = getAvatar(raw?.id ?? fallbackId);
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    id: raw.id ?? base.id,
    voice: { ...base.voice, ...(raw.voice ?? {}) },
    colors: { ...base.colors, ...(raw.colors ?? {}) },
    specialty: raw.specialty ?? base.specialty,
    look: raw.look ?? base.look,
  };
}

// --- Persisted choices (AsyncStorage, settings.ts pattern) ---
// Customer presenter choice is per product and device-local in both
// modes (no API endpoint for it); the seller default is persisted via
// PATCH /seller/avatar in real mode and cached here for mock/demo mode.

const choiceKey = (productId: string) => `shopon.avatarChoice.${productId}`;
const SELLER_DEFAULT_KEY = 'shopon.sellerDefaultAvatarId';

export async function getSavedAvatarChoice(
  productId: string,
): Promise<string | null> {
  try {
    const saved = await AsyncStorage.getItem(choiceKey(productId));
    return isAvatarId(saved) ? saved : null;
  } catch {
    return null; // storage unavailable: product/default avatar still works
  }
}

export async function saveAvatarChoice(
  productId: string,
  avatarId: string,
): Promise<void> {
  if (!isAvatarId(avatarId)) return;
  await AsyncStorage.setItem(choiceKey(productId), avatarId).catch(
    () => undefined,
  );
}

export async function getSavedSellerDefaultAvatarId(): Promise<string | null> {
  try {
    const saved = await AsyncStorage.getItem(SELLER_DEFAULT_KEY);
    return isAvatarId(saved) ? saved : null;
  } catch {
    return null;
  }
}

export async function saveSellerDefaultAvatarId(
  avatarId: string,
): Promise<void> {
  if (!isAvatarId(avatarId)) return;
  await AsyncStorage.setItem(SELLER_DEFAULT_KEY, avatarId).catch(
    () => undefined,
  );
}
