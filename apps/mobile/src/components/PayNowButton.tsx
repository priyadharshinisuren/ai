import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { confirmDemoPayment, startPayment } from '../lib/payments';
import { colors, radius } from '../theme';
import { formatINR, type Order } from '../types';

// "Pay now" for a PENDING_PAYMENT order, shared by Cart/Orders/Wins.
// Demo mode (mock app or Razorpay keys not configured) opens a clearly
// labelled demo-confirm sheet — no real money moves. Razorpay test mode
// opens real Checkout (web) or the hosted checkout page (native).
export function PayNowButton({
  order,
  onPaid,
  label = 'Pay now',
}: {
  order: Order;
  onPaid?: (order: Order) => void;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState<{ amountPaise: number; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const press = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const result = await startPayment(order);
      if (result.kind === 'demo') {
        setDemo({ amountPaise: result.amountPaise, message: result.message });
      } else if (result.kind === 'paid') {
        setNotice('Payment successful 🎉');
        onPaid?.(result.order);
      } else if (result.kind === 'redirected') {
        setNotice('Complete payment in the browser — you will return to ShopOn.');
      } else {
        setNotice('Payment cancelled — order stays pending payment.');
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Payment failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDemo = async () => {
    setBusy(true);
    try {
      const paid = await confirmDemoPayment(order.id);
      setDemo(null);
      setNotice('Demo payment confirmed 🎉');
      onPaid?.(paid);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Demo payment failed.');
      setDemo(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <Pressable
        style={[styles.btn, busy && styles.btnDisabled]}
        onPress={press}
        disabled={busy}
      >
        {busy ? (
          <ActivityIndicator color="#fff" size="small" />
        ) : (
          <Text style={styles.btnText}>
            {label} · {formatINR(order.totalPaise)}
          </Text>
        )}
      </Pressable>
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <Modal visible={demo !== null} transparent animationType="fade">
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Demo payment</Text>
            <Text style={styles.sheetBody}>
              {demo?.message ??
                'Demo payment (Razorpay test keys not configured).'}
            </Text>
            <Text style={styles.sheetAmount}>
              {demo ? formatINR(demo.amountPaise) : ''}
            </Text>
            <Pressable
              style={[styles.btn, busy && styles.btnDisabled]}
              onPress={confirmDemo}
              disabled={busy}
            >
              <Text style={styles.btnText}>
                {busy ? 'Confirming…' : 'Confirm demo payment'}
              </Text>
            </Pressable>
            <Pressable
              style={styles.cancelBtn}
              onPress={() => setDemo(null)}
              disabled={busy}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  btn: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 18, paddingVertical: 10, alignItems: 'center',
  },
  btnDisabled: { opacity: 0.5 },
  btnText: { color: '#fff', fontWeight: '800' },
  notice: { color: colors.primaryDark, fontSize: 12, fontWeight: '600', marginTop: 6 },
  backdrop: {
    flex: 1, backgroundColor: 'rgba(20,16,28,0.5)',
    alignItems: 'center', justifyContent: 'center', padding: 24,
  },
  sheet: {
    backgroundColor: colors.surface, borderRadius: radius.xl,
    padding: 20, width: '100%', maxWidth: 380, gap: 10,
  },
  sheetTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  sheetBody: { color: colors.textMuted, lineHeight: 20 },
  sheetAmount: { color: colors.text, fontSize: 24, fontWeight: '800' },
  cancelBtn: { alignItems: 'center', paddingVertical: 8 },
  cancelText: { color: colors.textMuted, fontWeight: '700' },
});
