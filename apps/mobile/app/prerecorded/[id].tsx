import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import PrerecordedAvatarPlayer from '../../src/components/PrerecordedAvatarPlayer';
import { api } from '../../src/lib/api';
import { useCart } from '../../src/store/cart';
import { colors } from '../../src/theme';
import type { PrerecordedAvatarVideo, Product } from '../../src/types';

// Pre-recorded 10-minute avatar explaining video screen.
// Buy Now adds the chapter's product to cart and opens the cart.
export default function PrerecordedVideoScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const add = useCart((s) => s.add);
  const [video, setVideo] = useState<PrerecordedAvatarVideo | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const found = await api.getPrerecordedVideo(id ?? 'demo-prerecorded-10min');
        const all = await api.getProducts({ limit: 50 }).catch(() => null);
        const list: Product[] = Array.isArray(all)
          ? all
          : ((all as { items?: Product[] } | null)?.items ?? []);
        if (cancelled) return;
        setVideo(found);
        setProducts(
          list.filter((p) => found.productIds.includes(p.id)).length
            ? list
            : list,
        );
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Could not load video.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
        <Pressable style={styles.btn} onPress={() => router.back()}>
          <Text style={styles.btnText}>Go back</Text>
        </Pressable>
      </View>
    );
  }
  if (!video) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={styles.loading}>Loading avatar video…</Text>
      </View>
    );
  }
  return (
    <PrerecordedAvatarPlayer
      video={video}
      products={products}
      onClose={() => router.back()}
      onOpenCart={() => router.push('/cart')}
      onBuyNow={(product) => {
        add(product);
        router.push('/cart');
      }}
    />
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    backgroundColor: colors.stage,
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
});
