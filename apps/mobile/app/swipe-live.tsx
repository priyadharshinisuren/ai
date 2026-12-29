import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  Image,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import PrerecordedAvatarPlayer from '../src/components/PrerecordedAvatarPlayer';
import { api } from '../src/lib/api';
import { getAvatarPortrait } from '../src/lib/avatars';
import { useCart } from '../src/store/cart';
import { colors } from '../src/theme';
import type { PrerecordedAvatarVideo, Product } from '../src/types';

// v0.3.11 BLACK-SCREEN FIX (SingleShowSwipeFeed).
//
// User screenshot (VS Code web): the feed chrome rendered ("1/11"
// counter + chevron) but the Emma player was a completely black
// column — no Emma, no product card, no icons, no text.
//
// Root cause: the player lived inside a paging FlatList item whose
// height came from a measured onLayout pageHeight. On React Native
// Web that VirtualizedList paging cell can be offset/clipped outside
// the visible viewport (cell spacer/offset math + pagingEnabled),
// so the item content never paints in view while the absolutely
// positioned feed chrome (counter/arrows, outside the list) still
// shows over the dark stage background.
//
// Fix: NO FlatList. Exactly one show is rendered at a time, in a
// container with explicit non-zero width/height (window-dimension
// fallback, capped to the 460px desktop phone column). Swipe
// up/down is a direction-locked PanResponder (plus mouse wheel and
// arrow keys on web, plus tap chevrons), so there is no list cell
// that can be translated offscreen. An error boundary guarantees
// Emma's portrait + title + retry render even if the player throws.

class PlayerErrorBoundary extends Component<
  { video: PrerecordedAvatarVideo; onRetry: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(prev: { video: PrerecordedAvatarVideo }) {
    if (prev.video.id !== this.props.video.id && this.state.failed) {
      this.setState({ failed: false });
    }
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const portrait = getAvatarPortrait(this.props.video.avatarId);
    return (
      <View style={styles.fallback}>
        {portrait ? (
          <Image
            source={portrait}
            resizeMode="cover"
            style={StyleSheet.absoluteFill}
            accessibilityLabel="Emma portrait"
          />
        ) : null}
        <View style={styles.fallbackCard}>
          <Text style={styles.fallbackTitle}>{this.props.video.title}</Text>
          <Text style={styles.fallbackText}>
            Emma video hit a snag loading. Tap retry.
          </Text>
          <Pressable
            style={styles.btn}
            onPress={() => {
              this.setState({ failed: false });
              this.props.onRetry();
            }}
          >
            <Text style={styles.btnText}>Retry — load Emma video</Text>
          </Pressable>
        </View>
      </View>
    );
  }
}

