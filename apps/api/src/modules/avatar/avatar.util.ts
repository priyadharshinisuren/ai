// Pure grounded product Q&A + avatar script generation. No Nest/DB deps
// so scripts/feature-smoke-test.mjs can import the compiled dist copy.
//
// Grounding rule: answers come ONLY from the product facts passed in
// (title/brand/type/category/description/price/stock/rating/offers and
// the flat ₹49 shipping). Anything not specified gets an honest
// "seller hasn't specified" answer — specs are never invented. The
// chosen avatar persona only changes greeting/tone phrasing, never facts.

export interface AvatarOfferFact {
  code: string;
  title: string;
  kind: 'PERCENT' | 'FLAT';
  value: number;
  minOrderPaise: number;
}

export interface ProductFacts {
  title: string;
  brand: string;
  type: string;
  category: string;
  description: string;
  pricePaise: number;
  compareAtPaise: number | null;
  stock: number;
  rating: number;
  ratingCount: number;
  auctionStartPricePaise: number | null;
  auctionIncrementPaise: number | null;
  sellerShopName?: string | null;
  offers?: AvatarOfferFact[];
}

export const SHIPPING_PAISE_FACT = 4900; // ₹49 flat (orders.service)

// ---------------------------------------------------------------------------
// Avatar catalog — fixed ids; sellers pick a default, products carry one,
// and shoppers can preview/ask with any of them. `voice` drives mobile TTS
// pitch/rate; `colors`/`accessory` drive the presenter card art.
// ---------------------------------------------------------------------------

export type AvatarId = 'emma' | 'aria' | 'kabir' | 'meera' | 'sana' | 'pip';

export interface AvatarPersona {
  id: AvatarId;
  name: string;
  label: string;
  personality: string;
  specialty: string;
  description: string;
  greeting: string;
  voice: { pitch: number; rate: number };
  colors: { primary: string; secondary: string };
  accessory: string;
}

export const DEFAULT_AVATAR_ID: AvatarId = 'aria';

export const AVATARS: AvatarPersona[] = [
  {
    id: 'emma',
    name: 'Emma',
    label: 'Emma-style Preview Host',
    personality: 'Warm exactly-human explaining host — lavender sweater, cosy home',
    specialty: 'Pre-recorded explaining videos',
    description:
      'Emma-style preview presenter for 10-minute pre-recorded explaining videos. This built-in portrait is an Emma-style preview, not an actual Nuance Labs recording; sellers can replace it with their real Nuance Emma/Nora recording upload.',
    greeting: "Hi everyone, I'm Emma! Let me explain this for you.",
    voice: { pitch: 1.08, rate: 0.97 },
    colors: { primary: '#8b5cf6', secondary: '#c4b5fd' },
    accessory: '💜',
  },
  {
    id: 'aria',
    name: 'Aria',
    label: 'AI Avatar Presenter',
    personality: 'Friendly female host — warm and cheerful',
    specialty: 'Fashion & beauty',
    description:
      'A warm, cheerful host who presents every product like a friendly recommendation.',
    greeting: "Hi everyone, I'm Aria, your ShopOn presenter!",
    voice: { pitch: 1.1, rate: 1.0 },
    colors: { primary: '#f4005f', secondary: '#ff8fab' },
    accessory: '🎀',
  },
  {
    id: 'kabir',
    name: 'Kabir',
    label: 'AI Avatar Presenter',
    personality: 'Energetic male host — hype and auction energy',
    specialty: 'Deals & auctions',
    description:
      'A high-energy auction host who brings the hype and keeps the bids flying.',
    greeting: "What's up, ShopOn fam! Kabir here — let's GO!",
    voice: { pitch: 0.85, rate: 1.08 },
    colors: { primary: '#2563eb', secondary: '#38bdf8' },
    accessory: '🎤',
  },
  {
    id: 'meera',
    name: 'Meera',
    label: 'AI Avatar Presenter',
    personality: 'Calm expert — measured and trustworthy',
    specialty: 'Beauty & skincare',
    description:
      'A calm, knowledgeable expert who walks through the details you can trust.',
    greeting: "Hello, I'm Meera. Let's take a careful look together.",
    voice: { pitch: 1.0, rate: 0.92 },
    colors: { primary: '#059669', secondary: '#6ee7b7' },
    accessory: '🌿',
  },
  {
    id: 'sana',
    name: 'Sana',
    label: 'AI Avatar Presenter',
    personality: 'Warm home & gifting host — thoughtful and homely',
    specialty: 'Home & gifting',
    description:
      'A warm home-and-gifting host who helps you pick the perfect gift and cosy home finds.',
    greeting: "Hello! I'm Sana — let's find something lovely for your home!",
    voice: { pitch: 1.02, rate: 0.95 },
    colors: { primary: '#d97706', secondary: '#fbbf24' },
    accessory: '🏡',
  },
  {
    id: 'pip',
    name: 'Pip',
    label: 'AI Avatar Presenter',
    personality: 'Cute mascot — playful and fun',
    specialty: 'Fun finds & collectibles',
    description:
      'A cute, playful mascot who makes shopping feel like a little celebration.',
    greeting: "Hiya! I'm Pip! ⭐ Let's peek at something fun!",
    voice: { pitch: 1.35, rate: 1.05 },
    colors: { primary: '#f59e0b', secondary: '#fcd34d' },
    accessory: '⭐',
  },
];

