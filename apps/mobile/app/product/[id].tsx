import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AnimatedAvatar from '../../src/components/AnimatedAvatar';
import { ProductThumb, Stars } from '../../src/components/ProductRow';
import { getAvatar, isAvatarId } from '../../src/lib/avatars';
import { api, productImageUrl } from '../../src/lib/api';
import { offerLabel } from '../../src/lib/avatarQa';
import { useCart } from '../../src/store/cart';
import { colors, primaryGradient, radius } from '../../src/theme';
import { formatINR, type Offer, type Product } from '../../src/types';

// Product detail: image, rating, brand/type, price/compare, stock, live
// offers, quantity + Add to cart / Buy now, Ask <presenter> (AI
// avatar, named from product.avatarId) and Chat with seller.
export default function ProductDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const add = useCart((s) => s.add);
  const setAppliedOfferCode = useCart((s) => s.setAppliedOfferCode);
  const [product, setProduct] = useState<Product | undefined>();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [chatBusy, setChatBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    api
      .getProduct(id)
      .then(async (p) => {
        if (!p) {
          setError('Product not found.');
          return;
        }
        setProduct(p);
        const live = await api
          .getLiveOffers({ sellerId: p.sellerId })
          .catch(() => [] as Offer[]);
        setOffers(
          live.filter((o) => !o.productId || o.productId === p.id),
        );
      })
      .catch((e) =>
        setError(e instanceof Error ? e.message : 'Could not load product.'),
      );
  }, [id]);

  useEffect(load, [load]);

  if (!product) {
    return (
      <View style={[styles.container, styles.stateWrap]}>
        {error ? (
          <>
            <Text style={styles.muted}>{error}</Text>
            <Pressable style={styles.retryBtn} onPress={load}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </>
        ) : (
          <>
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={styles.muted}>Loading…</Text>
          </>
        )}
      </View>
    );
  }

  const seller = product.seller;
  const presenter = isAvatarId(product.avatarId)
    ? getAvatar(product.avatarId)
    : null;
  const imageUri = productImageUrl(product);
  const discountPct =
    product.compareAtPaise && product.compareAtPaise > product.pricePaise
      ? Math.round((1 - product.pricePaise / product.compareAtPaise) * 100)
      : null;

  const chatWithSeller = async () => {
    setChatBusy(true);
    setNotice(null);
    try {
      const thread = await api.createChatThread(product.sellerId, product.id);
      router.push({ pathname: '/chat/[id]', params: { id: thread.id } });
    } catch (e) {
      setNotice(
        e instanceof Error
          ? `${e.message} (sign in to chat with the seller)`
          : 'Could not open chat.',
      );
    } finally {
      setChatBusy(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 36 }}>
      {imageUri ? (
        <Image source={{ uri: imageUri }} style={styles.heroImage} resizeMode="cover" />
      ) : (
        <View style={[styles.hero, { backgroundColor: product.imageColor }]}>
          <Text style={styles.heroEmoji}>{product.emoji ?? '🛍️'}</Text>
        </View>
      )}
      {(product.imageUrls?.length ?? 0) > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.gallery}>
          {product.imageUrls!.map((url) => (
            <ProductThumb
              key={url}
              product={{ ...product, imageUrl: url, imageUrls: [url] }}
              size={64}
            />
          ))}
        </ScrollView>
      ) : null}

      <Text style={styles.title}>{product.title}</Text>
      <View style={styles.ratingRow}>
        <Stars rating={product.rating} size={16} />
        {product.ratingCount ? (
          <Text style={styles.mutedSmall}>
            {product.ratingCount.toLocaleString('en-IN')} ratings
          </Text>
        ) : null}
      </View>
      {product.brand || product.type ? (
        <Text style={styles.brandLine}>
          {[product.brand, product.type, product.category].filter(Boolean).join(' · ')}
        </Text>
      ) : null}

      <View style={styles.priceRow}>
        <Text style={styles.price}>{formatINR(product.pricePaise)}</Text>
        {product.compareAtPaise ? (
          <Text style={styles.compareAt}>{formatINR(product.compareAtPaise)}</Text>
        ) : null}
        {discountPct ? <Text style={styles.off}>{discountPct}% OFF</Text> : null}
      </View>
      {product.auctionStartPricePaise != null ? (
        <Text style={styles.auction}>
          🔨 Live auction starts at {formatINR(product.auctionStartPricePaise)}
          {product.auctionIncrementPaise
            ? ` · ${formatINR(product.auctionIncrementPaise)} bid steps`
            : ''}
        </Text>
      ) : null}
      <Text style={[styles.stock, product.stock <= 0 && styles.soldOut]}>
        {product.stock > 0 ? `${product.stock} in stock` : 'Sold out'}
      </Text>
      {seller ? (
        <Text style={styles.seller}>
          Sold by @{seller.shopName} · ★ {seller.rating.toFixed(1)} ·{' '}
          {seller.followers.toLocaleString('en-IN')} followers
        </Text>
      ) : null}
      <Text style={styles.description}>{product.description}</Text>

      {offers.length > 0 ? (
        <View style={styles.offersCard}>
          <Text style={styles.offersTitle}>🎁 Offers available</Text>
          {offers.map((o) => (
            <Pressable
              key={o.id}
              style={styles.offerRow}
              onPress={() => {
                setAppliedOfferCode(o.code);
                setNotice(`Code ${o.code} will be applied in your cart.`);
              }}
            >
              <Text style={styles.offerText}>{offerLabel(o)}</Text>
              <Text style={styles.offerApply}>APPLY</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {/* Ask <presenter> — AI avatar presenter */}
      <Pressable
        onPress={() =>
          router.push({ pathname: '/avatar/[productId]', params: { productId: product.id } })
        }
      >
        <LinearGradient
          colors={
            presenter
              ? [presenter.colors.primary, presenter.colors.secondary]
              : primaryGradient
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.presenterBtn}
        >
          <AnimatedAvatar
            persona={presenter ?? getAvatar(null)}
            size={54}
            animated={false}
            halo={false}
            expression="happy"
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.presenterTitle}>
              {presenter
                ? `Ask ${presenter.name} — AI Avatar`
                : 'Ask our AI Avatar'}
            </Text>
            <Text style={styles.presenterSub}>
              Watch {presenter?.name ?? 'our AI avatar'} present this
              product live, with voice & expressions — ask anything
            </Text>
          </View>
          <Ionicons name="play-circle" size={28} color="#fff" />
        </LinearGradient>
      </Pressable>

      <View style={styles.qtyRow}>
        <Text style={styles.qtyLabel}>Quantity</Text>
        <Pressable
          style={styles.qtyBtn}
          onPress={() => setQuantity((q) => Math.max(1, q - 1))}
        >
          <Text style={styles.qtyBtnText}>−</Text>
        </Pressable>
        <Text style={styles.qty}>{quantity}</Text>
        <Pressable
          style={styles.qtyBtn}
          onPress={() =>
            setQuantity((q) => Math.min(Math.max(product.stock, 1), q + 1))
          }
        >
          <Text style={styles.qtyBtnText}>+</Text>
        </Pressable>
      </View>

      <Pressable
        style={[styles.addBtn, product.stock <= 0 && styles.btnDisabled]}
        disabled={product.stock <= 0}
        onPress={() => {
          add(product, quantity);
          setNotice(`Added ${quantity} to cart ✓`);
        }}
      >
        <Text style={styles.addBtnText}>Add to cart</Text>
      </Pressable>
      <Pressable
        style={[styles.buyBtn, product.stock <= 0 && styles.btnDisabled]}
        disabled={product.stock <= 0}
        onPress={() => {
          add(product, quantity);
          router.push('/cart');
        }}
      >
        <Text style={styles.buyBtnText}>Buy now</Text>
      </Pressable>
      <Pressable
        style={styles.chatBtn}
        onPress={chatWithSeller}
        disabled={chatBusy}
      >
        <Ionicons name="chatbubble-outline" size={18} color={colors.primary} />
        <Text style={styles.chatBtnText}>
          {chatBusy ? 'Opening chat…' : `Chat with seller${seller ? ` @${seller.shopName}` : ''}`}
        </Text>
      </Pressable>
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  stateWrap: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  muted: { color: colors.textMuted, padding: 16, textAlign: 'center' },
  mutedSmall: { color: colors.textMuted, fontSize: 13 },
  retryBtn: {
    backgroundColor: colors.primary, borderRadius: 999,
    paddingHorizontal: 24, paddingVertical: 10,
  },
  retryText: { color: '#fff', fontWeight: '800' },
  hero: {
    height: 300, borderRadius: 16, marginBottom: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  heroImage: { height: 300, borderRadius: 16, marginBottom: 16, width: '100%' },
  heroEmoji: { fontSize: 110 },
  gallery: { marginBottom: 12 },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  brandLine: { color: colors.textMuted, marginTop: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 10 },
  price: { color: colors.text, fontSize: 24, fontWeight: '800' },
  compareAt: { color: colors.textMuted, textDecorationLine: 'line-through' },
  off: { color: colors.success, fontWeight: '800' },
  auction: { color: colors.primary, fontWeight: '700', marginBottom: 6 },
  stock: { color: colors.success, fontSize: 13, fontWeight: '700' },
  soldOut: { color: colors.primary },
  seller: { color: colors.textMuted, marginVertical: 8 },
  description: { color: colors.text, lineHeight: 21, marginBottom: 16 },
  offersCard: {
    backgroundColor: colors.primarySoft, borderRadius: radius.lg,
    padding: 14, marginBottom: 16, gap: 8,
  },
  offersTitle: { color: colors.primaryDark, fontWeight: '800' },
  offerRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10,
  },
  offerText: { color: colors.text, flex: 1, fontSize: 13 },
  offerApply: { color: colors.primary, fontWeight: '800', fontSize: 12 },
  presenterBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderRadius: radius.lg, padding: 14, marginBottom: 18,
  },
  presenterTitle: { color: '#fff', fontWeight: '800', fontSize: 16 },
  presenterSub: { color: '#ffe3ee', fontSize: 12, marginTop: 2 },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 14 },
  qtyLabel: { color: colors.text, fontWeight: '700' },
  qtyBtn: {
    backgroundColor: colors.surfaceMuted, borderRadius: 8,
    width: 34, height: 34, alignItems: 'center', justifyContent: 'center',
  },
  qtyBtnText: { color: colors.text, fontSize: 18, fontWeight: '700' },
  qty: { color: colors.text, fontWeight: '800', fontSize: 16 },
  addBtn: {
    backgroundColor: colors.primary, borderRadius: 12,
    paddingVertical: 16, alignItems: 'center', marginBottom: 10,
  },
  addBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  buyBtn: {
    backgroundColor: colors.black, borderRadius: 12,
    paddingVertical: 16, alignItems: 'center', marginBottom: 10,
  },
  buyBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  chatBtn: {
    flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: colors.primary, borderRadius: 12, paddingVertical: 14,
  },
  chatBtnText: { color: colors.primary, fontWeight: '800' },
  btnDisabled: { opacity: 0.4 },
  notice: { color: colors.primaryDark, fontWeight: '600', marginTop: 12, textAlign: 'center' },
});
