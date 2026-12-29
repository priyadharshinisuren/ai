import {
  formatINR,
  type AvatarAnswer,
  type AvatarPersona,
  type Offer,
  type Product,
} from '../types';
import { getAvatar } from './avatars';

// Grounded Q&A + presenter script for the AI avatar presenters
// (Aria/Kabir/Meera/Sana/Pip — see src/lib/avatars.ts). The persona only
// changes tone/greeting; the facts are identical for every presenter.
// Used by the mock layer; in real mode the API (POST /products/:id/ask
// with avatarId) answers instead, ideally with the same grounding
// rules server-side. Every answer only states facts present on the
// product/offer records — unknown topics (warranty, returns, exact
// delivery time) say so and point the shopper at the seller chat
// instead of inventing details.

/** Tone openers/closers per persona; facts in between stay grounded. */
const TONE: Record<string, { hype: string; closer: string }> = {
  aria: { hype: '', closer: 'Ask me anything below!' },
  kabir: { hype: "Let's go! ", closer: 'Drop your questions below — fast!' },
  meera: { hype: '', closer: 'Feel free to ask me anything below.' },
  sana: { hype: '', closer: 'Ask me anything below — happy to help!' },
  pip: { hype: 'Yay! ', closer: 'Ask Pip anything below ⭐!' },
};
const tone = (persona: AvatarPersona) => TONE[persona.id] ?? TONE.aria;

export const SUGGESTED_QUESTIONS = [
  'What is the price?',
  'Any offers?',
  'Is it in stock?',
  'Delivery details?',
  'Warranty?',
  'Auction start price?',
];

const discountPct = (p: Product): number | null =>
  p.compareAtPaise && p.compareAtPaise > p.pricePaise
    ? Math.round((1 - p.pricePaise / p.compareAtPaise) * 100)
    : null;

export function offerLabel(o: Offer): string {
  const deal =
    o.kind === 'PERCENT' ? `${o.value}% off` : `${formatINR(o.value)} off`;
  const min =
    o.minOrderPaise > 0 ? ` on orders over ${formatINR(o.minOrderPaise)}` : '';
  return `${o.code}: ${deal}${min} — ${o.title}`;
}

export function buildAvatarScript(
  p: Product,
  offers: Offer[] = [],
  persona: AvatarPersona = getAvatar(p.avatarId),
): string {
  const pct = discountPct(p);
  const parts = [
    persona.greeting,
    `${tone(persona).hype}Today I'm showing you the ${p.title}${p.brand ? ` by ${p.brand}` : ''}.`,
    p.description,
    `It's priced at ${formatINR(p.pricePaise)}${
      pct ? `, that's ${pct}% off the ${formatINR(p.compareAtPaise!)} MRP` : ''
    }.`,
  ];
  if (p.rating) {
    parts.push(
      `Shoppers rate it ${p.rating.toFixed(1)} out of 5${
        p.ratingCount ? ` from ${p.ratingCount.toLocaleString('en-IN')} ratings` : ''
      }.`,
    );
  }
  if (p.auctionStartPricePaise != null) {
    parts.push(
      `${tone(persona).hype}In the live auction it starts at just ${formatINR(p.auctionStartPricePaise)} — every win matters!`,
    );
  }
  if (offers.length > 0) {
    parts.push(`Use code ${offers[0].code} for an extra deal at checkout.`);
  }
  parts.push(
    p.stock > 0
      ? `Only ${p.stock} in stock, so grab yours. ${tone(persona).closer}`
      : `It's currently sold out. ${tone(persona).closer}`,
  );
  return parts.filter(Boolean).join(' ');
}

export function buildHighlights(p: Product, offers: Offer[] = []): string[] {
  const pct = discountPct(p);
  const out: string[] = [];
  if (pct) out.push(`${pct}% off MRP`);
  if (p.rating) out.push(`★ ${p.rating.toFixed(1)} rated`);
  if (p.auctionStartPricePaise != null)
    out.push(`Auction starts ${formatINR(p.auctionStartPricePaise)}`);
  if (offers[0]) out.push(`Code ${offers[0].code} live`);
  out.push(p.stock > 0 ? `${p.stock} in stock` : 'Sold out');
  return out;
}