export const AVATAR_IDS = AVATARS.map((a) => a.id) as AvatarId[];

/** Accepted client inputs: catalog ids + legacy 'mia' (-> 'aria'). */
export const AVATAR_ID_INPUTS = [...AVATAR_IDS, 'mia'] as const;

/** True only for a real catalog id (legacy 'mia' is NOT a catalog id). */
export function isAvatarId(value: unknown): value is AvatarId {
  return (
    typeof value === 'string' &&
    (AVATAR_IDS as string[]).includes(value.trim().toLowerCase())
  );
}

/**
 * Normalize a client-supplied avatar id: catalog ids pass through, the
 * legacy presenter name 'mia' maps to 'aria', anything else is null
 * (callers turn that into a 400). Case/whitespace tolerant.
 */
export function normalizeAvatarId(value: unknown): AvatarId | null {
  if (typeof value !== 'string') return null;
  const id = value.trim().toLowerCase();
  if (id === 'mia') return 'aria';
  return isAvatarId(id) ? id : null;
}

/** Resolve any stored/supplied id to a persona; unknown/missing -> Aria. */
export function getAvatar(id?: string | null): AvatarPersona {
  const normalized = normalizeAvatarId(id ?? undefined);
  return (
    AVATARS.find((a) => a.id === normalized) ??
    AVATARS.find((a) => a.id === DEFAULT_AVATAR_ID)!
  );
}

/** Accept a persona object or an id wherever an avatar is taken. */
export type AvatarInput = AvatarPersona | AvatarId | string | null | undefined;

function resolveAvatar(input?: AvatarInput): AvatarPersona {
  if (input && typeof input === 'object') return getAvatar(input.id);
  return getAvatar(input ?? undefined);
}

export function formatRupees(paise: number): string {
  const rupees = paise / 100;
  return (
    '₹' +
    rupees.toLocaleString('en-IN', {
      minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
      maximumFractionDigits: 2,
    })
  );
}

function discountPercent(p: ProductFacts): number | null {
  if (!p.compareAtPaise || p.compareAtPaise <= p.pricePaise) return null;
  return Math.round((1 - p.pricePaise / p.compareAtPaise) * 100);
}

function offerText(o: AvatarOfferFact): string {
  const what =
    o.kind === 'PERCENT' ? `${o.value}% off` : `${formatRupees(o.value)} off`;
  const min =
    o.minOrderPaise > 0
      ? ` on orders of ${formatRupees(o.minOrderPaise)} or more`
      : '';
  return `Use code ${o.code} for ${what}${min}.`;
}

