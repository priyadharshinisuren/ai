import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AvatarPersona } from '../types';
import {
  estimateSpeechMs,
  lipSyncLevel,
  lipSyncWidth,
  splitSpeechChunks,
} from './avatarLive';

// Clear live-speaking engine for the AI avatar presenters.
//
// - Speaks sentence-by-sentence (splitSpeechChunks) at the persona's
//   tuned pitch/rate so words stay clear; speed control multiplies
//   the rate (0.85× / 1× / 1.15×).
// - Priority queue: customer answers (3) interrupt routine live
//   reactions (1); big moments (2) queue behind the current chunk.
// - Lip-sync: mouthLevel/mouthWidth update ~every 90ms from the
//   character being spoken — driven by expo-speech onBoundary word
//   callbacks where the platform provides them, with a syllable-timer
//   estimate everywhere else (web included).
// - Captions: `caption` is the chunk being spoken, `wordIndex` the
//   word within it, so UIs can highlight in sync.
// - Mute keeps captions + lip-sync running silently (useful in a
//   quiet room and when the browser blocks autoplay speech).
// - No-TTS fallback: if Speech errors (no voice / autoplay policy),
//   chunks advance on a timer so the avatar still presents visually.

export type SpeechPriority = 1 | 2 | 3;

export interface SpeakOptions {
  priority?: SpeechPriority;
  /** Drop everything queued/current and speak this now. */
  interrupt?: boolean;
  onDone?: () => void;
}

interface QueueItem {
  id: number;
  chunks: string[];
  priority: SpeechPriority;
  onChunk?: (chunkIndex: number, chunk: string) => void;
  onDone?: () => void;
}

const SPEEDS = [0.85, 1, 1.15] as const;

