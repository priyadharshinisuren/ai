import { formatINR, type AvatarVideoChapter, type Product } from '../types';

// Emma voiceover for pre-recorded preview sessions.
//
// Root cause of "Emma not speaking": the demo/preview session has no
// video file and therefore no audio track — it is a portrait poster
// with a simulated 10-minute timeline. The chapter script was only
// shown as captions. This module turns that script into a spoken
// voiceover plan (expo-speech TTS in the player) that fills each
// chapter, so Emma actually explains out loud. A real uploaded MP4
// (Nuance Labs / camera recording) carries its own recorded voice,
// so TTS must NOT run over it (no double-speaking).

export interface EmmaSpeechGate {
  hasRealVideo: boolean;
  playing: boolean;
  audioUnlocked: boolean;
  isActive: boolean;
}

/** TTS voiceover runs only for no-audio preview sessions. */
export function shouldUseEmmaTts(gate: EmmaSpeechGate): boolean {
  return !gate.hasRealVideo && gate.playing && gate.audioUnlocked && gate.isActive;
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/**
 * Spoken lines for one chapter: the chapter script first, then
 * grounded continuation lines (product title/price/description only,
 * no invented specs) until the chapter's time slot is filled at a
 * clear speaking pace (~125 words/minute). Returns sentence chunks.
 */
export function chapterVoiceoverLines(
  chapter: AvatarVideoChapter,
  product: Product | null,
  chapterEndSeconds: number,
): string[] {
  const duration = Math.max(15, chapterEndSeconds - chapter.startSeconds);
  const targetWords = Math.round((duration / 60) * 125);
  const lines: string[] = [];
  const script = chapter.script?.trim();
  if (script) lines.push(script);

  const name = product?.title ?? 'this product';
  const price = product ? formatINR(product.pricePaise) : '';
  const compare =
    product?.compareAtPaise && product.compareAtPaise > product.pricePaise
      ? `, compared with ${formatINR(product.compareAtPaise)}`
      : '';
  const description = product?.description?.trim();
  const stock =
    product && product.stock > 0 && product.stock <= 20
      ? `Only ${product.stock} pieces are left, so please decide soon.`
      : '';

  const continuations = [
    `Let me explain ${name} once more, slowly and clearly, so nothing is missed.`,
    description
      ? `Remember the key detail: ${description}`
      : `Please look at the product card on your screen for the full details of ${name}.`,
    price
      ? `The price you pay today is ${price}${compare}. That is the price shown on the card below.`
      : `The exact price is shown on the product card below.`,
    stock,
    `If you like ${name}, tap Buy Now and complete checkout safely with UPI, card, or netbanking.`,
    `You can keep watching while you order. I will continue explaining, and the next chapter is coming up shortly.`,
    `Tap the heart if this explanation is clear, and type your question in the comments for the question break.`,
    `Please check the product page for delivery time, return policy, and exact specifications before you order.`,
    `That is my honest summary of ${name}: clear details, clear price, and no hidden surprises.`,
  ].filter(Boolean);

  let total = lines.reduce((sum, line) => sum + words(line), 0);
  let i = 0;
  while (total < targetWords && i < continuations.length * 2) {
    const line = continuations[i % continuations.length];
    lines.push(line);
    total += words(line);
    i += 1;
  }
  return lines;
}
