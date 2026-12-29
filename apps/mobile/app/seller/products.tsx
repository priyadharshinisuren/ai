import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ProductThumb } from '../../src/components/ProductRow';
import { api } from '../../src/lib/api';
import { getAvatar } from '../../src/lib/avatars';
import { colors, radius } from '../../src/theme';
import { formatINR, type PrerecordedAvatarVideo, type Product } from '../../src/types';

// Seller product management: own listings with stock/status, edit,
// archive/unarchive, delete, and Add product. Real mode: GET
// /seller/products + PATCH/DELETE /products/:id; mock mode mutates the
// in-memory catalog.
export default function SellerProducts() {
  const router = useRouter();
  const [items, setItems] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [emmaVideos, setEmmaVideos] = useState<PrerecordedAvatarVideo[]>([]);
  const [creatingEmma, setCreatingEmma] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mine, videos] = await Promise.all([
        api.getSellerProducts(),
        api.listPrerecordedVideos().catch(() => [] as PrerecordedAvatarVideo[]),
      ]);
      setItems(mine);
      setEmmaVideos(videos.filter((v) => v.avatarId === 'emma'));
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Could not load your products. Sign in as a seller.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const confirm = (title: string, message: string, onYes: () => void) => {
    if (Platform.OS === 'web') {
      // Alert.alert buttons are a no-op on web; use confirm there.
      if (typeof window !== 'undefined' && window.confirm(`${title}\n${message}`)) onYes();
      return;
    }
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes', style: 'destructive', onPress: onYes },
    ]);
  };

  const emmaFor = (p: Product) =>
    emmaVideos.find((v) => v.productIds.includes(p.id));

  const createEmma = async (p: Product) => {
    setCreatingEmma(p.id);
    try {
      const video = await api.createEmmaVideoForProduct(p);
      setNotice(`Emma 10-min video created for ${p.title} — published to Home/10-min shows.`);
      await load();
      router.push({ pathname: '/prerecorded/[id]', params: { id: video.id } });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Emma video creation failed.');
    } finally {
      setCreatingEmma(null);
    }
  };

  const toggleArchive = async (p: Product) => {
    const next = p.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED';
    try {
      await api.updateProduct(p.id, { status: next });
      setNotice(next === 'ARCHIVED' ? `Archived ${p.title}` : `Live again: ${p.title}`);
      await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Update failed.');
    }
  };

  const remove = (p: Product) =>
    confirm('Delete product?', `"${p.title}" will be removed from ShopOn.`, async () => {
      try {
        await api.deleteProduct(p.id);
        setNotice(`Deleted ${p.title}`);
        await load();
      } catch (e) {
        setNotice(e instanceof Error ? e.message : 'Delete failed.');
      }
    });

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>My products</Text>
          <Text style={styles.subtitle}>
            {items.filter((p) => p.status !== 'ARCHIVED').length} live ·{' '}
            {items.length} total
          </Text>
        </View>
        <Pressable
          style={styles.addBtn}
          onPress={() => router.push('/seller/product-edit')}
        >
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={styles.addBtnText}>Add product</Text>
        </Pressable>
      </View>
      {notice ? (
        <Pressable style={styles.notice} onPress={() => setNotice(null)}>
          <Text style={styles.noticeText}>{notice}</Text>
        </Pressable>
      ) : null}
      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
      ) : error ? (
        <View style={styles.stateWrap}>
          <Text style={styles.muted}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={() => void load()}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          refreshControl={
            <RefreshControl refreshing={false} onRefresh={() => void load()} tintColor={colors.primary} />
          }
          ListEmptyComponent={
            <View style={styles.stateWrap}>
              <Text style={styles.emptyTitle}>No products yet</Text>
              <Text style={styles.muted}>
                Add your first product with image + video + description — Emma auto-creates her 10-minute video.
              </Text>
            </View>
          }
          renderItem={({ item: p }) => (
            <View style={styles.card}>
              <ProductThumb product={p} size={64} fontSize={30} />
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle} numberOfLines={2}>{p.title}</Text>
                <Text style={styles.meta}>
                  {formatINR(p.pricePaise)}
                  {p.compareAtPaise ? ` · MRP ${formatINR(p.compareAtPaise)}` : ''}
                  {' · '}stock {p.stock}
                </Text>
                <Text style={styles.meta}>
                  {[p.brand, p.type, p.category].filter(Boolean).join(' · ')}
                  {p.auctionStartPricePaise != null
                    ? ` · auction from ${formatINR(p.auctionStartPricePaise)}`
                    : ''}
                </Text>
                <View style={styles.pillRow}>
                  <View style={styles.statusPill}>
                    <Text style={styles.statusText}>
                      {(p.status ?? 'ACTIVE').replace(/_/g, ' ')}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor: `${getAvatar(p.avatarId).colors.secondary}40`,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        { color: getAvatar(p.avatarId).colors.primary },
                      ]}
                    >
                      {getAvatar(p.avatarId).accessory}{' '}
                      {getAvatar(p.avatarId).name}
                    </Text>
                  </View>
                  <View style={[styles.statusPill, { backgroundColor: emmaFor(p) ? '#dcfce7' : '#fef3c7' }]}>
                    <Text style={[styles.statusText, { color: emmaFor(p) ? '#15803d' : '#b45309' }]}>
                      {emmaFor(p) ? 'Emma 10-min video ready' : 'Emma video not created'}
                    </Text>
                  </View>
                  {p.videoUrl ? (
                    <View style={styles.statusPill}>
                      <Text style={styles.statusText}>Product video uploaded</Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.actions}>
                  <Pressable
                    style={styles.actionBtn}
                    onPress={() =>
                      router.push({
                        pathname: '/seller/product-edit',
                        params: { id: p.id },
                      })
                    }
                  >
                    <Text style={styles.actionText}>Edit</Text>
                  </Pressable>
                  <Pressable
                    style={styles.actionBtn}
                    onPress={() =>
                      router.push({
                        pathname: '/avatar/[productId]',
                        params: { productId: p.id },
                      })
                    }
                  >
                    <Text style={styles.actionText}>
                      Ask {getAvatar(p.avatarId).name}
                    </Text>
                  </Pressable>
                  {emmaFor(p) ? (
                    <Pressable
                      style={styles.actionBtn}
                      onPress={() =>
                        router.push({
                          pathname: '/prerecorded/[id]',
                          params: { id: emmaFor(p)!.id },
                        })
                      }
                    >
                      <Text style={styles.actionText}>Watch Emma 10-min</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      style={styles.actionBtn}
                      disabled={creatingEmma === p.id}
                      onPress={() => void createEmma(p)}
                    >
                      <Text style={styles.actionText}>
                        {creatingEmma === p.id ? 'Creating Emma…' : 'Create Emma 10-min video'}
                      </Text>
                    </Pressable>
                  )}
                  <Pressable style={styles.actionBtn} onPress={() => void toggleArchive(p)}>
                    <Text style={styles.actionText}>
                      {p.status === 'ARCHIVED' ? 'Unarchive' : 'Archive'}
                    </Text>
                  </Pressable>
                  <Pressable style={styles.actionBtn} onPress={() => remove(p)}>
                    <Text style={[styles.actionText, styles.deleteText]}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  headerRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingTop: 16,
  },
  title: { color: colors.text, fontSize: 24, fontWeight: '800' },
  subtitle: { color: colors.textMuted, marginTop: 2 },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 16, paddingVertical: 10,
  },
  addBtnText: { color: '#fff', fontWeight: '800' },
  notice: {
    margin: 16, marginBottom: 0, backgroundColor: colors.primarySoft,
    borderRadius: radius.md, padding: 12,
  },
  noticeText: { color: colors.primaryDark, fontWeight: '600', fontSize: 13 },
  stateWrap: { alignItems: 'center', gap: 10, padding: 32 },
  muted: { color: colors.textMuted, textAlign: 'center' },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  retryBtn: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 24, paddingVertical: 10,
  },
  retryText: { color: '#fff', fontWeight: '800' },
  card: {
    flexDirection: 'row', gap: 12, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg,
    padding: 12, marginBottom: 10,
  },
  cardTitle: { color: colors.text, fontWeight: '800' },
  meta: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  statusPill: {
    alignSelf: 'flex-start', backgroundColor: colors.primarySoft,
    borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3,
  },
  statusText: { color: colors.primaryDark, fontSize: 11, fontWeight: '800' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  actionBtn: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill,
    paddingHorizontal: 12, paddingVertical: 6,
  },
  actionText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  deleteText: { color: colors.primary },
});