export function answerAvatarQuestion(
  p: Product,
  offers: Offer[],
  rawQuestion: string,
  persona: AvatarPersona = getAvatar(p.avatarId),
): AvatarAnswer {
  const reply = (
    answer: string,
    source: string,
    grounded: boolean,
  ): AvatarAnswer => ({ answer, source, grounded, avatar: persona });
  const q = rawQuestion.toLowerCase();
  const has = (...words: string[]) => words.some((w) => q.includes(w));
  const pct = discountPct(p);

  if (has('offer', 'coupon', 'code', 'discount', 'deal', 'promo')) {
    if (offers.length === 0)
      return reply(
        `There are no live offer codes for the ${p.title} right now, but at ${formatINR(p.pricePaise)}${pct ? ` (${pct}% off MRP)` : ''} it's already a steal. Watch the live show for flash codes!`,
        'offers',
        true,
      );
    return reply(
      `${tone(persona).hype}Yes! ${offers.map(offerLabel).join(' · ')}. Apply the code in your cart before checkout.`,
      'offers',
      true,
    );
  }
  if (has('auction', 'bid', 'bidding')) {
    return reply(
      p.auctionStartPricePaise != null
        ? `${tone(persona).hype}In the live auction this starts at just ${formatINR(p.auctionStartPricePaise)}${p.auctionIncrementPaise ? ` with ${formatINR(p.auctionIncrementPaise)} bid steps` : ''}. Or skip the bidding and buy now for ${formatINR(p.pricePaise)}.`
        : `This item isn't in a live auction right now — you can buy it now for ${formatINR(p.pricePaise)}.`,
      'product',
      true,
    );
  }
  if (has('price', 'cost', 'how much', 'mrp')) {
    return reply(
      `The ${p.title} is ${formatINR(p.pricePaise)}${pct ? `, down ${pct}% from the ${formatINR(p.compareAtPaise!)} MRP` : ''}. Shipping is a flat ₹49 per order.`,
      'product',
      true,
    );
  }
  if (has('stock', 'available', 'left', 'sold out', 'quantity')) {
    return reply(
      p.stock > 0
        ? `${tone(persona).hype}Yes, it's in stock — ${p.stock} unit${p.stock === 1 ? '' : 's'} left${p.stock <= 5 ? ', so hurry!' : '.'}`
        : `Sorry, the ${p.title} is sold out right now. Follow the seller to catch the next drop.`,
      'product',
      true,
    );
  }
  if (has('deliver', 'shipping', 'ship', 'dispatch', 'arrive')) {
    return reply(
      `Shipping is a flat ₹49 per order on ShopOn. Exact delivery time depends on your city and isn't listed for this item — tap "Chat with seller" and ${p.seller?.shopName ?? 'the seller'} can confirm before you order.`,
      'product',
      true,
    );
  }
  if (has('warranty', 'guarantee', 'return', 'refund', 'exchange')) {
    return reply(
      `Warranty/return details aren't listed on this product page, so I don't want to guess. Please ask ${p.seller?.shopName ?? 'the seller'} via "Chat with seller" — they can confirm the exact policy.`,
      'fallback',
      false,
    );
  }
  if (has('brand', 'company', 'make', 'manufacturer')) {
    return reply(
      p.brand
        ? `This is by ${p.brand}${p.type ? `, from their ${p.type} range` : ''}, sold on ShopOn by ${p.seller?.shopName ?? 'a verified seller'}.`
        : `The brand isn't listed for this item; it's sold by ${p.seller?.shopName ?? 'a ShopOn seller'} in ${p.category}.`,
      'product',
      true,
    );
  }
  if (has('rating', 'review', 'good', 'quality', 'worth')) {
    return reply(
      p.rating
        ? `Shoppers rate it ★ ${p.rating.toFixed(1)} out of 5${p.ratingCount ? ` across ${p.ratingCount.toLocaleString('en-IN')} ratings` : ''}. At ${formatINR(p.pricePaise)}${pct ? ` (${pct}% off)` : ''}, it's one of our popular picks.`
        : `No ratings yet for this one — it's new on ShopOn. The seller ${p.seller?.shopName ?? ''} is rated ★ ${p.seller?.rating?.toFixed(1) ?? '—'}.`,
      'product',
      true,
    );
  }
  if (has('seller', 'who sells', 'shop')) {
    return reply(
      `It's sold by ${p.seller?.shopName ?? 'a ShopOn seller'}${p.seller?.rating ? `, rated ★ ${p.seller.rating.toFixed(1)}` : ''}. You can chat with them right from this page.`,
      'product',
      true,
    );
  }
  if (has('hello', 'hi', 'hey')) {
    return reply(
      `${persona.greeting} ${persona.accessory} Ask me about the price, offers, stock or delivery for the ${p.title}.`,
      'avatar',
      true,
    );
  }
  return reply(
    `Here's what I know about the ${p.title}: ${p.description} It's ${formatINR(p.pricePaise)}${pct ? ` (${pct}% off MRP)` : ''}${p.stock > 0 ? ` with ${p.stock} in stock` : ' and currently sold out'}. For anything more specific, tap "Chat with seller".`,
    'product',
    true,
  );
}
