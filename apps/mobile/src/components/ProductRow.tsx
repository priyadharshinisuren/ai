import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { productImageUrl } from '../lib/api';
import { colors, radius } from '../theme';
import { formatINR, type Product } from '../types';

// Screenshot Shop-tab row (2026-12-23 reference): pink product visual on
// white, bold title, yellow stars + rating, big pink ₹ price with smaller
// grey original price, pink pill ADD button on the right.

export function Stars({ rating, size = 14 }: { rating?: number; size?: number }) {
  const r = rating ?? 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons
          key={i}
          name={r >= i - 0.25 ? 'star' : r >= i - 0.75 ? 'star-half' : 'star-outline'}
          size={size}
          color="#f5b301"
        />
      ))}
      <Text style={{ color: colors.textMuted, fontSize: 12.5, marginLeft: 5 }}>
        {r ? r.toFixed(1) : 'New'}
      </Text>
    </View>
  );
}

type IconName = keyof typeof Ionicons.glyphMap;

function productIcon(product: Product): IconName {
  const key = `${product.type ?? ''} ${product.title}`.toLowerCase();
  if (key.includes('headphone')) return 'headset';
  if (key.includes('watch')) return 'watch';
  if (key.includes('sunglass') || key.includes('glasses')) return 'glasses';
  if (key.includes('sneaker') || key.includes('shoe')) return 'footsteps';
  if (key.includes('jacket') || key.includes('shirt') || key.includes('dress')) return 'shirt';
  if (key.includes('serum') || key.includes('moisturiser') || key.includes('beauty')) return 'sparkles';
  if (key.includes('card')) return 'albums';
  return 'bag-handle';
}

export function ProductThumb({
  product,
  size = 78,
  fontSize = 44,
}: {
  product: Product;
  size?: number;
  fontSize?: number;
}) {
  const uri = productImageUrl(product);
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: radius.md, backgroundColor: '#fff' }}
        resizeMode="cover"
      />
    );
  }
  const key = `${product.type ?? ''} ${product.title}`.toLowerCase();
  // Pink earbuds pair, like the screenshot, instead of a generic icon.
  if (key.includes('earbud')) {
    const bud = Math.round(size * 0.34);
    return (
      <View style={[styles.thumb, { width: size, height: size }]}>
        <View style={{ flexDirection: 'row', gap: Math.round(size * 0.1) }}>
          {[0, 1].map((i) => (
            <View key={i} style={{ alignItems: 'center' }}>
              <View
                style={{
                  width: bud, height: bud, borderRadius: bud / 2,
                  backgroundColor: colors.primary,
                }}
              />
              <View
                style={{
                  width: Math.max(5, bud * 0.32), height: bud * 0.95,
                  borderRadius: 4, backgroundColor: colors.primary, marginTop: -3,
                }}
              />
            </View>
          ))}
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.thumb, { width: size, height: size }]}>
      <Ionicons name={productIcon(product)} size={fontSize} color={colors.primary} />
    </View>
  );
}

export function ProductRow({
  product,
  onPress,
  onAdd,
  added = false,
}: {
  product: Product;
  onPress: () => void;
  onAdd: () => void;
  added?: boolean;
}) {
  const soldOut = product.stock <= 0;
  return (
    <Pressable style={styles.row} onPress={onPress}>
      <ProductThumb product={product} />
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>{product.title}</Text>
        <Stars rating={product.rating} />
        <View style={styles.priceRow}>
          <Text style={styles.price}>{formatINR(product.pricePaise)}</Text>
          {product.compareAtPaise && product.compareAtPaise > product.pricePaise ? (
            <Text style={styles.compare}>{formatINR(product.compareAtPaise)}</Text>
          ) : null}
        </View>
        {product.auctionStartPricePaise != null ? (
          <Text style={styles.auction}>
            Auction starts {formatINR(product.auctionStartPricePaise)}
          </Text>
        ) : null}
      </View>
      <Pressable
        style={[styles.addBtn, soldOut && styles.addBtnDisabled]}
        onPress={onAdd}
        disabled={soldOut}
        accessibilityLabel={`Add ${product.title} to cart`}
      >
        <Text style={styles.addBtnText}>
          {soldOut ? 'SOLD OUT' : added ? 'ADDED ✓' : 'ADD'}
        </Text>
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', gap: 10, alignItems: 'center',
    backgroundColor: '#fff', borderWidth: 1, borderColor: '#f1e6ec',
    borderRadius: 18, paddingHorizontal: 14, paddingVertical: 14,
    marginHorizontal: 16, marginBottom: 12,
  },
  thumb: {
    borderRadius: radius.md, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center',
  },
  body: { flex: 1, gap: 4 },
  title: { color: colors.text, fontSize: 16, fontWeight: '800' },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 2 },
  price: { color: colors.primary, fontSize: 20, fontWeight: '900' },
  compare: { color: colors.textFaint, fontSize: 13, fontWeight: '600' },
  auction: { color: colors.textMuted, fontSize: 11.5, fontWeight: '600' },
  addBtn: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 20, paddingVertical: 9, alignSelf: 'center',
  },
  addBtnDisabled: { opacity: 0.4 },
  addBtnText: { color: '#fff', fontWeight: '800', fontSize: 13, letterSpacing: 0.4 },
});
