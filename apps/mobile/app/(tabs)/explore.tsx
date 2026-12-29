import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { FeedList } from '../../src/components/FeedList';
import { LogoText } from '../../src/components/Logo';
import { ShopList } from '../../src/components/ShopList';
import { WinsList } from '../../src/components/WinsList';
import { api } from '../../src/lib/api';
import { colors, radius } from '../../src/theme';
import { formatINR, type LiveShowSummary } from '../../src/types';

// Explore = ShopOn hub with Live / Shop / Auctions / Wins pills
// (screenshot reference). Live = existing feed; Shop = product rows with
// Type/Brand/Price filters; Auctions = live + upcoming auctions; Wins =
// auction-win / pending-payment orders with Pay now. Home search routes
// here with ?segment=shop|feed&q=… (feed maps to the Live pill).
type Pill = 'live' | 'shop' | 'auctions' | 'wins';
const PILLS: { id: Pill; label: string }[] = [
  { id: 'live', label: '10-min shows' },
  { id: 'shop', label: 'Shop' },
  { id: 'auctions', label: 'Auctions' },
  { id: 'wins', label: 'Wins' },
];

export default function Explore() {
  const router = useRouter();
  const params = useLocalSearchParams<{ segment?: string; q?: string }>();
  const [pill, setPill] = useState<Pill>('shop');
  const [searchOpen, setSearchOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      api.getNotifications()
        .then((page) => { if (!cancelled) setUnread(page.unreadCount); })
        .catch(() => { if (!cancelled) setUnread(0); });
      return () => { cancelled = true; };
    }, []),
  );
  useEffect(() => {
    if (params.segment === 'shop') setPill('shop');
    else if (params.segment === 'feed' || params.segment === 'live') setPill('live');
    else if (params.segment === 'auctions') setPill('auctions');
    else if (params.segment === 'wins') setPill('wins');
  }, [params.segment, params.q]);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <LogoText size={25} />
        <View style={styles.headerIcons}>
          <Pressable
            style={styles.iconBtn}
            accessibilityLabel="Search products"
            onPress={() => { setPill('shop'); setSearchOpen((v) => !v); }}
          >
            <Ionicons name="search" size={23} color={colors.text} />
          </Pressable>
          <Pressable
            style={styles.iconBtn}
            accessibilityLabel="Notifications"
            onPress={() => router.push('/notifications')}
          >
            <Ionicons name="notifications" size={23} color={colors.text} />
            {unread > 0 ? <View style={styles.bellDot} /> : null}
          </Pressable>
        </View>
      </View>
      <View style={styles.pillRow}>
        {PILLS.map((p) => (
          <Pressable
            key={p.id}
            onPress={() => setPill(p.id)}
            style={[styles.pill, pill === p.id && styles.pillActive]}
          >
            <Text style={[styles.pillText, pill === p.id && styles.pillTextActive]}>
              {p.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {pill === 'live' ? (
        <FeedList />
      ) : pill === 'shop' ? (
        <ShopList key={params.q ?? ''} initialQuery={params.q ?? ''} searchVisible={searchOpen} />
      ) : pill === 'auctions' ? (
        <AuctionsList />
      ) : (
        <WinsList />
      )}
    </View>
  );
}

function AuctionsList() {
  const router = useRouter();
  const [live, setLive] = useState<LiveShowSummary[]>([]);
  const [upcoming, setUpcoming] = useState<LiveShowSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [liveShows, scheduled] = await Promise.all([
        api.getLiveShows(),
        api.getLiveShows({ status: 'SCHEDULED' }).catch(() => []),
      ]);
      setLive(liveShows);
      setUpcoming(scheduled);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load auctions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const renderShow = (show: LiveShowSummary, isLive: boolean) => (
    <Pressable
      key={show.id}
      style={styles.card}
      onPress={() => router.push({ pathname: '/swipe-live', params: { id: show.pinnedProduct ? `demo-emma-${show.pinnedProduct.id}` : 'demo-prerecorded-10min' } })}
    >
      <View
        style={[
          styles.thumb,
          { backgroundColor: show.thumbnail.colors[0] },
        ]}
      >
        <Text style={styles.thumbEmoji}>{show.thumbnail.emoji}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.cardTitle} numberOfLines={2}>{show.title}</Text>
        <Text style={styles.cardMeta}>
          @{show.seller.shopName} · {show.category}
        </Text>
        {isLive && show.activeAuction ? (
          <Text style={styles.auctionLine}>
            PRE-RECORDED 10:00 · current bid {formatINR(show.activeAuction.currentPricePaise)}
            {' '}· starts {formatINR(show.activeAuction.startPricePaise)}
          </Text>
        ) : (
          <Text style={styles.auctionLine}>
            🗓️ {show.scheduledAt
              ? new Date(show.scheduledAt).toLocaleString('en-IN', {
                  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
                })
              : 'Coming soon'}
            {show.pinnedProduct?.auctionStartPricePaise != null
              ? ` · auctions from ${formatINR(show.pinnedProduct.auctionStartPricePaise)}`
              : ''}
          </Text>
        )}
        {show.pinnedProduct ? (
          <Text style={styles.cardMeta} numberOfLines={1}>
            Pinned: {show.pinnedProduct.title}
          </Text>
        ) : null}
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );

  if (loading) {
    return (
      <View style={styles.stateWrap}>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={styles.empty}>Loading 10-min show auctions…</Text>
      </View>
    );
  }
  return (
    <FlatList
      data={[{ key: 'all' }]}
      keyExtractor={(i) => i.key}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={
        <RefreshControl refreshing={false} onRefresh={() => void load()} tintColor={colors.primary} />
      }
      renderItem={() => (
        <View>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <Text style={styles.section}>10-min show auctions</Text>
          {live.length === 0 ? (
            <Text style={styles.empty}>No 10-min show auctions right now.</Text>
          ) : (
            live.map((s) => renderShow(s, true))
          )}
          <Text style={[styles.section, { marginTop: 20 }]}>Upcoming auctions</Text>
          {upcoming.length === 0 ? (
            <Text style={styles.empty}>No upcoming auctions scheduled.</Text>
          ) : (
            upcoming.map((s) => renderShow(s, false))
          )}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff', paddingTop: 10 },
  headerRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingBottom: 10,
  },
  headerIcons: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  iconBtn: { padding: 6 },
  bellDot: {
    position: 'absolute', top: 5, right: 6, width: 9, height: 9,
    borderRadius: 5, backgroundColor: colors.primary,
    borderWidth: 1.5, borderColor: '#fff',
  },
  pillRow: {
    flexDirection: 'row', alignItems: 'center', gap: 20,
    paddingHorizontal: 16, paddingBottom: 10,
  },
  pill: { paddingHorizontal: 4, paddingVertical: 6, borderRadius: radius.pill },
  pillActive: { backgroundColor: colors.primary, paddingHorizontal: 16 },
  pillText: { color: colors.text, fontWeight: '700', fontSize: 15 },
  pillTextActive: { color: '#fff' },
  section: { color: colors.text, fontSize: 17, fontWeight: '800', marginBottom: 10 },
  card: {
    flexDirection: 'row', gap: 12, alignItems: 'center',
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.lg, padding: 12, marginBottom: 10,
  },
  thumb: {
    width: 64, height: 64, borderRadius: radius.md,
    alignItems: 'center', justifyContent: 'center',
  },
  thumbEmoji: { fontSize: 30 },
  cardTitle: { color: colors.text, fontWeight: '800', fontSize: 15 },
  cardMeta: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  auctionLine: { color: colors.primary, fontWeight: '700', fontSize: 13, marginTop: 4 },
  chevron: { color: colors.textFaint, fontSize: 22 },
  stateWrap: { alignItems: 'center', gap: 12, padding: 32 },
  empty: { color: colors.textMuted },
  emptyTitle: { color: colors.text, fontWeight: '800', fontSize: 16, textAlign: 'center' },
  errorText: { color: colors.primaryDark, marginBottom: 10 },
  cta: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 22, paddingVertical: 12,
  },
  ctaText: { color: '#fff', fontWeight: '800' },
});