/** Short highlight chips for the avatar presenter card. */
export function productHighlights(p: ProductFacts): string[] {
  const highlights: string[] = [];
  const off = discountPercent(p);
  if (off) highlights.push(`${off}% off — now ${formatRupees(p.pricePaise)}`);
  if (p.rating > 0) {
    highlights.push(
      `Rated ${p.rating.toFixed(1)}${p.ratingCount > 0 ? ` (${p.ratingCount} ratings)` : ''}`,
    );
  }
  if (p.brand) highlights.push(`Brand: ${p.brand}`);
  if (p.stock > 0 && p.stock <= 10) highlights.push(`Only ${p.stock} left in stock`);
  if (p.auctionStartPricePaise !== null) {
    highlights.push(
      `Live auction starts at ${formatRupees(p.auctionStartPricePaise)}`,
    );
  }
  for (const o of p.offers ?? []) highlights.push(offerText(o));
  return highlights.slice(0, 6);
}

/**
 * Natural presenter script in the chosen avatar's voice. Tone/greeting
 * vary per persona; every fact (price, description, rating, stock,
 * auction terms, offers, shipping) is identical and grounded.
 */
export function generateAvatarScript(
  p: ProductFacts,
  avatarInput?: AvatarInput,
): string {
  const avatar = resolveAvatar(avatarInput);
  const parts: string[] = [];
  const who = [p.brand, p.type || p.category].filter(Boolean).join(' ');
  const introTail = `${p.title}${who ? ` — a ${who} pick` : ''}${p.sellerShopName ? ` from ${p.sellerShopName}` : ''}`;
  const intros: Record<AvatarId, string> = {
emma: `${avatar.greeting} Today I'm showing you the ${introTail}.`,
aria: `${avatar.greeting} Today I'm showing you the ${introTail}.`,
    kabir: `${avatar.greeting} On the block right now: the ${introTail}!`,
    meera: `${avatar.greeting} Today we'll look at the ${introTail}.`,
    sana: `${avatar.greeting} Today I'm showing you the ${introTail}.`,
    pip: `${avatar.greeting} Look what I found — the ${introTail}!`,
  };
  parts.push(intros[avatar.id]);
  const off = discountPercent(p);
  const price = formatRupees(p.pricePaise);
  const compare = off ? formatRupees(p.compareAtPaise!) : null;
  const prices: Record<AvatarId, string> = {
emma: off
      ? `It's priced at just ${price}, down from ${compare} — that's ${off}% off!`
      : `It's priced at ${price}.`,
aria: off
      ? `It's priced at just ${price}, down from ${compare} — that's ${off}% off!`
      : `It's priced at ${price}.`,
    kabir: off
      ? `And the price? Just ${price} — slashed from ${compare}, that's a massive ${off}% off!`
      : `And it can be yours for just ${price}!`,
    meera: off
      ? `The price is ${price}, reduced from ${compare} — a ${off}% saving.`
      : `The price is ${price}.`,
    sana: off
      ? `It's ${price}, down from ${compare} — that's ${off}% off, such a lovely saving!`
      : `It's priced at ${price}.`,
    pip: off
      ? `Guess what — it's only ${price}, down from ${compare}! That's ${off}% off, whee!`
      : `It's ${price} — nice and simple!`,
  };
  parts.push(prices[avatar.id]);
  const desc = p.description.trim();
  if (desc) {
    const sentence = desc.split(/(?<=[.!?])\s+/)[0]?.trim();
    if (sentence) {
      parts.push(sentence.endsWith('.') ? sentence : `${sentence}.`);
    }
  }
  if (p.rating > 0) {
    const rated = `${p.rating.toFixed(1)} out of 5${p.ratingCount > 0 ? ` from ${p.ratingCount} ratings` : ''}`;
    const ratings: Record<AvatarId, string> = {
emma: `Shoppers rate it ${rated}.`,
aria: `Shoppers rate it ${rated}.`,
      kabir: `The crowd loves it — rated ${rated}!`,
      meera: `It is rated ${rated}, which is reassuring.`,
      sana: `Shoppers rate it ${rated} — lovely feedback.`,
    pip: `Shoppers gave it ${rated} — yay!`,
    };
    parts.push(ratings[avatar.id]);
  }
  if (p.stock > 0) {
    const stocks: Record<AvatarId, string> = {
emma:
        p.stock <= 10
          ? `Hurry — only ${p.stock} left in stock!`
          : `It's in stock and ready to ship.`,
aria:
        p.stock <= 10
          ? `Hurry — only ${p.stock} left in stock!`
          : `It's in stock and ready to ship.`,
      kabir:
        p.stock <= 10
          ? `Only ${p.stock} left — when they're gone, they're GONE!`
          : `Plenty in stock, but don't sleep on it!`,
      meera:
        p.stock <= 10
          ? `Please note, only ${p.stock} remain in stock.`
          : `It is in stock and ready to ship.`,
      sana:
        p.stock <= 10
          ? `Only ${p.stock} left, so don't wait too long!`
          : `It's in stock and ready to ship to your home.`,
      pip:
        p.stock <= 10
          ? `Eep — only ${p.stock} left! Grab one quick!`
          : `It's in stock and ready to zoom to you!`,
    };
    parts.push(stocks[avatar.id]);
  } else {
    const soldOut: Record<AvatarId, string> = {
emma: `It's currently sold out, so keep an eye out for a restock.`,
aria: `It's currently sold out, so keep an eye out for a restock.`,
      kabir: `Sold out right now — keep your eyes peeled for the restock drop!`,
      meera: `It is currently sold out; a restock is worth watching for.`,
      sana: `It's sold out right now — keep an eye out for a restock.`,
      pip: `Oh no, it's sold out right now — keep an eye out for more!`,
    };
    parts.push(soldOut[avatar.id]);
  }
  if (p.auctionStartPricePaise !== null) {
    const start = formatRupees(p.auctionStartPricePaise);
    const steps = p.auctionIncrementPaise
      ? ` with ${formatRupees(p.auctionIncrementPaise)} bid steps`
      : '';
    const auctions: Record<AvatarId, string> = {
emma: `In the live auction it starts at just ${start}${steps} — get your bids ready!`,
aria: `In the live auction it starts at just ${start}${steps} — get your bids ready!`,
      kabir: `Live auction starts at just ${start}${steps} — get those bids FLYING!`,
      meera: `In the live auction, bidding starts at ${start}${steps}.`,
      sana: `In the live auction it starts at just ${start}${steps} — a sweet deal if you win!`,
      pip: `In the live auction it starts at just ${start}${steps} — bidding is so fun!`,
    };
    parts.push(auctions[avatar.id]);
  }
  for (const o of p.offers ?? []) parts.push(offerText(o));
  const closings: Record<AvatarId, string> = {
emma: `Shipping is a flat ${formatRupees(SHIPPING_PAISE_FACT)}. Tap buy now or join the live auction — and ask me anything about this product!`,
aria: `Shipping is a flat ${formatRupees(SHIPPING_PAISE_FACT)}. Tap buy now or join the live auction — and ask me anything about this product!`,
    kabir: `Shipping is a flat ${formatRupees(SHIPPING_PAISE_FACT)} — no surprises! Tap buy now or jump into the auction, and ask me anything!`,
    meera: `Shipping is a flat ${formatRupees(SHIPPING_PAISE_FACT)}. You can buy now or join the live auction, and please ask me anything about this product.`,
    sana: `Shipping is a flat ${formatRupees(SHIPPING_PAISE_FACT)}. Tap buy now or join the live auction — and ask me anything about this product!`,
    pip: `Shipping is a flat ${formatRupees(SHIPPING_PAISE_FACT)}. Tap buy now or join the live auction — and ask me anything, I love questions!`,
  };
  parts.push(closings[avatar.id]);
  return parts.join(' ');
}

