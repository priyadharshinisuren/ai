import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { homeCategories } from '../../src/data/mock';
import { api } from '../../src/lib/api';
import { useSettings } from '../../src/lib/settings';
import { useCart } from '../../src/store/cart';
import { colors, radius } from '../../src/theme';
import {
  formatINR,
  type HomeCategory,
  type PrerecordedAvatarVideo,
  type Product,
} from '../../src/types';

// ScreenshotHome v0.3.12 — ShopOn Home screenshot-style (2026-12-29 reference): Search SHOPON,
// category tiles, seller strip, big promo hero, then a 2-column grid of
// Emma pre-recorded 10-min shows + product cards. All shows stay honest
// PRE-RECORDED · 10:00 Emma videos; tapping any card opens the swipe feed
// at that show (Bid/Cart/Share rail, voice, lip-sync inside).
const FOR_YOU: HomeCategory = homeCategories[0];
const EXTRA_TILES: HomeCategory[] = [
  { id: 'vintage', label: 'Vintage', emoji: '🧥', color: '#dcfce7' },
  { id: 'gaming', label: 'Gaming', emoji: '🎮', color: '#ede9fe' },
];

// Curated first-screen order like the reference screenshot.
const PREFERRED = ['p1', 'p10', 'p9', 'p2', 'p4', 'p8', 'p11', 'p3', 'p5', 'p7', 'p6'];

const PROMO: Record<string, { lines: string[]; colors: [string, string] }> = {
  Sneakers: { lines: ['DEADSTOCK', 'HEAT DROPS'], colors: ['#dc2626', '#f59e0b'] },
  Electronics: { lines: ['TECH & WATCH', 'FLASH SALE'], colors: ['#312e81', '#7c3aed'] },
  'Trading Cards': { lines: ['GRAIL', 'BREAKS'], colors: ['#f59e0b', '#dc2626'] },
  Fashion: { lines: ['90s VINTAGE', 'STEALS'], colors: ['#065f46', '#0d9488'] },
  Beauty: { lines: ['GLOW UP', 'DROPS'], colors: ['#db2777', '#f472b6'] },
};
const promoFor = (category?: string) =>
  PROMO[category ?? ''] ?? { lines: ['EMMA', '10-MIN SHOW'], colors: ['#7c3aed', '#f4005f'] as [string, string] };

interface HomeItem {
  video: PrerecordedAvatarVideo;
  product?: Product;
}

function SellerLine({ name }: { name: string }) {
  return (
    <View style={styles.sellerLine}>
      <View style={styles.sellerDot}>
        <Text style={styles.sellerDotText}>{(name[0] ?? 'S').toUpperCase()}</Text>
      </View>
      <Text style={styles.sellerName} numberOfLines={1}>{name}</Text>
    </View>
  );
}

