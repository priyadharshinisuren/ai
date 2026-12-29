import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PayNowButton } from '../../src/components/PayNowButton';
import { ProductThumb } from '../../src/components/ProductRow';
import { api, USE_MOCKS } from '../../src/lib/api';
import { useAuth } from '../../src/lib/auth';
import { newIdempotencyKey } from '../../src/lib/socket';
import { useCart } from '../../src/store/cart';
import { colors, radius } from '../../src/theme';
import { formatINR, type Order } from '../../src/types';

// Cart + checkout: offer code (validate API/mock), totals, create
// order(s) via POST /orders, then pay each unpaid order (Razorpay test
// checkout or clearly-labelled demo payment — see src/lib/payments.ts).
const SHIPPING_PAISE = 4900; // ₹49 flat per order (estimate; server decides)

export default function Cart() {
  const router = useRouter();
  const { lines, setQuantity, remove, clear, totalPaise } = useCart();
  const appliedOfferCode = useCart((s) => s.appliedOfferCode);
  const setAppliedOfferCode = useCart((s) => s.setAppliedOfferCode);
  const authUser = useAuth((s) => s.user);
  const [codeInput, setCodeInput] = useState(appliedOfferCode ?? '');
  const [discountPaise, setDiscountPaise] = useState(0);
  const [offerMessage, setOfferMessage] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [placedOrders, setPlacedOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const subtotal = totalPaise();
  const sellerCount = new Set(lines.map((l) => l.product.sellerId)).size;
  const shipping = lines.length ? SHIPPING_PAISE * Math.max(1, sellerCount) : 0;
  const total = Math.max(0, subtotal - discountPaise) + shipping;

  const validate = useCallback(
    async (code: string, sub: number) => {
      if (!code.trim() || sub <= 0) {
        setDiscountPaise(0);
        return;
      }
      const result = await api.validateOffer({
        code: code.trim(),
        subtotalPaise: sub,
      });
      if (result.valid) {
        setDiscountPaise(result.discountPaise);
        setAppliedOfferCode(code.trim().toUpperCase());
        setOfferMessage(
          `🎁 ${code.trim().toUpperCase()} applied — you save ${formatINR(result.discountPaise)}`,
        );
      } else {
        setDiscountPaise(0);
        setOfferMessage(result.message ?? 'That code is not valid for this cart.');
      }
    },
    [setAppliedOfferCode],
  );

  // A code tapped in a live room / product page arrives pre-applied.
  useEffect(() => {
    if (appliedOfferCode && subtotal > 0) {
      setCodeInput(appliedOfferCode);
      void validate(appliedOfferCode, subtotal).catch(() => undefined);
    }
    // Re-validate when the subtotal changes so the discount stays honest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedOfferCode, subtotal]);

  const applyCode = async () => {
    setApplying(true);
    setOfferMessage(null);
    try {
      await validate(codeInput, subtotal);
    } catch (e) {
      setDiscountPaise(0);
      setOfferMessage(e instanceof Error ? e.message : 'Could not validate code.');
    } finally {
      setApplying(false);
    }
  };

  const checkout = async () => {
    setError(null);
    if (!USE_MOCKS && !authUser) {
      setError('Sign in to check out — your cart is saved here.');
      router.push('/sign-in');
      return;
    }
    setCheckingOut(true);
    try {
      const orders = await api.createOrder({
        items: lines.map((l) => ({
          productId: l.product.id,
          quantity: l.quantity,
        })),
        offerCode: discountPaise > 0 ? (appliedOfferCode ?? undefined) : undefined,
        idempotencyKey: newIdempotencyKey(),
      });
      clear();
      setPlacedOrders(orders);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Checkout failed. Check the backend endpoint and try again.',
      );
    } finally {
      setCheckingOut(false);
    }
  };

  if (placedOrders) {
    const allPaid = placedOrders.every((o) => o.status !== 'PENDING_PAYMENT');
    return (
      <View style={styles.container}>
        <Text style={styles.heading}>
          {allPaid ? 'Order placed & paid 🎉' : 'Order placed 🎉'}
        </Text>
        <Text style={styles.muted}>
          {allPaid
            ? 'Every win matters — track it from your orders.'
            : 'Complete payment below to get it shipped.'}
        </Text>
        <FlatList
          data={placedOrders}
          keyExtractor={(o) => o.id}
          contentContainerStyle={{ paddingVertical: 16 }}
          renderItem={({ item: order }) => (
            <View style={styles.orderCard}>
              <Text style={styles.orderTitle}>
                {order.seller?.sellerProfile?.shopName ?? 'ShopOn seller'} ·{' '}
                {order.status.replace(/_/g, ' ')}
              </Text>
              {order.items.map((item, i) => (
                <Text key={item.id ?? i} style={styles.mutedLeft}>
                  {item.product?.title ?? 'Item'} × {item.quantity}
                </Text>
              ))}
              {(order.discountPaise ?? 0) > 0 ? (
                <Text style={styles.discountLine}>
                  Offer discount −{formatINR(order.discountPaise!)}
                </Text>
              ) : null}
              <Text style={styles.orderTotal}>
                Total {formatINR(order.totalPaise)}
              </Text>
              {order.status === 'PENDING_PAYMENT' ? (
                <View style={{ marginTop: 10, alignSelf: 'flex-start' }}>
                  <PayNowButton
                    order={order}
                    onPaid={(paid) =>
                      setPlacedOrders((prev) =>
                        (prev ?? []).map((o) => (o.id === paid.id ? paid : o)),
                      )
                    }
                  />
                </View>
              ) : (
                <Text style={styles.paidLine}>Paid ✓</Text>
              )}
            </View>
          )}
        />
        <Pressable style={styles.checkoutBtn} onPress={() => router.push('/orders')}>
          <Text style={styles.checkoutBtnText}>View my orders</Text>
        </Pressable>
        <Pressable
          style={styles.secondaryBtn}
          onPress={() => {
            setPlacedOrders(null);
            router.push({ pathname: '/explore', params: { segment: 'shop' } });
          }}
        >
          <Text style={styles.secondaryBtnText}>Continue shopping</Text>
        </Pressable>
      </View>
    );
  }

  if (lines.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.heading}>Your cart is empty</Text>
        <Text style={styles.muted}>
          Add something from the shop, feed, or a live room.
        </Text>
        <Pressable
          style={[styles.checkoutBtn, { marginTop: 18, paddingHorizontal: 28 }]}
          onPress={() => router.push({ pathname: '/explore', params: { segment: 'shop' } })}
        >
          <Text style={styles.checkoutBtnText}>Browse the shop</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={lines}
        keyExtractor={(l) => l.product.id}
        renderItem={({ item }) => (
          <View style={styles.line}>
            <ProductThumb product={item.product} size={64} fontSize={30} />
            <View style={{ flex: 1 }}>
              <Text style={styles.lineTitle} numberOfLines={2}>
                {item.product.title}
              </Text>
              <Text style={styles.linePrice}>
                {formatINR(item.product.pricePaise)}
                {item.product.seller ? ` · @${item.product.seller.shopName}` : ''}
              </Text>
              <View style={styles.qtyRow}>
                <Pressable
                  style={styles.qtyBtn}
                  onPress={() => setQuantity(item.product.id, item.quantity - 1)}
                >
                  <Text style={styles.qtyBtnText}>−</Text>
                </Pressable>
                <Text style={styles.qty}>{item.quantity}</Text>
                <Pressable
                  style={styles.qtyBtn}
                  onPress={() => setQuantity(item.product.id, item.quantity + 1)}
                >
                  <Text style={styles.qtyBtnText}>+</Text>
                </Pressable>
                <Pressable onPress={() => remove(item.product.id)}>
                  <Text style={styles.remove}>Remove</Text>
                </Pressable>
              </View>
            </View>
            <Text style={styles.lineTotal}>
              {formatINR(item.product.pricePaise * item.quantity)}
            </Text>
          </View>
        )}
      />

      <View style={styles.offerRow}>
        <TextInput
          style={styles.offerInput}
          placeholder="Offer code (try LIVE10)"
          placeholderTextColor={colors.textFaint}
          autoCapitalize="characters"
          autoCorrect={false}
          value={codeInput}
          onChangeText={setCodeInput}
        />
        <Pressable
          style={[styles.applyBtn, applying && styles.btnDisabled]}
          onPress={applyCode}
          disabled={applying}
        >
          <Text style={styles.applyBtnText}>{applying ? 'Checking…' : 'Apply'}</Text>
        </Pressable>
      </View>
      {offerMessage ? <Text style={styles.offerMessage}>{offerMessage}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.summary}>
        <View style={styles.summaryRow}>
          <Text style={styles.mutedLeft}>Subtotal</Text>
          <Text style={styles.summaryValue}>{formatINR(subtotal)}</Text>
        </View>
        {discountPaise > 0 ? (
          <View style={styles.summaryRow}>
            <Text style={styles.discountLine}>
              Offer {appliedOfferCode}
            </Text>
            <Text style={styles.discountLine}>−{formatINR(discountPaise)}</Text>
          </View>
        ) : null}
        <View style={styles.summaryRow}>
          <Text style={styles.mutedLeft}>
            Shipping{sellerCount > 1 ? ` (${sellerCount} sellers)` : ''}
          </Text>
          <Text style={styles.summaryValue}>{formatINR(shipping)}</Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalValue}>{formatINR(total)}</Text>
        </View>
        <Pressable
          style={[styles.checkoutBtn, checkingOut && styles.btnDisabled]}
          onPress={checkout}
          disabled={checkingOut}
        >
          {checkingOut ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.checkoutBtnText}>
              Checkout · {formatINR(total)}
            </Text>
          )}
        </Pressable>
        <Text style={styles.payNote}>
          Pay with Razorpay (test mode) or demo payment if keys aren't set up.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 16 },
  center: {
    flex: 1, backgroundColor: colors.background, alignItems: 'center',
    justifyContent: 'center', padding: 24,
  },
  heading: {
    color: colors.text, fontSize: 22, fontWeight: '800',
    marginBottom: 8, textAlign: 'center',
  },
  muted: { color: colors.textMuted, textAlign: 'center' },
  mutedLeft: { color: colors.textMuted },
  line: {
    flexDirection: 'row', gap: 12, backgroundColor: colors.surfaceMuted,
    borderRadius: 12, padding: 12, marginBottom: 10,
  },
  lineTitle: { color: colors.text, fontWeight: '600' },
  linePrice: { color: colors.primary, fontWeight: '700', marginVertical: 4 },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  qtyBtn: {
    backgroundColor: colors.border, borderRadius: 8, width: 28, height: 28,
    alignItems: 'center', justifyContent: 'center',
  },
  qtyBtnText: { color: colors.text, fontSize: 16, fontWeight: '700' },
  qty: { color: colors.text, fontWeight: '700' },
  remove: { color: colors.primary, fontSize: 13 },
  lineTotal: { color: colors.text, fontWeight: '800' },
  offerRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  offerInput: {
    flex: 1, backgroundColor: colors.surfaceMuted, borderRadius: radius.md,
    paddingHorizontal: 14, paddingVertical: 12, color: colors.text,
  },
  applyBtn: {
    backgroundColor: colors.black, borderRadius: radius.md,
    paddingHorizontal: 20, justifyContent: 'center',
  },
  applyBtnText: { color: '#fff', fontWeight: '800' },
  offerMessage: { color: colors.primaryDark, fontWeight: '600', marginTop: 8, fontSize: 13 },
  error: { color: colors.primaryDark, fontWeight: '600', marginTop: 8 },
  summary: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 14, marginTop: 12 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  summaryValue: { color: colors.text },
  discountLine: { color: colors.success, fontWeight: '700' },
  totalLabel: { color: colors.text, fontWeight: '800', fontSize: 16 },
  totalValue: { color: colors.text, fontWeight: '800', fontSize: 16 },
  checkoutBtn: {
    backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 16,
    alignItems: 'center', marginTop: 10,
  },
  checkoutBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  secondaryBtn: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 12,
    paddingVertical: 14, alignItems: 'center', marginTop: 10,
  },
  secondaryBtnText: { color: colors.text, fontWeight: '700' },
  btnDisabled: { opacity: 0.5 },
  payNote: { color: colors.textFaint, fontSize: 12, textAlign: 'center', marginTop: 8 },
  orderCard: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg,
    padding: 14, marginBottom: 12,
  },
  orderTitle: { color: colors.text, fontWeight: '800', marginBottom: 6 },
  orderTotal: { color: colors.text, fontWeight: '800', marginTop: 8, fontSize: 16 },
  paidLine: { color: colors.success, fontWeight: '800', marginTop: 8 },
});