/**
 * Contract-shaped alias: buildAvatarScript(product, offers, avatar).
 * Offers may also be omitted (they then come from product.offers), and
 * the avatar may be passed as the second argument.
 */
export function buildAvatarScript(
  p: ProductFacts,
  offersOrAvatar?: AvatarOfferFact[] | AvatarInput,
  avatarInput?: AvatarInput,
): string {
  if (Array.isArray(offersOrAvatar)) {
    return generateAvatarScript({ ...p, offers: offersOrAvatar }, avatarInput);
  }
  return generateAvatarScript(p, offersOrAvatar ?? avatarInput);
}

const NOT_SPECIFIED =
  "The seller hasn't specified that yet — you can message the seller to ask.";

/** Persona-toned "not specified" — still says the seller hasn't specified. */
function notSpecified(avatar: AvatarPersona): string {
  const lines: Record<AvatarId, string> = {
    emma: NOT_SPECIFIED,
    aria: NOT_SPECIFIED,
    kabir:
      "Great question! The seller hasn't specified that yet — drop them a message and they'll sort you out!",
    meera:
      "I want to be accurate here: the seller hasn't specified that yet — you can message the seller to ask.",
    sana: "The seller hasn't specified that yet — you can message the seller to ask, they'll be happy to help.",
    pip: "Hmm, the seller hasn't specified that yet! You can message the seller to ask — they'll know!",
  };
  return lines[avatar.id];
}

const STOPWORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'does', 'do', 'it', 'this', 'that', 'what',
  'how', 'can', 'i', 'you', 'me', 'for', 'of', 'on', 'in', 'to', 'and',
  'or', 'with', 'has', 'have', 'will', 'about', 'tell', 'please', 'any',
]);

function keywords(question: string): string[] {
  return [
    ...new Set(
      question
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2 && !STOPWORDS.has(w)),
    ),
  ];
}

/** Find description sentences mentioning the question's keywords. */
function descriptionMatch(p: ProductFacts, question: string): string | null {
  const desc = p.description.trim();
  if (!desc) return null;
  const words = keywords(question);
  if (words.length === 0) return null;
  const sentences = desc
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const hits = sentences.filter((s) =>
    words.some((w) => s.toLowerCase().includes(w)),
  );
  return hits.length > 0 ? hits.slice(0, 2).join(' ') : null;
}

/**
 * Rule-based grounded answer in the chosen avatar's tone. Returns
 * {answer, grounded:true} always — "not specified" is itself a grounded
 * answer. Persona changes greeting/unknown phrasing only, never facts.
 */
export function answerProductQuestion(
  p: ProductFacts,
  question: string,
  avatarInput?: AvatarInput,
): { answer: string; grounded: true } {
  const avatar = resolveAvatar(avatarInput);
  const q = question.toLowerCase();
  const has = (...words: string[]) => words.some((w) => q.includes(w));

  // Greetings / "who are you" — answered in persona, no product facts.
  if (
    (/^\s*(hi|hello|hey|hiya|namaste)\b/.test(q) &&
      q.trim().split(/\s+/).length <= 4) ||
    has('who are you', 'your name', 'introduce yourself')
  ) {
    const intros: Record<AvatarId, string> = {
emma: `${avatar.greeting} Ask me anything about the ${p.title}!`,
aria: `${avatar.greeting} Ask me anything about the ${p.title}!`,
      kabir: `${avatar.greeting} Ask me anything about the ${p.title} — let's get you a deal!`,
      meera: `${avatar.greeting} Please ask me anything about the ${p.title}.`,
      sana: `${avatar.greeting} Ask me anything about the ${p.title}!`,
      pip: `${avatar.greeting} Ask me anything about the ${p.title}!`,
    };
    return { answer: intros[avatar.id], grounded: true };
  }

  // Price / cost (but not "discount code" style questions below).
  if (has('price', 'cost', 'how much', 'mrp', 'rate')) {
    const off = discountPercent(p);
    return {
      answer: off
        ? `The ${p.title} is ${formatRupees(p.pricePaise)}, down from ${formatRupees(p.compareAtPaise!)} (${off}% off). Shipping is a flat ${formatRupees(SHIPPING_PAISE_FACT)} extra.`
        : `The ${p.title} is priced at ${formatRupees(p.pricePaise)}. Shipping is a flat ${formatRupees(SHIPPING_PAISE_FACT)} extra.`,
      grounded: true,
    };
  }
  if (has('offer', 'discount', 'coupon', 'code', 'deal', 'promo')) {
    const offers = p.offers ?? [];
    const off = discountPercent(p);
    const bits: string[] = [];
    if (off) {
      bits.push(
        `It's already ${off}% off — ${formatRupees(p.pricePaise)} instead of ${formatRupees(p.compareAtPaise!)}.`,
      );
    }
    if (offers.length > 0) bits.push(offers.map(offerText).join(' '));
    return {
      answer:
        bits.length > 0
          ? bits.join(' ')
          : 'There are no active offers on this product right now.',
      grounded: true,
    };
  }
  if (has('stock', 'available', 'availability', 'left', 'sold out', 'in stock')) {
    return {
      answer:
        p.stock > 0
          ? `Yes, it's in stock — ${p.stock} available right now.`
          : "It's currently sold out. You can message the seller about a restock.",
      grounded: true,
    };
  }
  if (has('deliver', 'shipping', 'ship', 'dispatch', 'arrive')) {
    const match = descriptionMatch(p, question);
    return {
      answer: `Shipping is a flat ${formatRupees(SHIPPING_PAISE_FACT)}.${match ? ` The seller says: ${match}` : ` ${notSpecified(avatar)}`}`,
      grounded: true,
    };
  }
  if (has('brand', 'company', 'make', 'manufacturer')) {
    return {
      answer: p.brand
        ? `This is a ${p.brand} product${p.type ? ` (${p.type})` : ''}.`
        : notSpecified(avatar),
      grounded: true,
    };
  }
  if (has('rating', 'rated', 'review', 'stars', 'feedback')) {
    return {
      answer:
        p.rating > 0
          ? `It's rated ${p.rating.toFixed(1)} out of 5${p.ratingCount > 0 ? ` from ${p.ratingCount} ratings` : ''}.`
          : 'There are no ratings for this product yet.',
      grounded: true,
    };
  }
  if (has('auction', 'bid', 'bidding', 'start price', 'starting')) {
    return {
      answer:
        p.auctionStartPricePaise !== null
          ? `In the live auction it starts at ${formatRupees(p.auctionStartPricePaise)}${p.auctionIncrementPaise ? ` and bids go up in ${formatRupees(p.auctionIncrementPaise)} steps` : ''}. You can also buy it now for ${formatRupees(p.pricePaise)}.`
          : `No auction start price is set for this product; the buy-now price is ${formatRupees(p.pricePaise)}.`,
      grounded: true,
    };
  }
  if (has('category', 'type', 'what is', 'what kind')) {
    const bits = [p.brand, p.type, p.category].filter(Boolean);
    return {
      answer: bits.length
        ? `The ${p.title} is ${bits.join(' · ')}. ${p.description.trim()}`.trim()
        : p.description.trim() || notSpecified(avatar),
      grounded: true,
    };
  }
  if (has('seller', 'shop', 'who sells', 'store')) {
    return {
      answer: p.sellerShopName
        ? `This is sold by ${p.sellerShopName} on ShopOn. You can message them from the product page.`
        : notSpecified(avatar),
      grounded: true,
    };
  }
  // Spec-style questions (warranty/returns/material/size/color/battery/…)
  // and everything else: answer only if the description actually says so.
  const match = descriptionMatch(p, question);
  if (match) {
    return { answer: `According to the seller: ${match}`, grounded: true };
  }
  return { answer: notSpecified(avatar), grounded: true };
}

/** Contract-shaped alias for answerProductQuestion(product, question, avatar). */
export const answerQuestion = answerProductQuestion;
