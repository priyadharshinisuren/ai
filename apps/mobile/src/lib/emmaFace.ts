// Emma portrait face animation logic (pure, smoke-testable).
//
// The built-in Emma session is a realistic portrait + TTS voiceover,
// not a recorded video, so her face must be animated in-app: lip-sync
// mouth shapes driven by the speech engine, blinking eyelids, brow /
// cheek expression cues and gentle head motion. Landmarks below were
// measured on assets/avatars/emma.jpg (800x1000) so overlays sit on
// her real lips/eyes/brows/cheeks under any cover-crop.

import type { AvatarExpression } from './avatarLive';

export type EmmaViseme = 'closed' | 'small' | 'open' | 'round' | 'smile';

/** Normalised (0..1) landmark positions in the 800x1000 portrait. */
export const EMMA_LANDMARKS = {
  mouth: { x: 0.488, y: 0.398 },
  // Viewer-left / viewer-right (her head tilts, so y differs).
  eyeLeft: { x: 0.44, y: 0.33 },
  eyeRight: { x: 0.56, y: 0.305 },
  browLeft: { x: 0.44, y: 0.3 },
  browRight: { x: 0.56, y: 0.275 },
  cheekLeft: { x: 0.46, y: 0.365 },
  cheekRight: { x: 0.575, y: 0.34 },
} as const;

export const EMMA_IMAGE_ASPECT = 800 / 1000; // width / height
/** Mouth line tilt following her head tilt, degrees. */
export const EMMA_FACE_TILT_DEG = -12;

export interface CoverRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Rendered rect of an image with resizeMode="cover" inside a
 * container: scaled to fill, centred, overflow cropped. Overlay
 * landmarks must be mapped through this rect — using container
 * percentages directly puts the mouth on her chin on tall phones.
 */
