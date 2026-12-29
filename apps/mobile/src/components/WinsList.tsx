import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api, USE_MOCKS } from '../lib/api';
import { useAuth } from '../lib/auth';
import { colors, radius } from '../theme';
import { formatINR, type Order } from '../types';
import { PayNowButton } from './PayNowButton';

// Wins: auction-win / pending-payment orders with Pay now. Used by the
// Wins pill on Shop and the Wins bottom tab (screenshot nav).

export function WinsList() {
  const router = useRouter();
  const authUser = useAuth((s) => s.user);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const all = await api.getOrders();
      // Wins = auction wins first, plus anything awaiting payment.
      setOrders(
        all.filter((o) => o.auctionId || o.status === 'PENDING_PAYMENT'),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your wins.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (!USE_MOCKS && !authUser) {
    return (
      <View style={styles.stateWrap}>
        <Text style={styles.emptyTitle}>Sign in to see your wins</Text>
        <Pressable style={styles.cta} onPress={() => router.push('/sign-in')}>
          <Text style={styles.ctaText}>Sign in</Text>
        </Pressable>
      </View>
    );
  }
  if (loading) {
    return (
      <View style={styles.stateWrap}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }
  return (
    <FlatList
      data={orders}
      keyExtractor={(o) => o.id}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={
        <RefreshControl refreshing={false} onRefresh={() => void load()} tintColor={colors.primary} />
      }
      ListHeaderComponent={
        <Text style={styles.section}>🏆 Your wins — every win matters</Text>
      }
      ListEmptyComponent={
        <View style={styles.stateWrap}>
          <Text style={styles.emptyTitle}>
            {error ?? 'No wins yet — bid in a live auction!'}
          </Text>
          <Pressable style={styles.cta} onPress={() => router.push('/orders')}>
            <Text style={styles.ctaText}>View all orders</Text>
          </Pressable>
        </View>
      }
      renderItem={({ item: order }) => (
        <View style={styles.card}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>
              {order.auctionId ? '🔨 Auction win' : 'Pending payment'}
            </Text>
            {order.items.map((item, i) => (
              <Text key={item.id ?? i} style={styles.cardMeta}>
                {item.product?.title ?? 'Item'} × {item.quantity} ·{' '}
                {formatINR(item.pricePaise)}
              </Text>
            ))}
            <Text style={styles.cardMeta}>
              {order.status.replace(/_/g, ' ')} · Total {formatINR(order.totalPaise)}
            </Text>
            {order.status === 'PENDING_PAYMENT' ? (
              <View style={{ marginTop: 10, alignSelf: 'flex-start' }}>
                <PayNowButton order={order} onPaid={() => void load()} />
              </View>
            ) : null}
          </View>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  section: { color: colors.text, fontSize: 17, fontWeight: '800', marginBottom: 10 },
  card: {
    flexDirection: 'row', gap: 12, alignItems: 'center',
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.lg, padding: 12, marginBottom: 10,
  },
  cardTitle: { color: colors.text, fontWeight: '800', fontSize: 15 },
  cardMeta: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  stateWrap: { alignItems: 'center', gap: 12, padding: 32 },
  emptyTitle: { color: colors.text, fontWeight: '800', fontSize: 16, textAlign: 'center' },
  cta: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 22, paddingVertical: 12,
  },
  ctaText: { color: '#fff', fontWeight: '800' },
});
