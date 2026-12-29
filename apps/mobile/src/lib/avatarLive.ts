import { formatINR, type AvatarPersona, type Offer } from '../types';

// Real-time live-selling avatar logic (pure, no React/TTS): facial
// expression state machine vocabulary, speech chunking for clear
// sentence-by-sentence TTS, lip-sync levels, question detection, and
// persona-flavoured live reaction lines. The speech engine
// (useAvatarSpeech.ts) and live host hook (useLiveAvatarHost.ts) build
// on these helpers; facts in reaction lines always come from the live
// event payload (bid amount, offer code, winner) — never invented.

export type AvatarExpression =
  | 'idle'
  | 'happy'
  | 'excited'
  | 'surprised'
  | 'thinking'
  | 'speaking';

export const EXPRESSION_META: Record<
  AvatarExpression,
  { emoji: string; label: string }
> = {
  idle: { emoji: '🙂', label: 'Ready' },
  happy: { emoji: '😊', label: 'Happy' },
  excited: { emoji: '🤩', label: 'Excited' },
  surprised: { emoji: '😮', label: 'Surprised' },
  thinking: { emoji: '🤔', label: 'Thinking' },
  speaking: { emoji: '🗣️', label: 'Speaking' },
};

/**
 * Split text into short speakable chunks for clear TTS: sentences
 * first, then long sentences at commas/semicolons so the voice pauses
 * naturally and captions stay readable. Punctuation is kept.
 */
export function splitSpeechChunks(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences =
    clean.match(/[^.!?…]+[.!?…]+["')\]]*|[^.!?…]+$/g)?.map((s) => s.trim()) ??
    [clean];
  const chunks: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= 110) {
      if (sentence) chunks.push(sentence);
      continue;
    }
    // Long sentence: break at clause boundaries, keeping chunks
    // roughly 40–100 chars so each breath is short and clear.
    let current = '';
    for (const part of sentence.split(/(?<=[,;:])\s+/)) {
      if (current && current.length + part.length > 100) {
        chunks.push(current.trim());
        current = part;
      } else {
        current = current ? `${current} ${part}` : part;
      }
    }
    if (current.trim()) chunks.push(current.trim());
  }
  return chunks.filter(Boolean);
}

/** Rough spoken duration of a chunk; drives caption/lip-sync timers
 *  and the no-TTS fallback so the avatar still "speaks" visually. */
export function estimateSpeechMs(chunk: string, rate = 1): number {
  const words = chunk.split(/\s+/).filter(Boolean).length;
  // ~2.4 words/sec at rate 1 (clear presenter pace) + breath pause.
  return Math.max(700, Math.round((words / (2.4 * Math.max(0.5, rate))) * 1000) + 250);
}

const VOWELS = new Set('aeiouAEIOU');
const ROUND_VOWELS = new Set('ouOU');

/**
 * Lip-sync mouth openness (0–1) for the character being spoken:
 * vowels open wide (round vowels narrower), consonants half-open,
 * spaces/punctuation nearly closed. Combined with word-boundary
 * callbacks this reads as syllable-timed lip movement.
 */
export function lipSyncLevel(text: string, charIndex: number): number {
  const ch = text[Math.max(0, Math.min(charIndex, text.length - 1))] ?? ' ';
  if (VOWELS.has(ch)) return ROUND_VOWELS.has(ch) ? 0.62 : 0.95;
  if (/[bcdfghjklmnpqrstvwxyzBCDFGHJKLMNPQRSTVWXYZ]/.test(ch)) return 0.42;
  if (/\d/.test(ch)) return 0.55;
  return 0.1;
}