export function coverRect(
  containerWidth: number,
  containerHeight: number,
  imageAspect: number = EMMA_IMAGE_ASPECT,
): CoverRect {
  if (containerWidth <= 0 || containerHeight <= 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const containerAspect = containerWidth / containerHeight;
  let width: number;
  let height: number;
  if (containerAspect > imageAspect) {
    width = containerWidth;
    height = containerWidth / imageAspect;
  } else {
    height = containerHeight;
    width = containerHeight * imageAspect;
  }
  return {
    x: (containerWidth - width) / 2,
    y: (containerHeight - height) / 2,
    width,
    height,
  };
}

export function landmarkPoint(
  rect: CoverRect,
  landmark: { x: number; y: number },
): { x: number; y: number } {
  return {
    x: rect.x + landmark.x * rect.width,
    y: rect.y + landmark.y * rect.height,
  };
}

/**
 * Mouth shape for the word being spoken. Bilabials (m/b/p) close the
 * lips, round vowels (o/u/w) pucker, front vowels (e/i) smile wide,
 * open vowels (a) drop the jaw; the speech engine's mouthLevel /
 * mouthWidth refine openness between words and in pauses.
 */
export function visemeForSpeech(
  word: string,
  mouthLevel: number,
  mouthWidth: number,
  speaking: boolean,
): EmmaViseme {
  if (!speaking || mouthLevel <= 0.16) return 'closed';
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (/^[mbp]/.test(w) || /[mbp]$/.test(w)) {
    return mouthLevel > 0.55 ? 'small' : 'closed';
  }
  if (/[ouw]/.test(w) && mouthWidth < 0.75) return 'round';
  if (/a/.test(w) && mouthLevel >= 0.72) return 'open';
  if (/[ei]/.test(w) && mouthWidth >= 0.95) return 'smile';
  if (mouthLevel >= 0.72) return 'open';
  if (mouthWidth < 0.7) return 'round';
  return 'small';
}

export interface MouthShape {
  /** Horizontal scale of the mouth cavity. */
  scaleX: number;
  /** Vertical scale (jaw drop) of the mouth cavity. */
  scaleY: number;
  /** Teeth strip opacity (smile / open shapes show teeth). */
  teeth: number;
  /** Tongue opacity (only a genuinely open mouth). */
  tongue: number;
}

export function mouthShape(viseme: EmmaViseme, mouthLevel: number): MouthShape {
  const level = Math.max(0, Math.min(1.15, mouthLevel));
  switch (viseme) {
    case 'closed':
      return { scaleX: 1.02, scaleY: 0.08, teeth: 0.35, tongue: 0 };
    case 'round':
      return { scaleX: 0.46, scaleY: 0.72 + level * 0.38, teeth: 0.05, tongue: 0.45 };
    case 'smile':
      return { scaleX: 1.24, scaleY: 0.42 + level * 0.3, teeth: 1, tongue: 0.1 };
    case 'open':
      return { scaleX: 0.98, scaleY: 0.78 + level * 0.62, teeth: 0.95, tongue: 1 };
    case 'small':
    default:
      return { scaleX: 0.92, scaleY: 0.34 + level * 0.5, teeth: 0.8, tongue: 0.3 };
  }
}

/**
 * Expression for a pre-recorded chapter: hook/offer smile, demo and
 * auction excitement, Q&A thinking, price-reveal surprise, warm
 * closing. Falls back to happy while speaking, idle when silent.
 */
export function expressionForChapter(
  chapterTitle: string,
  script: string,
  speaking: boolean,
): AvatarExpression {
  const text = `${chapterTitle} ${script}`.toLowerCase();
  if (/q&a|question|ask|doubt|answer/.test(text)) return 'thinking';
  if (/auction|bid|bidding|last chance|hurry/.test(text)) return 'excited';
  if (/demo|watch|see how|try it|look at/.test(text)) return 'excited';
  if (/offer|discount|deal|save|only ₹|price drop|surprise/.test(text)) {
    return /wow|amazing|unbelievable|surprise/.test(text)
      ? 'surprised'
      : 'happy';
  }
  if (/closing|thank|bye|see you|love you/.test(text)) return 'happy';
  if (/hook|welcome|hi everyone|hello|introduc/.test(text)) return 'happy';
  if (/explanation|explain|detail|feature|material|quality/.test(text)) {
    return speaking ? 'happy' : 'idle';
  }
  return speaking ? 'speaking' : 'idle';
}

export interface ExpressionPose {
  /** Brow vertical offset in px at phone scale (negative = raised). */
  browLift: number;
  /** Extra brow rotation, degrees (thinking cocks one brow). */
  browTiltLeft: number;
  browTiltRight: number;
  /** Cheek glow opacity 0..1. */
  cheekOpacity: number;
  /** Head tilt offset, degrees. */
  headTilt: number;
  /** Smile width factor when not speaking. */
  smileWidth: number;
}

export function expressionPose(expression: AvatarExpression): ExpressionPose {
  switch (expression) {
    case 'excited':
      return {
        browLift: -10,
        browTiltLeft: -6,
        browTiltRight: -6,
        cheekOpacity: 0.46,
        headTilt: -3.2,
        smileWidth: 1.2,
      };
    case 'surprised':
      return {
        browLift: -13,
        browTiltLeft: -9,
        browTiltRight: -9,
        cheekOpacity: 0.38,
        headTilt: 2.6,
        smileWidth: 0.8,
      };
    case 'thinking':
      return {
        browLift: 4,
        browTiltLeft: -13,
        browTiltRight: 8,
        cheekOpacity: 0.2,
        headTilt: 4.5,
        smileWidth: 0.9,
      };
    case 'happy':
      return {
        browLift: -8,
        browTiltLeft: -3,
        browTiltRight: -3,
        cheekOpacity: 0.42,
        headTilt: -1.8,
        smileWidth: 1.16,
      };
    case 'speaking':
      return {
        browLift: -4,
        browTiltLeft: 0,
        browTiltRight: 0,
        cheekOpacity: 0.34,
        headTilt: 0,
        smileWidth: 1,
      };
    case 'idle':
    default:
      return {
        browLift: 0,
        browTiltLeft: 0,
        browTiltRight: 0,
        cheekOpacity: 0.24,
        headTilt: 0,
        smileWidth: 1.02,
      };
  }
}


export interface EmmaLipCadence {
  viseme: EmmaViseme;
  level: number;
  width: number;
}

/**
 * Self-driven lip cadence (v0.3.5 fix). The previous overlay trusted
 * speech-engine mouthLevel alone; on devices where expo-speech
 * boundary callbacks / timers were swallowed, the level could sit
 * near-closed and Emma looked frozen while her voice played. This
 * cadence is driven by the overlay's own ~105ms timer whenever the
 * voiceover session is speaking, so lips visibly close/open/round/
 * smile regardless of TTS callbacks. The current word still biases
 * the shape (round vowels pucker, bilabials close).
 */
export function emmaLipCadence(tick: number, word = ''): EmmaLipCadence {
  const pattern: EmmaLipCadence[] = [
    { viseme: 'small', level: 0.55, width: 0.9 },
    { viseme: 'open', level: 1.05, width: 1.02 },
    { viseme: 'smile', level: 0.72, width: 1.18 },
    { viseme: 'closed', level: 0.08, width: 1.0 },
    { viseme: 'round', level: 0.78, width: 0.52 },
    { viseme: 'open', level: 0.95, width: 1.0 },
    { viseme: 'small', level: 0.48, width: 0.88 },
    { viseme: 'smile', level: 0.8, width: 1.2 },
    { viseme: 'closed', level: 0.06, width: 0.98 },
    { viseme: 'open', level: 1.12, width: 1.05 },
  ];
  const base = pattern[Math.abs(tick) % pattern.length];
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (/^[mbp]/.test(w) && tick % 3 === 0) {
    return { viseme: 'closed', level: 0.08, width: 1.0 };
  }
  if (/[ouw]/.test(w) && tick % 2 === 0) {
    return { viseme: 'round', level: Math.max(base.level, 0.72), width: 0.52 };
  }
  if (/[ei]/.test(w) && tick % 3 === 1) {
    return { viseme: 'smile', level: Math.max(base.level, 0.7), width: 1.2 };
  }
  return base;
}

/**
 * Expression changes sentence by sentence (not only per chapter),
 * so Emma's face visibly reacts while she explains. Keywords win;
 * otherwise a gentle rotation keeps brows/cheeks/head moving.
 */
export function expressionForSentence(
  chapterTitle: string,
  sentence: string,
  chunkIndex: number,
  speaking: boolean,
): AvatarExpression {
  if (!speaking) return expressionForChapter(chapterTitle, sentence, false);
  const text = sentence.toLowerCase();
  if (/\?|question|ask|doubt|answer|delivery|return/.test(text)) return 'thinking';
  if (/wow|amazing|unbelievable|surprise|only ₹|price drop/.test(text)) return 'surprised';
  if (/auction|bid|hurry|last chance|watch|demo|look|notice|offer|discount|deal|save/.test(text)) return 'excited';
  if (/thank|love|welcome|hello|hi everyone|beautiful|lovely|happy/.test(text)) return 'happy';
  const rotation: AvatarExpression[] = ['happy', 'excited', 'happy', 'surprised', 'happy', 'thinking'];
  return rotation[Math.abs(chunkIndex) % rotation.length];
}
