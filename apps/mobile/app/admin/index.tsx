import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api, USE_MOCKS } from '../../src/lib/api';
import { useAuth } from '../../src/lib/auth';
import { useSettings } from '../../src/lib/settings';
import { colors, radius } from '../../src/theme';
import {
  formatINR,
  type AdminOverview,
  type AdminUser,
  type LiveShowSummary,
  type Product,
} from '../../src/types';

// Admin dashboard: KPI grid, revenue/orders bar chart (plain Views),
// 7/30/90-day range, recent orders/users/products, suspend/unsuspend,
// product remove, end live shows / cancel live auctions. Guarded to
// ADMIN accounts (mock demo admin works offline).
export default function AdminDashboard() {
  const router = useRouter();
  const authUser = useAuth((s) => s.user);
  const settingsType = useSettings((s) => s.currentAccountType);
  const isAdmin = USE_MOCKS
    ? settingsType === 'ADMIN'
    : authUser?.accountType === 'ADMIN';
  const [days, setDays] = useState(30);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [liveShows, setLiveShows] = useState<LiveShowSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [ov, us, ps, shows] = await Promise.all([
        api.adminOverview(days),
        api.adminUsers().catch(() => [] as AdminUser[]),
        api.adminProducts().catch(() => [] as Product[]),
        api.getLiveShows().catch(() => [] as LiveShowSummary[]),
      ]);
      setOverview(ov);
      setUsers(us);
      setProducts(ps);
      setLiveShows(shows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load admin data.');
    } finally {
      setLoading(false);
    }
  }, [days, isAdmin]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (!isAdmin) {
    return (
      <View style={[styles.container, styles.stateWrap]}>
        <Ionicons name="shield-outline" size={52} color={colors.primary} />
        <Text style={styles.emptyTitle}>Admin only</Text>
        <Text style={styles.muted}>
          This dashboard needs an Admin account. Switch to the demo admin
          (admin@example.com) on the sign-in screen.
        </Text>
        <Pressable style={styles.cta} onPress={() => router.push('/sign-in')}>
          <Text style={styles.ctaText}>Go to sign in</Text>
        </Pressable>
      </View>
    );
  }

  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      setNotice(done);
      await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Action failed.');
    }
  };

  const k = overview?.kpis;
  const kpiCards: { label: string; value: string; icon: keyof typeof Ionicons.glyphMap }[] = k
    ? [
        { label: 'Revenue', value: formatINR(k.revenuePaise), icon: 'cash-outline' },
        { label: 'Orders', value: String(k.orders), icon: 'receipt-outline' },
        { label: 'Users', value: String(k.users), icon: 'people-outline' },
        { label: 'Sellers', value: String(k.sellers), icon: 'storefront-outline' },
        { label: 'Buyers', value: String(k.buyers), icon: 'bag-handle-outline' },
        { label: 'Products', value: `${k.activeProducts}/${k.products} live`, icon: 'cube-outline' },
        { label: 'Live shows', value: String(k.liveShows), icon: 'radio-outline' },
        { label: 'Auctions', value: String(k.auctions), icon: 'hammer-outline' },
        { label: 'Bids', value: String(k.bids), icon: 'trending-up-outline' },
        { label: 'Pending payments', value: String(k.pendingPayments), icon: 'time-outline' },
      ]
    : [];

  const series = overview?.series ?? [];
  const maxRevenue = Math.max(1, ...series.map((d) => d.revenuePaise));
  // Thin the bars for 90d so they stay readable.
  const chartSeries = series.length > 45
    ? series.filter((_, i) => i % 3 === 0)
    : series;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      refreshControl={
        <RefreshControl refreshing={false} onRefresh={() => void load()} tintColor={colors.primary} />
      }
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Admin Dashboard</Text>
          <Text style={styles.subtitle}>ShopOn marketplace health</Text>
        </View>
        <View style={styles.rangeRow}>
          {[7, 30, 90].map((d) => (
            <Pressable
              key={d}
              style={[styles.rangeBtn, days === d && styles.rangeBtnActive]}
              onPress={() => setDays(d)}
            >
              <Text style={[styles.rangeText, days === d && styles.rangeTextActive]}>
                {d}d
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {notice ? (
        <Pressable style={styles.notice} onPress={() => setNotice(null)}>
          <Text style={styles.noticeText}>{notice}</Text>
        </Pressable>
      ) : null}
      {loading && !overview ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
      ) : error && !overview ? (
        <View style={styles.stateWrap}>
          <Text style={styles.muted}>{error}</Text>
          <Pressable style={styles.cta} onPress={() => void load()}>
            <Text style={styles.ctaText}>Retry</Text>
          </Pressable>
        </View>
      ) : overview ? (
        <>
          <View style={styles.kpiGrid}>
            {kpiCards.map((card) => (
              <View key={card.label} style={styles.kpiCard}>
                <Ionicons name={card.icon} size={20} color={colors.primary} />
                <Text style={styles.kpiValue}>{card.value}</Text>
                <Text style={styles.kpiLabel}>{card.label}</Text>
              </View>
            ))}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Revenue · last {days} days</Text>
            <View style={styles.chart}>
              {chartSeries.map((d) => (
                <View key={d.date} style={styles.barWrap}>
                  <View
                    style={[
                      styles.bar,
                      { height: Math.max(4, (d.revenuePaise / maxRevenue) * 110) },
                    ]}
                  />
                </View>
              ))}
            </View>
            <View style={styles.chartLabels}>
              <Text style={styles.meta}>{series[0]?.date}</Text>
              <Text style={styles.meta}>
                {series.reduce((a, d) => a + d.orders, 0)} orders
              </Text>
              <Text style={styles.meta}>{series[series.length - 1]?.date}</Text>
            </View>
          </View>

          {liveShows.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Live shows</Text>
              {liveShows.map((show) => (
                <View key={show.id} style={styles.listRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle} numberOfLines={1}>
                      🔴 {show.title}
                    </Text>
                    <Text style={styles.meta}>
                      @{show.seller.shopName} · {show.viewerCount} watching
                      {show.activeAuction
                        ? ` · bid ${formatINR(show.activeAuction.currentPricePaise)}`
                        : ''}
                    </Text>
                  </View>
                  {show.activeAuction ? (
                    <Pressable
                      style={styles.smallBtn}
                      onPress={() =>
                        void act(
                          () => api.adminCancelAuction(show.activeAuction!.id),
                          'Auction cancelled.',
                        )
                      }
                    >
                      <Text style={styles.smallBtnText}>Cancel auction</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    style={styles.smallBtn}
                    onPress={() =>
                      void act(() => api.adminEndShow(show.id), 'Show ended.')
                    }
                  >
                    <Text style={styles.smallBtnText}>End show</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Top sellers</Text>
            {overview.topSellers.map((s, i) => (
              <View key={s.id} style={styles.listRow}>
                <Text style={styles.rank}>{i + 1}</Text>
                <Text style={[styles.listTitle, { flex: 1 }]}>@{s.shopName}</Text>
                <Text style={styles.meta}>
                  {s.orders != null ? `${s.orders} orders · ` : ''}
                  {formatINR(s.revenuePaise)}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Recent orders</Text>
            {overview.recentOrders.length === 0 ? (
              <Text style={styles.meta}>No orders yet.</Text>
            ) : (
              overview.recentOrders.map((o) => (
                <View key={o.id} style={styles.listRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle} numberOfLines={1}>
                      {o.items.map((i) => i.product?.title ?? 'Item').join(', ')}
                    </Text>
                    <Text style={styles.meta}>
                      {o.status.replace(/_/g, ' ')} ·{' '}
                      {new Date(o.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric', month: 'short',
                      })}
                    </Text>
                  </View>
                  <Text style={styles.listValue}>{formatINR(o.totalPaise)}</Text>
                </View>
              ))
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Users</Text>
            {(users.length ? users : overview.recentUsers).map((u) => (
              <View key={u.id} style={styles.listRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.listTitle}>
                    {u.name ?? u.email ?? u.id}
                    {u.suspended ? ' · SUSPENDED' : ''}
                  </Text>
                  <Text style={styles.meta}>
                    {u.accountType}
                    {u.shopName ? ` · @${u.shopName}` : ''}
                    {u.email ? ` · ${u.email}` : ''}
                  </Text>
                </View>
                {u.accountType !== 'ADMIN' ? (
                  <Pressable
                    style={styles.smallBtn}
                    onPress={() =>
                      void act(
                        () => api.adminSetUserSuspended(u.id, !u.suspended),
                        u.suspended ? 'User unsuspended.' : 'User suspended.',
                      )
                    }
                  >
                    <Text style={styles.smallBtnText}>
                      {u.suspended ? 'Unsuspend' : 'Suspend'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Products</Text>
            {(products.length ? products : overview.recentProducts)
              .slice(0, 12)
              .map((p) => (
                <View key={p.id} style={styles.listRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle} numberOfLines={1}>
                      {p.emoji ?? '🛍️'} {p.title}
                    </Text>
                    <Text style={styles.meta}>
                      {formatINR(p.pricePaise)} · stock {p.stock} ·{' '}
                      {p.seller?.shopName ?? p.category}
                    </Text>
                  </View>
                  <Pressable
                    style={styles.smallBtn}
                    onPress={() =>
                      void act(
                        () => api.adminDeleteProduct(p.id),
                        `Removed ${p.title}.`,
                      )
                    }
                  >
                    <Text style={styles.smallBtnText}>Remove</Text>
                  </Pressable>
                </View>
              ))}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  stateWrap: { alignItems: 'center', gap: 12, padding: 32 },
  emptyTitle: { color: colors.text, fontSize: 20, fontWeight: '800' },
  muted: { color: colors.textMuted, textAlign: 'center' },
  cta: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 22, paddingVertical: 12,
  },
  ctaText: { color: '#fff', fontWeight: '800' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  title: { color: colors.text, fontSize: 24, fontWeight: '800' },
  subtitle: { color: colors.textMuted, marginTop: 2 },
  rangeRow: { flexDirection: 'row', gap: 6 },
  rangeBtn: {
    borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 7,
    backgroundColor: colors.surfaceMuted,
  },
  rangeBtnActive: { backgroundColor: colors.primary },
  rangeText: { color: colors.textMuted, fontWeight: '800' },
  rangeTextActive: { color: '#fff' },
  notice: {
    backgroundColor: colors.primarySoft, borderRadius: radius.md,
    padding: 12, marginBottom: 12,
  },
  noticeText: { color: colors.primaryDark, fontWeight: '600', fontSize: 13 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  kpiCard: {
    width: '31%', flexGrow: 1, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.lg, padding: 12, gap: 4,
  },
  kpiValue: { color: colors.text, fontSize: 17, fontWeight: '800' },
  kpiLabel: { color: colors.textMuted, fontSize: 12 },
  card: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg,
    padding: 16, marginBottom: 16,
  },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginBottom: 12 },
  chart: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 120,
  },
  barWrap: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  bar: {
    width: '100%', maxWidth: 14, borderTopLeftRadius: 3, borderTopRightRadius: 3,
    backgroundColor: colors.primary,
  },
  chartLabels: {
    flexDirection: 'row', justifyContent: 'space-between', marginTop: 8,
  },
  listRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  listTitle: { color: colors.text, fontWeight: '700' },
  listValue: { color: colors.text, fontWeight: '800' },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  rank: { color: colors.primary, fontWeight: '800', width: 18 },
  smallBtn: {
    borderWidth: 1, borderColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 11, paddingVertical: 6,
  },
  smallBtnText: { color: colors.primary, fontWeight: '800', fontSize: 12 },
});