/** Mouth width factor: round vowels pucker, open vowels widen. */
export function lipSyncWidth(text: string, charIndex: number): number {
  const ch = text[Math.max(0, Math.min(charIndex, text.length - 1))] ?? ' ';
  if (ROUND_VOWELS.has(ch)) return 0.55;
  if (VOWELS.has(ch)) return 1.1;
  return 0.85;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Is this live-chat line a question directed at the avatar? True when
 * it mentions the avatar by name/@name/"avatar"/"host" and looks like
 * a question, or starts with the avatar's name. Plain chat chatter
 * ("nice!", "bid bid") is not answered, so the host doesn't spam.
 */
export function isQuestionForAvatar(text: string, avatarName: string): boolean {
  const t = text.trim();
  if (!t) return false;
  const name = escapeRegExp(avatarName);
  const addressed = new RegExp(
    `(^|\\s)(@?${name}\\b|avatar\\b|host\\b)`,
    'i',
  ).test(t);
  if (!addressed) return false;
  if (t.includes('?')) return true;
  // "Aria price" / "Aria delivery details" — addressed + topic word.
  return /\b(price|cost|offer|discount|delivery|shipping|stock|available|warranty|return|size|color|colour|spec|feature|bid|auction|pay|payment|cod)\b/i.test(
    t,
  );
}

/** Strip the "@Aria" address so the Q&A engine sees a clean question. */
export function stripAvatarAddress(text: string, avatarName: string): string {
  const name = escapeRegExp(avatarName);
  return text
    .replace(new RegExp(`^@?${name}[\\s,:-]+`, 'i'), '')
    .replace(new RegExp(`\\s@?${name}\\s*\\??\\s*$`, 'i'), '')
    .trim();
}

/** The grounded Q&A says this when a spec is unknown — the avatar
 *  shows a polite surprised face instead of bluffing. */
export function isUnknownAnswer(answer: string): boolean {
  return /hasn'?t specified|not specified|don'?t have that|no information/i.test(
    answer,
  );
}

export function expressionForAnswer(answer: string): AvatarExpression {
  if (isUnknownAnswer(answer)) return 'surprised';
  if (/off|discount|deal|save|offer|starts at ₹1\b|auction/i.test(answer)) return 'excited';
  return 'happy';
}

// --- Persona flavour -------------------------------------------------

const HYPE: Record<string, string> = {
  aria: 'Lovely!',
  kabir: "Let's go!",
  meera: 'Wonderful.',
  sana: 'Lovely choice!',
  pip: 'Yay!',
};
const hype = (p: AvatarPersona) => HYPE[p.id] ?? 'Great!';

// --- Live reaction lines (facts come from the event payload) --------

export function bidReaction(
  persona: AvatarPersona,
  opts: {
    amountPaise: number;
    mine?: boolean;
    outbid?: boolean;
    leaderName?: string;
  },
): { text: string; expression: AvatarExpression } {
  const amount = formatINR(opts.amountPaise);
  if (opts.mine) {
    return {
      text: `${hype(persona)} You're leading at ${amount}! Hold on to it!`,
      expression: 'excited',
    };
  }
  if (opts.outbid) {
    return {
      text: `Oh! You've been outbid — it's now ${amount}. Bid again to take it back!`,
      expression: 'surprised',
    };
  }
  return {
    text: `${hype(persona)} New bid ${amount}${
      opts.leaderName && opts.leaderName !== '—'
        ? ` from ${opts.leaderName}`
        : ''
    }! Who's next?`,
    expression: 'excited',
  };
}

export function offerReaction(
  persona: AvatarPersona,
  offer: Pick<Offer, 'code' | 'title'>,
  claimed = false,
): { text: string; expression: AvatarExpression } {
  return claimed
    ? {
        text: `${hype(persona)} Code ${offer.code} is saved for your cart. Happy shopping!`,
        expression: 'happy',
      }
    : {
        text: `Live offer alert! Use code ${offer.code} — ${offer.title}. Tap it before it ends!`,
        expression: 'excited',
      };
}

export function countdownReaction(
  persona: AvatarPersona,
  secondsLeft: number,
): { text: string; expression: AvatarExpression } {
  return {
    text: `Only ${secondsLeft} seconds left! Last chance to bid, everyone!`,
    expression: 'excited',
  };
}

export function extendedReaction(): {
  text: string;
  expression: AvatarExpression;
} {
  return {
    text: 'Bid in the final seconds — the clock just extended! Still time!',
    expression: 'surprised',
  };
}

export function endedReaction(
  persona: AvatarPersona,
  opts: { winnerName?: string | null; mine?: boolean; finalPricePaise: number },
): { text: string; expression: AvatarExpression } {
  if (opts.mine) {
    return {
      text: `${hype(persona)} You won it for ${formatINR(opts.finalPricePaise)}! Congratulations! Complete your payment from Orders.`,
      expression: 'excited',
    };
  }
  if (opts.winnerName) {
    return {
      text: `Sold to ${opts.winnerName} for ${formatINR(opts.finalPricePaise)}! Congratulations!`,
      expression: 'happy',
    };
  }
  return {
    text: 'That auction ended with no bids. Stay with me — more deals coming!',
    expression: 'happy',
  };
}

export function pinnedReaction(
  persona: AvatarPersona,
  productTitle: string,
  pricePaise: number,
): { text: string; expression: AvatarExpression } {
  return {
    text: `${persona.greeting} Now showing: ${productTitle}, at ${formatINR(pricePaise)}. Ask me anything about it!`,
    expression: 'happy',
  };
}

export function auctionStartedReaction(
  persona: AvatarPersona,
): { text: string; expression: AvatarExpression } {
  return {
    text: `${hype(persona)} A new auction just started! Place your bids!`,
    expression: 'excited',
  };
}

/**
 * Speech throttle for live reactions. Priority: 3 = customer question
 * (always speak, interrupts), 2 = big moments (offer/ended/pinned),
 * 1 = routine bids/countdown (speak only if quiet for a while).
 */
export function shouldSpeakReaction(opts: {
  priority: 1 | 2 | 3;
  nowMs: number;
  lastSpokenAtMs: number;
  speaking: boolean;
}): boolean {
  if (opts.priority === 3) return true;
  const gap = opts.nowMs - opts.lastSpokenAtMs;
  if (opts.priority === 2) return gap >= 2500;
  return !opts.speaking && gap >= 7000;
}