export function useAvatarSpeech(persona: AvatarPersona) {
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [caption, setCaption] = useState('');
  const [chunkIndex, setChunkIndex] = useState(-1);
  const [wordIndex, setWordIndex] = useState(-1);
  const [mouthLevel, setMouthLevel] = useState(0.12);
  const [mouthWidth, setMouthWidth] = useState(0.85);

  const personaRef = useRef(persona);
  personaRef.current = persona;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const speedRef = useRef<number>(SPEEDS[speedIdx]);
  speedRef.current = SPEEDS[speedIdx];

  const queueRef = useRef<QueueItem[]>([]);
  const currentRef = useRef<QueueItem | null>(null);
  const generationRef = useRef(0); // invalidates stale TTS callbacks
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const lipTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastItemRef = useRef<QueueItem | null>(null);
  const seqRef = useRef(0);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    if (lipTimerRef.current) {
      clearInterval(lipTimerRef.current);
      lipTimerRef.current = null;
    }
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(fn, ms);
    timersRef.current.push(t);
    return t;
  }, []);

  const finishItem = useCallback(
    (item: QueueItem) => {
      if (currentRef.current?.id !== item.id) return;
      currentRef.current = null;
      clearTimers();
      setMouthLevel(0.12);
      setWordIndex(-1);
      item.onDone?.();
      const next = queueRef.current.shift();
      if (next) {
        playItemRef.current(next);
      } else {
        setSpeaking(false);
        setChunkIndex(-1);
      }
    },
    // playItem is stable via ref pattern below
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clearTimers],
  );

  const playChunk = useCallback(
    (item: QueueItem, idx: number, generation: number) => {
      if (generation !== generationRef.current) return;
      if (idx >= item.chunks.length) {
        finishItem(item);
        return;
      }
      const chunk = item.chunks[idx];
      const personaNow = personaRef.current;
      const rate = personaNow.voice.rate * speedRef.current;
      setCaption(chunk);
      setChunkIndex(idx);
      setWordIndex(0);
      item.onChunk?.(idx, chunk);

      // Lip-sync + word highlight from an elapsed-time estimate;
      // onBoundary (native) snaps the position to the real word.
      const durationMs = estimateSpeechMs(chunk, rate);
      const startedAt = Date.now();
      let boundaryChar = -1;
      if (lipTimerRef.current) clearInterval(lipTimerRef.current);
      lipTimerRef.current = setInterval(() => {
        if (generation !== generationRef.current) return;
        const elapsed = Date.now() - startedAt;
        const estChar = Math.min(
          chunk.length - 1,
          Math.floor((elapsed / durationMs) * chunk.length),
        );
        const charIdx = Math.max(estChar, boundaryChar);
        setMouthLevel(lipSyncLevel(chunk, charIdx));
        setMouthWidth(lipSyncWidth(chunk, charIdx));
        const wordsBefore = chunk.slice(0, charIdx).split(/\s+/).length - 1;
        setWordIndex(Math.max(0, wordsBefore));
      }, 90);

      let advanced = false;
      const advance = () => {
        if (advanced || generation !== generationRef.current) return;
        advanced = true;
        playChunk(item, idx + 1, generation);
      };

      if (mutedRef.current) {
        // Silent presentation: captions + lip-sync on the timer.
        later(advance, durationMs);
        return;
      }

      let retried = false;
      const speakOnce = (language?: string) => {
        Speech.speak(chunk, {
          pitch: personaNow.voice.pitch,
          rate,
          language,
          onBoundary: (event: { charIndex?: number }) => {
            if (generation !== generationRef.current) return;
            boundaryChar = event.charIndex ?? boundaryChar;
          },
          onDone: advance,
          onStopped: () => undefined,
          onError: () => {
            if (generation !== generationRef.current || advanced) return;
            if (!retried && language) {
              // en-IN voice missing on this device: retry default voice.
              retried = true;
              speakOnce(undefined);
              return;
            }
            // No TTS available / autoplay blocked: visual fallback.
            later(advance, Math.max(600, durationMs - (Date.now() - startedAt)));
          },
        });
      };
      speakOnce('en-IN');
      // Safety net: some web voices never fire onDone.
      later(advance, durationMs * 1.9 + 1800);
    },
    [finishItem, later],
  );

  const playItem = useCallback(
    (item: QueueItem) => {
      currentRef.current = item;
      lastItemRef.current = item;
      setSpeaking(true);
      playChunk(item, 0, generationRef.current);
    },
    [playChunk],
  );
  // finishItem referenced playItem before declaration; keep a ref so
  // the queue always advances through the latest closure.
  const playItemRef = useRef(playItem);
  playItemRef.current = playItem;

  const stop = useCallback(() => {
    generationRef.current += 1;
    queueRef.current = [];
    currentRef.current = null;
    clearTimers();
    setSpeaking(false);
    setChunkIndex(-1);
    setWordIndex(-1);
    setMouthLevel(0.12);
    void Speech.stop();
  }, [clearTimers]);

  const speakChunks = useCallback(
    (
      chunks: string[],
      opts: SpeakOptions & {
        onChunk?: (chunkIndex: number, chunk: string) => void;
      } = {},
    ) => {
      const clean = chunks.map((c) => c.trim()).filter(Boolean);
      if (!clean.length) {
        opts.onDone?.();
        return;
      }
      seqRef.current += 1;
      const item: QueueItem = {
        id: seqRef.current,
        chunks: clean,
        priority: opts.priority ?? 2,
        onChunk: opts.onChunk,
        onDone: opts.onDone,
      };
      if (opts.interrupt || item.priority === 3) {
        generationRef.current += 1;
        queueRef.current = [];
        currentRef.current = null;
        clearTimers();
        void Speech.stop();
        playItemRef.current(item);
        return;
      }
      if (currentRef.current) {
        // Higher priority jumps ahead of queued routine reactions.
        const q = queueRef.current;
        const at = q.findIndex((queued) => queued.priority < item.priority);
        if (at === -1) q.push(item);
        else q.splice(at, 0, item);
        return;
      }
      playItemRef.current(item);
    },
    [clearTimers],
  );

  const speak = useCallback(
    (text: string, opts: SpeakOptions = {}) =>
      speakChunks(splitSpeechChunks(text), opts),
    [speakChunks],
  );

  const replay = useCallback(() => {
    const last = lastItemRef.current;
    if (!last) return;
    speakChunks(last.chunks, { priority: 2, interrupt: true });
  }, [speakChunks]);

  const toggleMute = useCallback(() => {
    setMutedState((m) => {
      const next = !m;
      mutedRef.current = next;
      if (next) void Speech.stop();
      return next;
    });
  }, []);

  const setMuted = useCallback((next: boolean) => {
    mutedRef.current = next;
    setMutedState(next);
    if (next) void Speech.stop();
  }, []);

  const cycleSpeed = useCallback(() => {
    setSpeedIdx((i) => (i + 1) % SPEEDS.length);
  }, []);

  // Stop speech when the screen unmounts.
  useEffect(
    () => () => {
      generationRef.current += 1;
      clearTimers();
      void Speech.stop();
    },
    [clearTimers],
  );

  return {
    speaking,
    muted,
    speed: SPEEDS[speedIdx],
    caption,
    chunkIndex,
    wordIndex,
    mouthLevel,
    mouthWidth,
    speak,
    speakChunks,
    stop,
    replay,
    toggleMute,
    setMuted,
    cycleSpeed,
    setCaption,
  };
}

export type AvatarSpeech = ReturnType<typeof useAvatarSpeech>;
