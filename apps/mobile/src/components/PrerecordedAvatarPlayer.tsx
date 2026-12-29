import { Ionicons } from '@expo/vector-icons';
import { useEvent, useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { api, resolveImageUrl, USE_MOCKS } from '../lib/api';
import { useCart } from '../store/cart';
import { getAvatar, getAvatarPortrait } from '../lib/avatars';
import {
  chapterVoiceoverLines,
  shouldUseEmmaTts,
} from '../lib/emmaVoiceover';
import { EXPRESSION_META } from '../lib/avatarLive';
import { expressionForSentence, expressionPose } from '../lib/emmaFace';
import { useAvatarSpeech } from '../lib/useAvatarSpeech';
import EmmaPortraitStage from './EmmaPortraitStage';
import {
  chapterAt,
  formatTimecode,
  sortChapters,
} from '../lib/prerecorded';
import { colors } from '../theme';
import { formatINR, type PrerecordedAvatarVideo, type Product } from '../types';

// Full-screen vertical player for a seller's PRE-RECORDED avatar
// explaining video (designed for 10 minutes), matching the reference
// screenshot: human avatar fills the screen, chat bubbles bottom-left,
// floating hearts right, product card with Buy Now, comment box +
// sound + heart at the bottom.
//
// Honesty rules:
// - Badge always says "Pre-recorded avatar video" (never fake LIVE).
// - Demo sessions have no video file: the realistic portrait poster
//   is shown with a simulated timeline and a DEMO label — we never
//   bundle a fake human video claiming to be real.
// - Real sessions play the seller's uploaded/generated MP4/HLS via
//   expo-video (Nuance Labs / HeyGen / D-ID / Tavus render or camera
//   recording), with chapters switching the product card overlay.

interface ChatBubble {
  id: string;
  user: string;
  text: string;
}

const DEMO_CHAT: ChatBubble[] = [
  { id: 'd1', user: 'Alex', text: 'Love it! 💖' },
  { id: 'd2', user: 'Emma', text: 'Where can I buy this?' },
  { id: 'd3', user: 'priya.shops', text: 'Price please 🙏' },
];

export interface PrerecordedAvatarPlayerProps {
  video: PrerecordedAvatarVideo;
  products: Product[];
  onBuyNow: (product: Product) => void;
  onClose?: () => void;
  /** Cart icon long path / toast tap: open the cart screen. */
  onOpenCart?: () => void;
  /** Only the open show plays; leaving the screen pauses voice. */
  isActive?: boolean;
  /** Feed-level audio unlock: one tap enables Emma voice for all rooms. */
  audioUnlocked?: boolean;
  onAudioUnlock?: () => void;
}

export default function PrerecordedAvatarPlayer({
  video,
  products,
  onBuyNow,
  onClose,
  onOpenCart,
  isActive = true,
  audioUnlocked: audioUnlockedProp,
  onAudioUnlock,
}: PrerecordedAvatarPlayerProps) {
  const persona = getAvatar(video.avatarId);
  const portrait = getAvatarPortrait(video.avatarId);
  const hasRealVideo = Boolean(video.videoUrl);
  const duration = Math.max(1, video.durationSeconds || 600);
  const chapters = useMemo(
    () => sortChapters(video.chapters ?? []),
    [video.chapters],
  );

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [loop, setLoop] = useState(true);
  const [position, setPosition] = useState(0);
  const [liked, setLiked] = useState(false);
  const [comment, setComment] = useState('');
  const [chat, setChat] = useState<ChatBubble[]>(DEMO_CHAT);
  const [showChapters, setShowChapters] = useState(false);
  // Right-rail actions (v0.3.9): Bid / Cart / Share / Like.
  const addToCart = useCart((s) => s.add);
  const cartCount = useCart((s) => s.count());
  const [showBid, setShowBid] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [bidState, setBidState] = useState<{
    productId: string;
    currentPaise: number;
    bidCount: number;
    auctionId: string | null;
    note: string | null;
  } | null>(null);
  const [bidBusy, setBidBusy] = useState(false);
  const [audioUnlockedLocal, setAudioUnlockedLocal] = useState(false);
  const audioUnlocked = audioUnlockedProp ?? audioUnlockedLocal;
  const [speechNonce, setSpeechNonce] = useState(0);
  const speech = useAvatarSpeech(persona);
  const speechRef = useRef(speech);
  speechRef.current = speech;
  const spokenChapterRef = useRef<string | null>(null);
  const heartAnim = useRef(new Animated.Value(0)).current;
  const trackWidthRef = useRef(320);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const windowSize = useWindowDimensions();
  const sway = useRef(new Animated.Value(0)).current;
  const bob = useRef(new Animated.Value(0)).current;

  // Real video playback (expo-video). Source null in demo/poster mode.
  const player = useVideoPlayer(
    hasRealVideo ? { uri: video.videoUrl as string } : null,
    (p) => {
      p.loop = true;
      p.timeUpdateEventInterval = 0.5;
    },
  );
  // Uploaded product demo clip, shown inset during demo/explanation
  // chapters while Emma speaks (muted so Emma's voice stays clear).
  const productVideoUri =
    video.productVideoUrl ?? products[0]?.videoUrl ?? null;
  const productPlayer = useVideoPlayer(
    productVideoUri ? { uri: resolveImageUrl(productVideoUri) as string } : null,
    (p) => {
      p.loop = true;
      p.muted = true;
    },
  );
  const { isPlaying } = useEvent(player, 'playingChange', {
    isPlaying: player.playing,
  });
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (hasRealVideo) setPosition(currentTime);
  });
  useEffect(() => {
    if (hasRealVideo) setPlaying(isPlaying);
  }, [hasRealVideo, isPlaying]);
  useEffect(() => {
    player.loop = loop;
    player.muted = muted;
  }, [player, loop, muted]);

  // Player lifecycle: play when open, pause when leaving so
  // video + avatar speech never run for hidden pages.
  useEffect(() => {
    if (isActive && audioUnlocked) {
      if (hasRealVideo) player.play();
      else setPlaying(true);
    } else {
      if (hasRealVideo) player.pause();
      setPlaying(false);
      spokenChapterRef.current = null;
      speechRef.current.stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, hasRealVideo, audioUnlocked]);

  // Simulated timeline for demo poster mode (1s ticks, honest label).
  useEffect(() => {
    if (hasRealVideo || !playing) return;
    const t = setInterval(() => {
      setPosition((pos) => {
        if (pos + 1 >= duration) return loop ? 0 : duration;
        return pos + 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [hasRealVideo, playing, duration, loop]);
  useEffect(() => {
    if (!hasRealVideo && !loop && position >= duration) setPlaying(false);
  }, [hasRealVideo, loop, position, duration]);

  // Floating hearts loop (screenshot right rail).
  useEffect(() => {
    const anim = Animated.loop(
      Animated.timing(heartAnim, {
        toValue: 1,
        duration: 2600,
        useNativeDriver: true,
      }),
    );
    anim.start();
    return () => anim.stop();
  }, [heartAnim]);

  // Emma face life (preview portrait only): slow breathing sway +
  // gentle speaking head bob. Real MP4s keep their own motion.
  useEffect(() => {
    if (hasRealVideo) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(sway, { toValue: 1, duration: 3200, useNativeDriver: true }),
        Animated.timing(sway, { toValue: 0, duration: 3200, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [hasRealVideo, sway]);
  // v0.3.5: lips/expressions run for the whole voiceover session.
  // Gating on speech.speaking alone froze Emma between TTS chunks /
  // when boundary callbacks were swallowed on device.
  const emmaSpeaking =
    !hasRealVideo && playing && isActive && audioUnlocked && !muted;
  useEffect(() => {
    if (!emmaSpeaking) {
      bob.stopAnimation();
      Animated.timing(bob, { toValue: 0, duration: 180, useNativeDriver: true }).start();
      return;
    }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 420, useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 420, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [emmaSpeaking, bob]);

  const activeChapter = chapterAt(chapters, position);
  const activeProduct =
    products.find((p) => p.id === activeChapter?.productId) ??
    products.find((p) => video.productIds.includes(p.id)) ??
    products[0] ??
    null;
  const productImageUri = resolveImageUrl(
    video.productImageUrl ??
      activeProduct?.imageUrl ??
      activeProduct?.imageUrls?.[0] ??
      null,
  );
  const showProductMedia =
    Boolean(productVideoUri || productImageUri) &&
    /demo|explanation/i.test(activeChapter?.title ?? '');
  useEffect(() => {
    if (showProductMedia && playing && isActive && productVideoUri) {
      productPlayer.muted = true;
      productPlayer.play();
    } else {
      productPlayer.pause();
    }
  }, [showProductMedia, playing, isActive, productVideoUri, productPlayer]);
  const progress = Math.min(1, position / duration);
  const chapterIndex = activeChapter
    ? chapters.findIndex(
        (c) =>
          c.startSeconds === activeChapter.startSeconds &&
          c.title === activeChapter.title,
      )
    : -1;
  const chapterEnd =
    chapterIndex >= 0 && chapters[chapterIndex + 1]
      ? chapters[chapterIndex + 1].startSeconds
      : duration;
  const chapterKey = activeChapter
    ? `${activeChapter.startSeconds}:${activeChapter.title}`
    : null;

  // Face expression follows the chapter (hook happy, demo excited,
  // Q&A thinking, offer/closing warm) while Emma speaks.
  const emmaExpression = expressionForSentence(
    activeChapter?.title ?? '',
    speech.caption || activeChapter?.script || '',
    Math.max(0, speech.chunkIndex),
    emmaSpeaking,
  );
  const emmaPose = expressionPose(emmaExpression);
  const currentWord =
    speech.caption && speech.wordIndex >= 0
      ? (speech.caption.split(/\s+/)[speech.wordIndex] ?? '')
      : '';

  const unlockAudio = useCallback(() => {
    setAudioUnlockedLocal(true);
    onAudioUnlock?.();
    setMuted(false);
    speechRef.current.setMuted(false);
    spokenChapterRef.current = null;
    setSpeechNonce((n) => n + 1);
    if (!hasRealVideo) setPlaying(true);
    else player.play();
  }, [hasRealVideo, onAudioUnlock, player]);

  // Emma voiceover: demo/preview sessions have no audio track, so
  // Emma speaks the chapter script via TTS, sentence by sentence.
  // Real MP4s keep their own recorded voice (never double-speak).
  useEffect(() => {
    if (
      !shouldUseEmmaTts({ hasRealVideo, playing, audioUnlocked, isActive }) ||
      !activeChapter ||
      !chapterKey
    ) {
      return;
    }
    const spokenKey = `${chapterKey}#${speechNonce}`;
    if (spokenChapterRef.current === spokenKey) return;
    spokenChapterRef.current = spokenKey;
    const lines = chapterVoiceoverLines(activeChapter, activeProduct, chapterEnd);
    speechRef.current.speak(lines.join(' '), { interrupt: true, priority: 3 });
    // activeProduct identity changes per render in mock lists; chapter
    // key + nonce are the real triggers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasRealVideo, playing, audioUnlocked, isActive, chapterKey, speechNonce]);

  // Pause / mute / unmount always silence Emma immediately.
  useEffect(() => {
    if (!playing || !isActive) {
      spokenChapterRef.current = null;
      speechRef.current.stop();
    }
  }, [playing, isActive]);
  useEffect(() => {
    speechRef.current.setMuted(muted);
    if (!muted && playing && audioUnlocked && !hasRealVideo) {
      spokenChapterRef.current = null;
      setSpeechNonce((n) => n + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [muted]);

  const togglePlay = useCallback(() => {
    if (!audioUnlocked) {
      unlockAudio();
      return;
    }
    if (hasRealVideo) {
      if (player.playing) player.pause();
      else player.play();
    } else {
      setPlaying((p) => {
        if (p) speechRef.current.stop();
        return !p;
      });
    }
  }, [audioUnlocked, hasRealVideo, player, unlockAudio]);

  const seekTo = useCallback(
    (seconds: number) => {
      const target = Math.min(Math.max(0, seconds), duration);
      setPosition(target);
      spokenChapterRef.current = null;
      speechRef.current.stop();
      setSpeechNonce((n) => n + 1);
      if (hasRealVideo) player.currentTime = target;
    },
    [duration, hasRealVideo, player],
  );

  const sendComment = () => {
    const text = comment.trim();
    if (!text) return;
    setChat((prev) => [
      ...prev.slice(-3),
      { id: `c-${Date.now()}`, user: 'you', text },
    ]);
    setComment('');
  };


  // --- Right-rail actions: Bid / Cart / Share (v0.3.9) ---
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const bidStartPaise = activeProduct?.auctionStartPricePaise ?? 100;
  const bidIncrementPaise = activeProduct?.auctionIncrementPaise ?? 5000;
  const bidCurrentPaise =
    bidState && bidState.productId === activeProduct?.id
      ? bidState.currentPaise
      : bidStartPaise;
  const bidCount =
    bidState && bidState.productId === activeProduct?.id
      ? bidState.bidCount
      : 0;
  const nextBidPaise =
    bidCount === 0 ? bidStartPaise : bidCurrentPaise + bidIncrementPaise;
  const bidOptions = [
    nextBidPaise,
    nextBidPaise + bidIncrementPaise,
    nextBidPaise + bidIncrementPaise * 4,
  ];

  const openBidPanel = useCallback(async () => {
    setShowBid((v) => !v);
    setShowChapters(false);
    if (USE_MOCKS || !activeProduct) return;
    // Real mode: use the show's live auction when one is attached.
    try {
      const res = await api.getShowAuction(video.id);
      if (res.activeAuction) {
        setBidState({
          productId: activeProduct.id,
          currentPaise: res.activeAuction.currentPricePaise,
          bidCount: 1,
          auctionId: res.activeAuction.id,
          note: null,
        });
      } else {
        setBidState((prev) =>
          prev && prev.productId === activeProduct.id
            ? prev
            : {
                productId: activeProduct.id,
                currentPaise: bidStartPaise,
                bidCount: 0,
                auctionId: null,
                note: 'No live auction attached to this show yet — preview bid only.',
              },
        );
      }
    } catch {
      setBidState((prev) =>
        prev && prev.productId === activeProduct.id
          ? prev
          : {
              productId: activeProduct.id,
              currentPaise: bidStartPaise,
              bidCount: 0,
              auctionId: null,
              note: 'Could not load a live auction — preview bid only.',
            },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProduct?.id, video.id]);

  const placeBid = useCallback(
    async (amountPaise: number) => {
      if (!activeProduct || bidBusy) return;
      setBidBusy(true);
      try {
        const auctionId =
          bidState?.auctionId ?? `preview-${video.id}-${activeProduct.id}`;
        const res = await api.placeBid(auctionId, amountPaise);
        setBidState({
          productId: activeProduct.id,
          currentPaise: amountPaise,
          bidCount: bidCount + 1,
          auctionId: bidState?.auctionId ?? null,
          note: bidState?.note ?? null,
        });
        showToast(
          res.demo || !bidState?.auctionId
            ? `Bid placed ${formatINR(amountPaise)} — you're winning! (demo)`
            : `Bid placed ${formatINR(amountPaise)} — you're winning!`,
        );
        setChat((prev) => [
          ...prev.slice(-3),
          {
            id: `bid-${Date.now()}`,
            user: 'you',
            text: `Bid ${formatINR(amountPaise)} 🔨`,
          },
        ]);
      } catch (e) {
        showToast(
          e instanceof Error ? e.message : 'Bid failed — try again.',
        );
      } finally {
        setBidBusy(false);
      }
    },
    [activeProduct, bidBusy, bidCount, bidState, showToast, video.id],
  );

  const handleCartTap = useCallback(() => {
    if (!activeProduct) return;
    addToCart(activeProduct);
    showToast(`Added to cart ✓ ${activeProduct.title}`);
  }, [activeProduct, addToCart, showToast]);

  const handleShare = useCallback(async () => {
    const url =
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      window.location?.href
        ? window.location.href
        : `shopon://prerecorded/${video.id}`;
    const message = activeProduct
      ? `Watch Emma explain ${activeProduct.title} (${formatINR(activeProduct.pricePaise)}) on ShopOn — 10-min pre-recorded show: ${url}`
      : `Watch this 10-min Emma show on ShopOn: ${url}`;
    try {
      if (Platform.OS === 'web') {
        const nav = typeof navigator !== 'undefined' ? navigator : null;
        if (nav && typeof nav.share === 'function') {
          await nav.share({ title: video.title, text: message, url });
          showToast('Shared ✓');
          return;
        }
        if (nav?.clipboard?.writeText) {
          await nav.clipboard.writeText(message);
          showToast('Link copied ✓ Paste to share');
          return;
        }
      }
      await Share.share({ title: video.title, message, url });
    } catch {
      // User dismissed the share sheet — not an error to shout about.
    }
  }, [activeProduct, showToast, video.id, video.title]);

  return (
    <View
      style={styles.root}
      onLayout={(e) =>
        setStageSize({
          width: e.nativeEvent.layout.width,
          height: e.nativeEvent.layout.height,
        })
      }
    >
      {/* Base portrait layer (v0.3.11): plain explicit-size image
          under everything, so Emma's face is visible immediately on
          open — before play tap — even if the animated stage or a
          video poster fails to paint. */}
      {!hasRealVideo && portrait ? (
        <Image
          source={portrait}
          resizeMode="cover"
          accessibilityLabel="Emma portrait"
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: stageSize.width || Math.min(windowSize.width, 460),
            height: stageSize.height || windowSize.height,
          }}
        />
      ) : null}

      {/* Video / poster stage */}
      {hasRealVideo ? (
        <VideoView
          style={StyleSheet.absoluteFill}
          player={player}
          contentFit="cover"
          nativeControls={false}
          playsInline
        />
      ) : portrait ? (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              transform: [
                {
                  scale: sway.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1.04, 1.07],
                  }),
                },
                {
                  translateY: Animated.add(
                    sway.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, -6],
                    }),
                    bob.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, 9],
                    }),
                  ),
                },
                {
                  rotate: sway.interpolate({
                    inputRange: [0, 1],
                    outputRange: [
                      `${emmaPose.headTilt - 1.3}deg`,
                      `${emmaPose.headTilt + 1.3}deg`,
                    ],
                  }),
                },
              ],
            },
          ]}
        >
          {/* Blurred fill so wide desktop web has no empty bars.
              Explicit pixel size: absoluteFill let RN Web fall back
              to the intrinsic 800x1000 image size (v0.3.6 fix). */}
          <Image
            source={portrait}
            resizeMode="cover"
            blurRadius={18}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: stageSize.width || Math.min(windowSize.width, 460),
              height: stageSize.height || windowSize.height,
              opacity: 0.55,
            }}
          />
          <View style={styles.scrim} pointerEvents="none" />
          {/* Portrait + face overlay share one explicit measured
              stage, so the mouth sits on Emma's lips at every size. */}
          <EmmaPortraitStage
            containerWidth={stageSize.width || Math.min(windowSize.width, 460)}
            containerHeight={stageSize.height || windowSize.height}
            portrait={portrait}
            speaking={emmaSpeaking}
            mouthLevel={speech.mouthLevel}
            mouthWidth={speech.mouthWidth}
            currentWord={currentWord}
            expression={emmaExpression}
            showFace={video.avatarId === 'emma'}
          />
        </Animated.View>
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.posterFallback]}>
          <Text style={styles.posterEmoji}>{persona.accessory}</Text>
        </View>
      )}

      {/* Top bar: honest badge + title + close */}
      <View style={styles.topBar}>
        <View style={styles.badge}>
          <Ionicons name="play-circle" size={14} color="#fff" />
          <Text style={styles.badgeText}>
            Pre-recorded avatar video{video.isDemo ? ' · DEMO' : ''}
          </Text>
        </View>
        {onClose ? (
          <Pressable style={styles.iconBtn} onPress={onClose} hitSlop={8}>
            <Ionicons name="close" size={20} color="#fff" />
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.title} numberOfLines={2}>
        {video.title}
      </Text>
      <Text style={styles.subtitle} numberOfLines={1}>
        {persona.name} explains · {formatTimecode(duration)} ·{' '}
        {video.provider === 'nuance' && video.videoUrl
          ? 'Nuance Labs recording (seller upload)'
          : video.avatarId === 'emma'
            ? 'Emma-style preview'
            : video.provider === 'portrait'
              ? 'Realistic portrait presenter'
              : `${video.provider} avatar video`}
      </Text>

      {!hasRealVideo && video.avatarId === 'emma' ? (
        <View style={styles.expressionChip}>
          <Text style={styles.expressionChipText}>
            {EXPRESSION_META[emmaExpression].emoji} Emma ·{' '}
            {EXPRESSION_META[emmaExpression].label}
            {emmaSpeaking ? ' · v0.3.12 Emma lips moving' : ''}
          </Text>
        </View>
      ) : null}

      {/* Floating hearts (right rail) */}
      <View style={styles.hearts} pointerEvents="none">
        {[0, 1, 2].map((i) => (
          <Animated.View
            key={i}
            style={{
              opacity: heartAnim.interpolate({
                inputRange: [0, 0.2, 0.8, 1],
                outputRange: [0, 1, 1, 0],
              }),
              transform: [
                {
                  translateY: heartAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [30 + i * 14, -90 - i * 20],
                  }),
                },
              ],
            }}
          >
            <View style={styles.heartBubble}>
              <Ionicons name="heart" size={18} color="#fff" />
            </View>
          </Animated.View>
        ))}
      </View>

      {/* Uploaded product video/image inset (demo chapters) */}
      {showProductMedia ? (
        <View style={styles.productMedia}>
          {productVideoUri ? (
            <VideoView
              style={StyleSheet.absoluteFill}
              player={productPlayer}
              contentFit="cover"
              nativeControls={false}
              playsInline
            />
          ) : productImageUri ? (
            <Image
              source={{ uri: productImageUri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          ) : null}
          <View style={styles.productMediaLabel}>
            <Text style={styles.productMediaLabelText}>
              {productVideoUri ? 'Your product video' : 'Your product photo'}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Chat bubbles (left) */}
      <View style={styles.chat}>
        {chat.slice(-3).map((line) => (
          <View key={line.id} style={styles.chatBubble}>
            <View style={styles.chatAvatar}>
              <Text style={styles.chatAvatarText}>
                {line.user.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={styles.chatTextWrap}>
              <Text style={styles.chatUser}>{line.user}</Text>
              <Text style={styles.chatText}>{line.text}</Text>
            </View>
          </View>
        ))}
      </View>

      {/* Caption: current chapter script line */}
      {!showBid && (speech.caption || activeChapter?.script) ? (
        <View style={styles.caption}>
          <Text style={styles.captionText} numberOfLines={3}>
            {speech.caption
              ? speech.caption.split(/\s+/).map((word, i) => (
                  <Text
                    key={`${word}-${i}`}
                    style={i === speech.wordIndex ? styles.captionWordActive : undefined}
                  >
                    {word}{' '}
                  </Text>
                ))
              : activeChapter?.script}
          </Text>
          {!hasRealVideo ? (
            <Text style={styles.voiceNote}>
              {muted
                ? 'Emma voice muted — tap sound to hear her speak'
                : speech.speaking
                  ? `Emma lips moving · speaking · ${speech.speed}× voice`
                  : 'Emma voice ready'}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* First-tap audio unlock (browser/device autoplay rules) */}
      {!audioUnlocked ? (
        <Pressable style={styles.unlockOverlay} onPress={unlockAudio}>
          <View style={styles.unlockBtn}>
            <Ionicons name="volume-high" size={30} color="#fff" />
          </View>
          <Text style={styles.unlockText}>Tap play — Emma will speak</Text>
          <Text style={styles.unlockSub}>
            {hasRealVideo
              ? 'Sound on for the recorded avatar voice'
              : 'Emma voiceover explains every chapter out loud'}
          </Text>
        </Pressable>
      ) : null}

      {/* Product card overlay (switches per chapter) */}
      {activeProduct ? (
        <View style={styles.productCard}>
          <View style={styles.productThumb}>
            {productImageUri ? (
              <Image
                source={{ uri: productImageUri }}
                style={styles.productThumbImage}
                resizeMode="cover"
              />
            ) : (
              <Text style={styles.productEmoji}>
                {activeProduct.emoji ?? '🛍️'}
              </Text>
            )}
          </View>
          <View style={styles.productInfo}>
            <Text style={styles.productTitle} numberOfLines={2}>
              {activeProduct.title}
            </Text>
            <View style={styles.priceRow}>
              <Text style={styles.price}>
                {formatINR(activeProduct.pricePaise)}
              </Text>
              {activeProduct.compareAtPaise &&
              activeProduct.compareAtPaise > activeProduct.pricePaise ? (
                <Text style={styles.comparePrice}>
                  ✓ {formatINR(activeProduct.compareAtPaise)}
                </Text>
              ) : null}
            </View>
            <Text style={styles.chapterLabel} numberOfLines={1}>
              {formatTimecode(activeChapter?.startSeconds ?? 0)} ·{' '}
              {activeChapter?.title ?? 'Now explaining'}
            </Text>
          </View>
          <Pressable
            style={styles.buyBtn}
            onPress={() => onBuyNow(activeProduct)}
          >
            <Text style={styles.buyBtnText}>Buy Now</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Chapters list */}
      {showChapters ? (
        <View style={styles.chapterList}>
          {chapters.map((chapter) => (
            <Pressable
              key={`${chapter.startSeconds}-${chapter.title}`}
              style={styles.chapterRow}
              onPress={() => {
                seekTo(chapter.startSeconds);
                setShowChapters(false);
              }}
            >
              <Text style={styles.chapterTime}>
                {formatTimecode(chapter.startSeconds)}
              </Text>
              <Text style={styles.chapterTitle} numberOfLines={1}>
                {chapter.title}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}


      {/* Right action rail: Bid / Cart / Share / Like (v0.3.9).
          Sits right edge, above product card, clear of Emma's face. */}
      <View style={styles.actionRail}>
        <Pressable
          style={styles.railBtn}
          onPress={() => void openBidPanel()}
          accessibilityLabel="Bid on this product"
        >
          <View style={[styles.railCircle, showBid && styles.railCircleActive]}>
            <Ionicons name="hammer" size={24} color="#fff" />
          </View>
          <Text style={styles.railLabel}>Bid</Text>
          <Text style={styles.railSub}>{formatINR(bidCurrentPaise)}</Text>
        </Pressable>
        <Pressable
          style={styles.railBtn}
          onPress={handleCartTap}
          accessibilityLabel="Add this product to cart"
        >
          <View style={styles.railCircle}>
            <Ionicons name="cart" size={24} color="#fff" />
            {cartCount > 0 ? (
              <View style={styles.cartBadge}>
                <Text style={styles.cartBadgeText}>
                  {cartCount > 99 ? '99+' : cartCount}
                </Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.railLabel}>Cart</Text>
        </Pressable>
        <Pressable
          style={styles.railBtn}
          onPress={() => void handleShare()}
          accessibilityLabel="Share this show"
        >
          <View style={styles.railCircle}>
            <Ionicons name="share-social" size={24} color="#fff" />
          </View>
          <Text style={styles.railLabel}>Share</Text>
        </Pressable>
        <Pressable
          style={styles.railBtn}
          onPress={() => setLiked((v) => !v)}
          accessibilityLabel="Like this show"
        >
          <View style={styles.railCircle}>
            <Ionicons
              name={liked ? 'heart' : 'heart-outline'}
              size={24}
              color={liked ? colors.primary : '#fff'}
            />
          </View>
          <Text style={styles.railLabel}>Like</Text>
        </Pressable>
      </View>

      {/* Bid panel */}
      {showBid && activeProduct ? (
        <View style={styles.bidPanel}>
          <View style={styles.bidHeader}>
            <Text style={styles.bidTitle} numberOfLines={1}>
              🔨 Bid · {activeProduct.title}
            </Text>
            <Pressable onPress={() => setShowBid(false)} hitSlop={8}>
              <Ionicons name="close" size={20} color={colors.text} />
            </Pressable>
          </View>
          <Text style={styles.bidCurrent}>
            Current bid {formatINR(bidCurrentPaise)}
            {bidCount > 0 ? ` · ${bidCount} bid${bidCount > 1 ? 's' : ''}` : ' · starts here'}
            {' · '}Buy Now {formatINR(activeProduct.pricePaise)}
          </Text>
          {bidState?.note ? (
            <Text style={styles.bidNote}>{bidState.note}</Text>
          ) : USE_MOCKS ? (
            <Text style={styles.bidNote}>Demo auction — no real money.</Text>
          ) : null}
          <View style={styles.bidOptions}>
            {bidOptions.map((amount) => (
              <Pressable
                key={amount}
                style={[styles.bidOption, bidBusy && styles.bidOptionBusy]}
                disabled={bidBusy}
                onPress={() => void placeBid(amount)}
              >
                <Text style={styles.bidOptionText}>
                  Bid {formatINR(amount)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {/* Action toast (cart / bid / share feedback) */}
      {toast ? (
        <Pressable
          style={styles.toast}
          onPress={() => {
            setToast(null);
            if (toast.startsWith('Added to cart')) onOpenCart?.();
          }}
        >
          <Text style={styles.toastText} numberOfLines={2}>
            {toast}
            {toast.startsWith('Added to cart') && onOpenCart
              ? ' · Tap to view cart ›'
              : ''}
          </Text>
        </Pressable>
      ) : null}

      {/* Progress bar with chapter markers */}
      <View style={styles.progressWrap}>
        <Text style={styles.timeText}>
          {formatTimecode(position)} / {formatTimecode(duration)}
        </Text>
        <Pressable
          style={styles.progressTrack}
          onLayout={(e) => {
            trackWidthRef.current = e.nativeEvent.layout.width || 320;
          }}
          onPress={(e) => {
            seekTo((e.nativeEvent.locationX / trackWidthRef.current) * duration);
          }}
        >
          <View
            style={[styles.progressFill, { width: `${progress * 100}%` }]}
          />
          {chapters.map((chapter) => (
            <View
              key={`m-${chapter.startSeconds}`}
              style={[
                styles.marker,
                { left: `${(chapter.startSeconds / duration) * 100}%` },
              ]}
            />
          ))}
        </Pressable>
      </View>

      {/* Controls + comment row (screenshot bottom) */}
      <View style={styles.controls}>
        <Pressable style={styles.controlBtn} onPress={togglePlay}>
          <Ionicons name={playing ? 'pause' : 'play'} size={22} color="#fff" />
        </Pressable>
        <Pressable
          style={styles.controlBtn}
          onPress={() => seekTo(0)}
          accessibilityLabel="Replay from start"
        >
          <Ionicons name="refresh" size={20} color="#fff" />
        </Pressable>
        <Pressable
          style={[styles.controlBtn, loop && styles.controlBtnActive]}
          onPress={() => setLoop((v) => !v)}
          accessibilityLabel="Toggle loop"
        >
          <Ionicons name="repeat" size={20} color="#fff" />
        </Pressable>
        <Pressable
          style={styles.controlBtn}
          onPress={() => setShowChapters((v) => !v)}
          accessibilityLabel="Chapters"
        >
          <Ionicons name="list" size={20} color="#fff" />
        </Pressable>
        <Pressable
          style={styles.controlBtn}
          onPress={speech.cycleSpeed}
          accessibilityLabel="Emma voice speed"
        >
          <Text style={styles.speedText}>{speech.speed}×</Text>
        </Pressable>
        <View style={styles.commentBox}>
          <TextInput
            style={styles.commentInput}
            placeholder="Say something..."
            placeholderTextColor="rgba(255,255,255,0.7)"
            value={comment}
            onChangeText={setComment}
            onSubmitEditing={sendComment}
            returnKeyType="send"
          />
        </View>
        <Pressable
          style={styles.controlBtn}
          onPress={() => setMuted((v) => !v)}
          accessibilityLabel="Toggle sound"
        >
          <Ionicons
            name={muted ? 'volume-mute' : 'volume-high'}
            size={22}
            color="#fff"
          />
        </Pressable>
        <Pressable
          style={styles.controlBtn}
          onPress={() => setLiked((v) => !v)}
          accessibilityLabel="Like"
        >
          <Ionicons
            name={liked ? 'heart' : 'heart-outline'}
            size={22}
            color={liked ? colors.primary : '#fff'}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    height: '100%',
    // Warm dark plum, never pure black (v0.3.11 black-screen fix).
    backgroundColor: '#2a1530',
    overflow: 'hidden',
  },
  posterFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3b1030',
  },
  posterEmoji: { fontSize: 96 },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  topBar: {
    zIndex: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 14,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgeText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    zIndex: 10,
    color: '#fff',
    fontSize: 18,
    fontWeight: '800',
    paddingHorizontal: 14,
    marginTop: 10,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 6,
  },
  subtitle: {
    zIndex: 10,
    color: 'rgba(255,255,255,0.9)',
    fontSize: 13,
    paddingHorizontal: 14,
    marginTop: 2,
  },
  demoNote: {
    color: '#ffd7e6',
    fontSize: 12,
    paddingHorizontal: 14,
    marginTop: 4,
  },
  expressionChip: {
    alignSelf: 'flex-start',
    marginLeft: 14,
    marginTop: 8,
    backgroundColor: 'rgba(20,16,28,0.55)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  expressionChipText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  hearts: {
    position: 'absolute',
    right: 78,
    bottom: 300,
    alignItems: 'center',
    gap: 10,
  },
  heartBubble: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chat: {
    position: 'absolute',
    left: 12,
    bottom: 292,
    gap: 8,
    maxWidth: '68%',
  },
  chatBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(20,16,28,0.55)',
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  chatAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatAvatarText: { color: colors.primary, fontWeight: '800' },
  chatTextWrap: { flexShrink: 1 },
  chatUser: { color: '#fff', fontWeight: '700', fontSize: 12 },
  chatText: { color: '#fff', fontSize: 13 },
  caption: {
    position: 'absolute',
    left: 14,
    right: 86,
    bottom: 238,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  captionText: { color: '#fff', fontSize: 13, lineHeight: 18 },
  productCard: {
    zIndex: 15,
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 128,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 18,
    padding: 12,
  },
  productThumb: {
    width: 58,
    height: 58,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productEmoji: { fontSize: 30 },
  productThumbImage: { width: '100%', height: '100%', borderRadius: 12 },
  productMedia: {
    position: 'absolute',
    right: 78,
    top: 150,
    width: 128,
    height: 170,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.9)',
    backgroundColor: '#111',
  },
  productMediaLabel: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 6,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  productMediaLabelText: { color: '#fff', fontSize: 10, fontWeight: '800', textAlign: 'center' },
  productInfo: { flex: 1 },
  productTitle: { fontWeight: '700', fontSize: 15, color: colors.text },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  price: { color: colors.primary, fontWeight: '800', fontSize: 17 },
  comparePrice: { color: colors.success, fontSize: 13, fontWeight: '600' },
  chapterLabel: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  buyBtn: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  buyBtnText: { color: '#fff', fontWeight: '800' },
  chapterList: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 128,
    maxHeight: 260,
    backgroundColor: 'rgba(20,16,28,0.92)',
    borderRadius: 16,
    padding: 10,
  },
  chapterRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  chapterTime: { color: colors.primarySoft, fontWeight: '800', width: 44 },
  chapterTitle: { color: '#fff', flex: 1 },
  progressWrap: {
    zIndex: 15,
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 92,
  },
  timeText: { color: '#fff', fontSize: 12, fontWeight: '700', marginBottom: 5 },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.35)',
    overflow: 'visible',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  marker: {
    position: 'absolute',
    top: -3,
    width: 3,
    height: 12,
    borderRadius: 2,
    backgroundColor: '#fff',
  },
  controls: {
    zIndex: 15,
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  controlBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlBtnActive: { backgroundColor: colors.primary },
  commentBox: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 44,
    justifyContent: 'center',
  },
  commentInput: { color: '#fff', fontSize: 14 },
  captionWordActive: { color: '#ffd7e6', fontWeight: '900' },
  voiceNote: { color: '#ffd7e6', fontSize: 11, fontWeight: '700', marginTop: 4 },
  unlockOverlay: {
    zIndex: 18,
    position: 'absolute',
    left: 0,
    right: 0,
    top: '34%',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 24,
  },
  unlockBtn: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  unlockText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowRadius: 6,
  },
  unlockSub: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 13,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowRadius: 5,
  },
  speedText: { color: '#fff', fontWeight: '900', fontSize: 13 },
  actionRail: {
    position: 'absolute',
    right: 10,
    bottom: 228,
    alignItems: 'center',
    gap: 14,
    zIndex: 20,
  },
  railBtn: { alignItems: 'center', gap: 2 },
  railCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(20,16,28,0.62)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  railCircleActive: { backgroundColor: colors.primary },
  railLabel: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowRadius: 4,
  },
  railSub: {
    color: '#ffd7e6',
    fontSize: 11,
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowRadius: 4,
  },
  cartBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    borderWidth: 1.5,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  cartBadgeText: { color: '#fff', fontSize: 11, fontWeight: '900' },
  bidPanel: {
    position: 'absolute',
    left: 14,
    right: 86,
    bottom: 228,
    backgroundColor: 'rgba(255,255,255,0.97)',
    borderRadius: 18,
    padding: 14,
    zIndex: 25,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  bidHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bidTitle: { flex: 1, fontSize: 15, fontWeight: '800', color: colors.text },
  bidCurrent: { marginTop: 6, fontSize: 13, color: colors.text },
  bidNote: { marginTop: 3, fontSize: 12, color: colors.textMuted },
  bidOptions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  bidOption: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  bidOptionBusy: { opacity: 0.55 },
  bidOptionText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  toast: {
    position: 'absolute',
    left: 14,
    right: 86,
    bottom: 448,
    backgroundColor: 'rgba(20,16,28,0.88)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    zIndex: 30,
  },
  toastText: { color: '#fff', fontSize: 13, fontWeight: '700' },
});
