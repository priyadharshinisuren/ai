import { useCallback, useEffect, useRef, useState } from 'react';
import type { AvatarPersona, Offer } from '../types';
import { api } from './api';
import {
  auctionStartedReaction,
  bidReaction,
  countdownReaction,
  endedReaction,
  expressionForAnswer,
  extendedReaction,
  offerReaction,
  pinnedReaction,
  shouldSpeakReaction,
  stripAvatarAddress,
  type AvatarExpression,
} from './avatarLive';
import { useAvatarSpeech, type SpeechPriority } from './useAvatarSpeech';

// Real-time live-selling avatar host for the live room.
//
// The chosen presenter (pinned product's avatar, or the customer's
// saved choice) sits in the room, speaks clearly with lip-sync and
// facial expressions, and reacts to live events:
//   new bid / outbid / you're winning -> excited or surprised
//   offer drop / claim                 -> excited pitch
//   countdown ending / clock extended  -> urgency
//   auction started / ended / sold     -> celebration
//   product pinned                     -> fresh pitch
//   chat question addressed to avatar  -> thinking, then a grounded
//                                         spoken answer (priority 3,
//                                         interrupts routine reactions)
// Routine reactions are throttled (shouldSpeakReaction) so the host
// never spams speech; expression + caption still update when a line
// is throttled. Works identically in mock mode (simulated events from
// the live screen) and real mode (Socket.IO events).

export function useLiveAvatarHost(opts: {
  persona: AvatarPersona;
  productId: string;
}) {
  const { persona, productId } = opts;
  const speech = useAvatarSpeech(persona);
  const [expression, setExpression] = useState<AvatarExpression>('happy');
  const [caption, setCaption] = useState(persona.greeting);
  const [asking, setAsking] = useState(false);

  const personaRef = useRef(persona);
  personaRef.current = persona;
  const productIdRef = useRef(productId);
  productIdRef.current = productId;
  const speechRef = useRef(speech);
  speechRef.current = speech;
  const lastSpokenAtRef = useRef(0);
  const countdownAnnouncedRef = useRef(false);
  const expressionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const askingRef = useRef(false);

  const setExpressionFor = useCallback(
    (next: AvatarExpression, holdMs = 3200) => {
      setExpression(next);
      if (expressionTimerRef.current) clearTimeout(expressionTimerRef.current);
      expressionTimerRef.current = setTimeout(() => {
        setExpression((current) =>
          current === 'thinking' ? current : 'happy',
        );
      }, holdMs);
    },
    [],
  );

  const react = useCallback(
    (
      line: { text: string; expression: AvatarExpression },
      priority: SpeechPriority,
      forceCaption = false,
    ) => {
      const now = Date.now();
      const speakIt = shouldSpeakReaction({
        priority,
        nowMs: now,
        lastSpokenAtMs: lastSpokenAtRef.current,
        speaking: speechRef.current.speaking,
      });
      setExpressionFor(line.expression, speakIt ? 5200 : 2600);
      if (speakIt || forceCaption || !speechRef.current.speaking) {
        setCaption(line.text);
      }
      if (!speakIt) return false;
      lastSpokenAtRef.current = now;
      speechRef.current.speak(line.text, {
        priority,
        onDone: () => setExpressionFor('happy', 1800),
      });
      return true;
    },
    [setExpressionFor],
  );

  const greet = useCallback(
    (productTitle: string, pricePaise: number) => {
      countdownAnnouncedRef.current = false;
      react(
        pinnedReaction(personaRef.current, productTitle, pricePaise),
        2,
        true,
      );
    },
    [react],
  );

  const onBid = useCallback(
    (bid: {
      amountPaise: number;
      mine?: boolean;
      outbid?: boolean;
      leaderName?: string;
    }) => {
      react(
        bidReaction(personaRef.current, bid),
        bid.mine || bid.outbid ? 2 : 1,
      );
    },
    [react],
  );

  const onOffer = useCallback(
    (offer: Pick<Offer, 'code' | 'title'>, claimed = false) => {
      react(offerReaction(personaRef.current, offer, claimed), 2, claimed);
    },
    [react],
  );

  const onCountdown = useCallback(
    (secondsLeft: number) => {
      if (secondsLeft > 10) {
        countdownAnnouncedRef.current = false;
        return;
      }
      if (secondsLeft <= 0 || countdownAnnouncedRef.current) return;
      countdownAnnouncedRef.current = true;
      react(countdownReaction(personaRef.current, secondsLeft), 2, true);
    },
    [react],
  );

  const onExtended = useCallback(() => {
    countdownAnnouncedRef.current = false;
    react(extendedReaction(), 2, true);
  }, [react]);

  const onAuctionStarted = useCallback(() => {
    countdownAnnouncedRef.current = false;
    react(auctionStartedReaction(personaRef.current), 2, true);
  }, [react]);

  const onEnded = useCallback(
    (ended: {
      winnerName?: string | null;
      mine?: boolean;
      finalPricePaise: number;
    }) => {
      react(endedReaction(personaRef.current, ended), 2, true);
    },
    [react],
  );

  /**
   * Answer a customer question live: thinking face while the grounded
   * Q&A runs, then the chosen avatar speaks the answer with a matching
   * expression. Returns the answer text (for the chat line) or null
   * if another question is already being answered.
   */
  const ask = useCallback(
    async (rawQuestion: string): Promise<string | null> => {
      if (askingRef.current) return null;
      const personaNow = personaRef.current;
      const question = stripAvatarAddress(rawQuestion, personaNow.name);
      if (!question) return null;
      askingRef.current = true;
      setAsking(true);
      setExpression('thinking');
      setCaption(`Great question! Let me check that for you…`);
      try {
        const [result] = await Promise.all([
          api.askAvatar(productIdRef.current, question, personaNow.id),
          new Promise((r) => setTimeout(r, 550)),
        ]);
        const answer = result.answer;
        const expr = expressionForAnswer(answer);
        setExpressionFor(expr, 6000);
        setCaption(answer);
        lastSpokenAtRef.current = Date.now();
        speechRef.current.speak(answer, {
          priority: 3,
          interrupt: true,
          onDone: () => setExpressionFor('happy', 1800),
        });
        return answer;
      } catch {
        const fallback =
          "Sorry, I couldn't check that just now. Please ask the seller in chat!";
        setExpressionFor('surprised', 4000);
        setCaption(fallback);
        speechRef.current.speak(fallback, { priority: 3, interrupt: true });
        return fallback;
      } finally {
        askingRef.current = false;
        setAsking(false);
      }
    },
    [setExpressionFor],
  );

  useEffect(
    () => () => {
      if (expressionTimerRef.current) clearTimeout(expressionTimerRef.current);
    },
    [],
  );

  return {
    // Face + voice state for LiveAvatarHost / AnimatedAvatar
    expression,
    setExpression: setExpressionFor,
    speaking: speech.speaking,
    mouthLevel: speech.mouthLevel,
    mouthWidth: speech.mouthWidth,
    caption: speech.speaking && speech.caption ? speech.caption : caption,
    wordIndex: speech.wordIndex,
    muted: speech.muted,
    speed: speech.speed,
    toggleMute: speech.toggleMute,
    cycleSpeed: speech.cycleSpeed,
    replay: speech.replay,
    stop: speech.stop,
    asking,
    // Live event reactions
    greet,
    onBid,
    onOffer,
    onCountdown,
    onExtended,
    onAuctionStarted,
    onEnded,
    ask,
  };
}

export type LiveAvatarHost = ReturnType<typeof useLiveAvatarHost>;