export default function Home() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const pageWidth = Math.min(width, 460);
  const cardWidth = (pageWidth - 36) / 2;
  const apiUrl = useSettings((s) => s.apiUrl);
  const cartCount = useCart((s) => s.count());
  const [selected, setSelected] = useState('For You');
  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState<HomeCategory[]>([FOR_YOU]);
  const [videos, setVideos] = useState<PrerecordedAvatarVideo[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      const [cats, vids, prods] = await Promise.allSettled([
        api.getCategories(),
        api.listPrerecordedVideos(),
        api.getProducts({ limit: 24 }),
      ]);
      if (cats.status === 'fulfilled') {
        const merged = [FOR_YOU, ...cats.value];
        for (const t of EXTRA_TILES) {
          if (!merged.some((c) => c.label === t.label)) merged.push(t);
        }
        setCategories(merged);
      }
      if (prods.status === 'fulfilled') setProducts(prods.value.items);
      if (vids.status === 'fulfilled') setVideos(vids.value);
      else setError('Could not load Emma videos. Tap retry.');
      setLoading(false);
      setRefreshing(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apiUrl],
  );

  useEffect(() => { void load(); }, [load]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      api.listPrerecordedVideos()
        .then((v) => { if (!cancelled && v.length) setVideos(v); })
        .catch(() => undefined);
      api.getNotifications()
        .then((p) => { if (!cancelled) setUnreadCount(p.unreadCount); })
        .catch(() => { if (!cancelled) setUnreadCount(0); });
      return () => { cancelled = true; };
    }, []),
  );

  const items = useMemo<HomeItem[]>(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    const all = videos.map((video) => ({
      video,
      product: byId.get(video.productIds[0] ?? ''),
    }));
    const rank = (i: HomeItem) => {
      const idx = PREFERRED.indexOf(i.product?.id ?? '');
      return idx === -1 ? 99 : idx;
    };
    const sorted = [...all].sort((a, b) => rank(a) - rank(b));
    if (selected === 'For You') return sorted;
    const filtered = sorted.filter((i) => i.product?.category === selected);
    return filtered.length ? filtered : sorted;
  }, [videos, products, selected]);

  const hero = useMemo(
    () => items.find((i) => i.product?.category === 'Trading Cards') ?? items[0],
    [items],
  );
  const gridItems = items.filter((i) => i.video.id !== hero?.video.id);

  const openShow = (video: PrerecordedAvatarVideo) =>
    router.push({ pathname: '/swipe-live', params: { id: video.id } });

  const submitSearch = () =>
    router.push({ pathname: '/explore', params: { segment: 'shop', q: query.trim() } });

  return (
    <View style={styles.container}>
      {/* Search SHOPON + bell + cart (screenshot top bar) */}
      <View style={styles.headerRow}>
        <View style={styles.searchRow}>
          <Ionicons name="search" size={18} color={colors.primary} />
          <TextInput
            style={styles.search}
            placeholder="Search SHOPON"
            placeholderTextColor={colors.textFaint}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={submitSearch}
            returnKeyType="search"
          />
        </View>
        <Pressable style={styles.iconBtn} accessibilityLabel="Notifications" onPress={() => router.push('/notifications')}>
          <Ionicons name="notifications-outline" size={22} color={colors.text} />
          {unreadCount > 0 ? (
            <View style={styles.badge}><Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text></View>
          ) : null}
        </Pressable>
        <Pressable style={styles.iconBtn} accessibilityLabel="Cart" onPress={() => router.push('/cart')}>
          <Ionicons name="cart-outline" size={22} color={colors.text} />
          {cartCount > 0 ? (
            <View style={styles.badge}><Text style={styles.badgeText}>{cartCount > 99 ? '99+' : cartCount}</Text></View>
          ) : null}
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />
        }
      >
        {/* Category tiles: For You pink selected, Trading Cards, Sneakers… */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiles}>
          {categories.map((c) => {
            const active = selected === c.label;
            return (
              <Pressable
                key={c.id}
                onPress={() => setSelected(c.label)}
                style={[styles.tile, { backgroundColor: active ? colors.primary : colors.surfaceMuted }, active && styles.tileActive]}
              >
                <Text style={[styles.tileLabel, active && styles.tileLabelActive]} numberOfLines={1}>{c.label}</Text>
                <View style={[styles.tileIcon, { backgroundColor: active ? '#fff7e0' : c.color }]}>
                  <Text style={styles.tileEmoji}>{c.emoji}</Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Seller strip */}
        <View style={styles.sellerStrip}>
          <View style={styles.stripAvatar}><Text style={styles.stripAvatarText}>C</Text></View>
          <Text style={styles.stripName}>cardvault_live</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          <View style={{ flex: 1 }} />
          <Text style={styles.stripTag}>Trading Cards</Text>
        </View>

        {loading && !hero ? (
          <View style={styles.stateWrap}>
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={styles.empty}>Loading Emma 10-min shows…</Text>
            <View style={styles.skeleton} />
          </View>
        ) : error && !hero ? (
          <View style={styles.stateWrap}>
            <Text style={styles.empty}>{error}</Text>
            <Pressable style={styles.retryBtn} onPress={() => void load()}>
              <Text style={styles.retryText}>Retry — load Emma videos</Text>
            </Pressable>
          </View>
        ) : hero ? (
          <>
            {/* Big promo hero — original ShopOn art, Emma pre-recorded */}
            <Pressable style={styles.heroWrap} onPress={() => openShow(hero.video)}>
              <LinearGradient colors={['#fbbf24', '#f97316', '#dc2626']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
                <View style={styles.heroBadge}>
                  <Text style={styles.heroBadgeText}>▶ PRE-RECORDED · 10:00</Text>
                </View>
                <Text style={styles.heroArt}>🃏 🎴 ✨</Text>
                <Text style={styles.heroPromo}>₹1 START!{'\n'}GRAIL BREAKS</Text>
                <View style={styles.heroBottom}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.heroTitle} numberOfLines={2}>
                      ₹1 Start Vintage &amp; Graded Slabs Night!
                    </Text>
                    <Text style={styles.heroSub}>Emma explains · tap to watch &amp; bid</Text>
                  </View>
                  <View style={styles.watchBtn}>
                    <Ionicons name="play" size={14} color="#fff" />
                    <Text style={styles.watchText}>Watch</Text>
                  </View>
                </View>
              </LinearGradient>
            </Pressable>

            {/* Section header like screenshot */}
            <View style={styles.sectionRow}>
              <Text style={styles.sectionTitle}>Live Shows &amp; Trending Drops</Text>
              <Text style={styles.sectionCount}>{items.length} shows</Text>
            </View>
            <Text style={styles.sectionNote}>🎬 Emma pre-recorded 10-min videos · swipe up/down inside</Text>

            {/* 2-column grid: show cards first, then product cards */}
            <View style={styles.grid}>
              {gridItems.map((item, index) => {
                const p = item.product;
                const seller = p?.seller?.shopName ?? 'shopon.seller';
                const category = p?.category ?? 'Emma Show';
                const title = p?.title ?? item.video.title;
                if (index < 4) {
                  const promo = promoFor(category);
                  return (
                    <Pressable key={item.video.id} style={{ width: cardWidth }} onPress={() => openShow(item.video)}>
                      <LinearGradient colors={promo.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.showThumb}>
                        <View style={styles.cardBadge}>
                          <Text style={styles.cardBadgeText}>
                            {index === 3 ? 'Upcoming' : '▶ PRE-RECORDED · 10:00'}
                          </Text>
                        </View>
                        <Text style={styles.showEmoji}>{p?.emoji ?? '🎬'}</Text>
                        <Text style={styles.showPromo}>{promo.lines.join('\n')}</Text>
                      </LinearGradient>
                      <Text style={styles.cardTitle} numberOfLines={2}>{title}</Text>
                      <Text style={styles.cardCategory}>{category}</Text>
                      <SellerLine name={seller} />
                    </Pressable>
                  );
                }
                return (
                  <Pressable key={item.video.id} style={{ width: cardWidth }} onPress={() => openShow(item.video)}>
                    <LinearGradient
                      colors={['#1f2937', p?.imageColor ?? '#3b1030']}
                      start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                      style={styles.productThumb}
                    >
                      <View style={styles.pricePill}>
                        <Text style={styles.pricePillText}>{p ? formatINR(p.pricePaise) : '₹1'}</Text>
                      </View>
                      <View style={styles.playDot}>
                        <Ionicons name="play" size={16} color="#fff" />
                      </View>
                      <Text style={styles.productEmoji}>{p?.emoji ?? '🎬'}</Text>
                    </LinearGradient>
                    <Text style={styles.cardTitle} numberOfLines={2}>{title}</Text>
                    <Text style={styles.cardCategory}>
                      {category}{p ? ` · ${formatINR(p.pricePaise)}` : ''}
                    </Text>
                    <SellerLine name={seller} />
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, paddingTop: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  searchRow: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: colors.surfaceMuted, borderRadius: radius.pill, paddingHorizontal: 16,
  },
  search: { flex: 1, color: colors.text, paddingVertical: 12 },
  iconBtn: {
    width: 42, height: 42, borderRadius: radius.md, borderWidth: 1,
    borderColor: colors.border, alignItems: 'center', justifyContent: 'center',
  },
  badge: {
    position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18,
    borderRadius: radius.pill, backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  tiles: { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  tile: { width: 88, borderRadius: radius.lg, padding: 8, alignItems: 'center', gap: 6 },
  tileActive: { borderWidth: 2, borderColor: '#fbbf24' },
  tileLabel: { color: colors.text, fontWeight: '700', fontSize: 12, textAlign: 'center' },
  tileLabelActive: { color: '#fff' },
  tileIcon: { width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  tileEmoji: { fontSize: 24 },
  sellerStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, marginBottom: 10 },
  stripAvatar: { width: 26, height: 26, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  stripAvatarText: { color: '#fff', fontWeight: '900', fontSize: 13 },
  stripName: { color: colors.text, fontWeight: '700', fontSize: 15 },
  stripTag: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  heroWrap: { paddingHorizontal: 16 },
  hero: { borderRadius: radius.xl, minHeight: 250, padding: 16, overflow: 'hidden', justifyContent: 'flex-end' },
  heroBadge: { position: 'absolute', top: 14, left: 14, backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  heroBadgeText: { color: '#fff', fontWeight: '900', fontSize: 11 },
  heroArt: { fontSize: 44, textAlign: 'center', marginTop: 26 },
  heroPromo: {
    color: '#fff', fontSize: 40, lineHeight: 42, fontWeight: '900', textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 8, marginVertical: 8,
  },
  heroBottom: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  heroTitle: { color: '#fff', fontSize: 17, fontWeight: '900', textShadowColor: 'rgba(0,0,0,0.4)', textShadowRadius: 4 },
  heroSub: { color: 'rgba(255,255,255,0.92)', fontSize: 13, marginTop: 2 },
  watchBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primary,
    borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9,
  },
  watchText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, marginTop: 18 },
  sectionTitle: { fontSize: 18, fontWeight: '900', color: colors.text },
  sectionCount: { color: colors.primary, fontWeight: '800', fontSize: 13 },
  sectionNote: { paddingHorizontal: 16, color: colors.textMuted, fontSize: 12, marginTop: 2, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16 },
  showThumb: { height: 190, borderRadius: radius.lg, padding: 10, overflow: 'hidden', justifyContent: 'flex-end' },
  cardBadge: { position: 'absolute', top: 8, left: 8, backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  cardBadgeText: { color: '#fff', fontWeight: '900', fontSize: 9 },
  showEmoji: { fontSize: 52, textAlign: 'center', marginBottom: 6 },
  showPromo: { color: '#fff', fontSize: 19, lineHeight: 21, fontWeight: '900', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.4)', textShadowRadius: 5 },
  productThumb: { height: 150, borderRadius: radius.lg, padding: 10, overflow: 'hidden', justifyContent: 'center' },
  pricePill: { position: 'absolute', top: 8, left: 8, backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
  pricePillText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  playDot: {
    position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center',
  },
  productEmoji: { fontSize: 56, textAlign: 'center' },
  cardTitle: { color: colors.text, fontWeight: '700', fontSize: 14, marginTop: 8, minHeight: 36 },
  cardCategory: { color: colors.primary, fontWeight: '700', fontSize: 12, marginTop: 2 },
  sellerLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
  sellerDot: { width: 20, height: 20, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  sellerDotText: { color: '#fff', fontWeight: '900', fontSize: 11 },
  sellerName: { color: colors.textMuted, fontSize: 12, fontWeight: '600', flex: 1 },
  stateWrap: { paddingHorizontal: 16, alignItems: 'center', gap: 12, marginTop: 12 },
  skeleton: { width: '100%', height: 220, borderRadius: radius.xl, backgroundColor: colors.surfaceMuted },
  empty: { color: colors.textMuted, textAlign: 'center' },
  retryBtn: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 24, paddingVertical: 10 },
  retryText: { color: '#fff', fontWeight: '800' },
});