export default function SwipePrerecordedFeed() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const add = useCart((s) => s.add);
  const windowSize = useWindowDimensions();
  const [videos, setVideos] = useState<PrerecordedAvatarVideo[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [measured, setMeasured] = useState({ width: 0, height: 0 });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [hintDismissed, setHintDismissed] = useState(false);
  const lastNavRef = useRef(0);

  // Explicit non-zero stage size: measured layout when available,
  // window dimensions otherwise. Width capped to the desktop phone
  // column so the player never stretches or collapses on wide web.
  const stageWidth =
    measured.width > 0
      ? measured.width
      : Math.min(windowSize.width || 390, 460);
  const stageHeight =
    measured.height > 0 ? measured.height : windowSize.height || 844;

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    setError(null);
    (async () => {
      try {
        const [list, all] = await Promise.all([
          api.listPrerecordedVideos(),
          api.getProducts({ limit: 50 }).catch(() => null),
        ]);
        if (cancelled) return;
        const productList: Product[] = Array.isArray(all)
          ? all
          : ((all as { items?: Product[] } | null)?.items ?? []);
        let shows = list;
        if (id && !shows.some((v) => v.id === id)) {
          const found = await api.getPrerecordedVideo(id).catch(() => null);
          if (found && !cancelled) shows = [found, ...shows];
        }
        if (cancelled) return;
        const start = Math.max(
          0,
          shows.findIndex((v) => v.id === id),
        );
        setCurrentIndex(start);
        setVideos(shows);
        setProducts(productList);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Could not load shows.');
        }
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, reloadNonce]);

  const goTo = useCallback(
    (index: number) => {
      setVideos((current) => {
        if (index < 0 || index >= current.length) return current;
        setHintDismissed(true);
        setCurrentIndex(index);
        return current;
      });
    },
    [],
  );

  const step = useCallback(
    (delta: number) => {
      const now = Date.now();
      if (now - lastNavRef.current < 450) return;
      lastNavRef.current = now;
      setCurrentIndex((prev) => {
        const next = prev + delta;
        if (next < 0 || next >= videos.length) return prev;
        setHintDismissed(true);
        return next;
      });
    },
    [videos.length],
  );

  // Direction-locked vertical swipe. Taps (buttons, rail, comment
  // box) never move enough to steal the responder.
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          Math.abs(gesture.dy) > 24 &&
          Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.5,
        onPanResponderRelease: (_evt, gesture) => {
          if (gesture.dy <= -60 || gesture.vy <= -0.5) step(1);
          else if (gesture.dy >= 60 || gesture.vy >= 0.5) step(-1);
        },
      }),
    [step],
  );

  // Desktop web: arrow keys change show.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') step(1);
      else if (e.key === 'ArrowUp') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step]);

  if (error || (loaded && videos.length === 0)) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>
          {error ?? 'Emma videos did not come. Tap retry.'}
        </Text>
        <Pressable
          style={styles.btn}
          onPress={() => setReloadNonce((n) => n + 1)}
        >
          <Text style={styles.btnText}>Retry — load Emma videos</Text>
        </Pressable>
        <Pressable style={styles.btn} onPress={() => router.back()}>
          <Text style={styles.btnText}>Go back</Text>
        </Pressable>
      </View>
    );
  }
  if (videos.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={styles.loading}>Loading Emma 10-min shows…</Text>
      </View>
    );
  }

  const safeIndex = Math.min(currentIndex, videos.length - 1);
  const current = videos[safeIndex];

  return (
    <View
      style={styles.root}
      onLayout={(e) =>
        setMeasured({
          width: e.nativeEvent.layout.width,
          height: e.nativeEvent.layout.height,
        })
      }
      {...panResponder.panHandlers}
      // Mouse wheel changes show on desktop web (RN Web prop).
      {...(Platform.OS === 'web'
        ? {
            onWheel: (e: { nativeEvent?: { deltaY?: number } }) => {
              const dy = e?.nativeEvent?.deltaY ?? 0;
              if (dy > 40) step(1);
              else if (dy < -40) step(-1);
            },
          }
        : {})}
    >
      {/* Exactly one show, explicit size — cannot be paged offscreen. */}
      <View style={{ width: stageWidth, height: stageHeight }}>
        <PlayerErrorBoundary
          video={current}
          onRetry={() => setReloadNonce((n) => n + 1)}
        >
          <PrerecordedAvatarPlayer
            key={current.id}
            video={current}
            products={products}
            isActive
            audioUnlocked={audioUnlocked}
            onAudioUnlock={() => setAudioUnlocked(true)}
            onClose={() => router.back()}
            onOpenCart={() => router.push('/cart')}
            onBuyNow={(product) => {
              add(product);
              router.push('/cart');
            }}
          />
        </PlayerErrorBoundary>
      </View>

      {!hintDismissed && videos.length > 1 ? (
        <View style={styles.hint} pointerEvents="none">
          <Ionicons name="swap-vertical" size={14} color="#fff" />
          <Text style={styles.hintText}>Swipe up/down for shows</Text>
        </View>
      ) : null}
      <View style={styles.position} pointerEvents="none">
        <Text style={styles.positionText}>
          {safeIndex + 1}/{videos.length}
        </Text>
      </View>

      {safeIndex > 0 ? (
        <Pressable
          style={[styles.arrow, styles.arrowUp]}
          onPress={() => goTo(safeIndex - 1)}
          accessibilityLabel="Previous show"
        >
          <Ionicons name="chevron-up" size={20} color="#fff" />
        </Pressable>
      ) : null}
      {safeIndex < videos.length - 1 ? (
        <Pressable
          style={[styles.arrow, styles.arrowDown]}
          onPress={() => goTo(safeIndex + 1)}
          accessibilityLabel="Next show"
        >
          <Ionicons name="chevron-down" size={20} color="#fff" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Warm dark plum, never pure black: even a failed stage reads as
  // a ShopOn surface, not a dead screen.
  root: { flex: 1, backgroundColor: '#2a1530', alignItems: 'center' },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    backgroundColor: '#2a1530',
    padding: 24,
  },
  loading: { color: '#fff' },
  error: { color: '#fff', textAlign: 'center' },
  btn: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  btnText: { color: '#fff', fontWeight: '800' },
  fallback: { flex: 1, backgroundColor: '#2a1530' },
  fallbackCard: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 48,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 18,
    padding: 16,
    gap: 8,
    alignItems: 'flex-start',
  },
  fallbackTitle: { fontSize: 17, fontWeight: '800', color: colors.text },
  fallbackText: { fontSize: 14, color: colors.textMuted },
  hint: {
    position: 'absolute',
    top: 146,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(20,16,28,0.55)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    zIndex: 40,
  },
  hintText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  position: {
    position: 'absolute',
    top: 146,
    right: 14,
    backgroundColor: 'rgba(20,16,28,0.55)',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
    zIndex: 40,
  },
  positionText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  arrow: {
    position: 'absolute',
    left: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(20,16,28,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 40,
  },
  arrowUp: { top: '42%' },
  arrowDown: { top: '52%' },
});
