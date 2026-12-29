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
import { ProductThumb } from '../../src/components/ProductRow';
import { api, USE_MOCKS } from '../../src/lib/api';
import { useAuth } from '../../src/lib/auth';
import { colors, radius } from '../../src/theme';
import type { ChatThread } from '../../src/types';

// Messages inbox: buyer<->seller DM threads with unread badges.
// GET /chat/threads (mock store in demo mode).
export default function ChatIndex() {
  const router = useRouter();
  const authUser = useAuth((s) => s.user);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setThreads(await api.getChatThreads());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load messages.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (!USE_MOCKS && !authUser) {
    return (
      <View style={[styles.container, styles.stateWrap]}>
        <Text style={styles.emptyTitle}>Sign in to see messages</Text>
        <Pressable style={styles.cta} onPress={() => router.push('/sign-in')}>
          <Text style={styles.ctaText}>Sign in</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Messages</Text>
      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={threads}
          keyExtractor={(t) => t.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          refreshControl={
            <RefreshControl refreshing={false} onRefresh={() => void load()} tintColor={colors.primary} />
          }
          ListEmptyComponent={
            <View style={styles.stateWrap}>
              <Text style={styles.emptyTitle}>
                {error ?? 'No conversations yet'}
              </Text>
              <Text style={styles.muted}>
                Tap "Chat with seller" on any product to start one.
              </Text>
            </View>
          }
          renderItem={({ item: t }) => {
            const name =
              t.otherUser.shopName ?? t.otherUser.name ?? 'ShopOn user';
            return (
              <Pressable
                style={styles.row}
                onPress={() =>
                  router.push({ pathname: '/chat/[id]', params: { id: t.id } })
                }
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {name[0]?.toUpperCase() ?? 'S'}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.nameRow}>
                    <Text style={styles.name} numberOfLines={1}>{name}</Text>
                    <Text style={styles.time}>
                      {new Date(t.updatedAt).toLocaleDateString('en-IN', {
                        day: 'numeric', month: 'short',
                      })}
                    </Text>
                  </View>
                  {t.product ? (
                    <Text style={styles.product} numberOfLines={1}>
                      About: {t.product.title}
                    </Text>
                  ) : null}
                  <Text
                    style={[styles.preview, t.unread > 0 && styles.previewUnread]}
                    numberOfLines={1}
                  >
                    {t.lastMessage?.body ?? 'Say hello 👋'}
                  </Text>
                </View>
                {t.product ? <ProductThumb product={t.product} size={44} fontSize={22} /> : null}
                {t.unread > 0 ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{t.unread}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  title: {
    color: colors.text, fontSize: 24, fontWeight: '800',
    paddingHorizontal: 16, paddingTop: 16,
  },
  stateWrap: { alignItems: 'center', gap: 10, padding: 32 },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  muted: { color: colors.textMuted, textAlign: 'center' },
  cta: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 22, paddingVertical: 12,
  },
  ctaText: { color: '#fff', fontWeight: '800' },
  row: {
    flexDirection: 'row', gap: 12, alignItems: 'center',
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg,
    padding: 12, marginBottom: 10,
  },
  avatar: {
    width: 48, height: 48, borderRadius: radius.pill,
    backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 18 },
  nameRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  name: { color: colors.text, fontWeight: '800', flex: 1 },
  time: { color: colors.textFaint, fontSize: 12 },
  product: { color: colors.primary, fontSize: 12, fontWeight: '700', marginTop: 1 },
  preview: { color: colors.textMuted, marginTop: 2 },
  previewUnread: { color: colors.text, fontWeight: '700' },
  badge: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    minWidth: 22, height: 22, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 6,
  },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 12 },
});
