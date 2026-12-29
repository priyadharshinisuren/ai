import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import { api, getApiUrl } from './api';
import { getAccessToken } from './auth';
import type { Order } from '../types';

// Shared payment flow (cart checkout, Orders, Wins, live-room win):
// 1. POST /payments/razorpay/order for the unpaid order.
// 2a. Demo mode (no Razorpay keys configured): caller shows the clearly
//     labelled demo confirm, then confirmDemoPayment() marks it paid.
//     Mock mode always lands here.
// 2b. Razorpay test mode on web: load checkout.js and open Razorpay
//     Checkout in-page; the handler verifies the signature server-side.
// 2c. Razorpay test mode on native: open the API's hosted checkout page
//     (GET /payments/razorpay/checkout/:orderId) in the browser. That
//     page needs auth but a browser navigation can't send the JWT header,
//     so the access token rides as ?access_token= for this page only
//     (backend must accept it there; short-lived 15m token). The page
//     redirects back to shopon://payment-result?... which _layout.tsx
//     listens for and verifies via handlePaymentResultUrl().
// Limitation: if the backend checkout page only accepts the Authorization
// header, native checkout will 401 in the browser — the order stays
// PENDING_PAYMENT and can be retried from Orders once fixed.

export type PaymentStart =
  | { kind: 'demo'; amountPaise: number; message: string }
  | { kind: 'paid'; order: Order }
  | { kind: 'redirected' }
  | { kind: 'cancelled' };

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  order_id: string;
  name: string;
  description: string;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color: string };
  handler: (res: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }) => void;
  modal?: { ondismiss?: () => void };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => { open: () => void };
  }
}

let checkoutScript: Promise<void> | null = null;
function loadRazorpayScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Not web'));
  if (window.Razorpay) return Promise.resolve();
  checkoutScript ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => {
      checkoutScript = null;
      reject(new Error('Could not load Razorpay Checkout.'));
    };
    document.body.appendChild(script);
  });
  return checkoutScript;
}

export async function startPayment(order: Order): Promise<PaymentStart> {
  const res = await api.razorpayOrder(order.id);
  if (res.mode === 'demo') {
    return { kind: 'demo', amountPaise: res.amountPaise, message: res.message };
  }
  if (Platform.OS === 'web') {
    await loadRazorpayScript();
    return new Promise<PaymentStart>((resolve, reject) => {
      const rzp = new window.Razorpay!({
        key: res.keyId,
        amount: res.amountPaise,
        currency: res.currency,
        order_id: res.razorpayOrderId,
        name: 'ShopOn',
        description: `Order ${order.id}`,
        prefill: res.prefill,
        theme: { color: '#f4005f' },
        handler: (payment) => {
          api
            .razorpayVerify({
              orderId: order.id,
              razorpayOrderId: payment.razorpay_order_id,
              razorpayPaymentId: payment.razorpay_payment_id,
              razorpaySignature: payment.razorpay_signature,
            })
            .then((v) => resolve({ kind: 'paid', order: v.order }))
            .catch(reject);
        },
        modal: { ondismiss: () => resolve({ kind: 'cancelled' }) },
      });
      rzp.open();
    });
  }
  const token = getAccessToken();
  const url =
    `${getApiUrl()}/payments/razorpay/checkout/${encodeURIComponent(order.id)}` +
    (token ? `?access_token=${encodeURIComponent(token)}` : '');
  await Linking.openURL(url);
  return { kind: 'redirected' };
}

export async function confirmDemoPayment(orderId: string): Promise<Order> {
  const res = await api.demoConfirmPayment(orderId);
  return res.order;
}

/** shopon://payment-result?orderId=&razorpay_payment_id=&... deep link. */
export async function handlePaymentResultUrl(
  url: string,
): Promise<{ orderId: string; paid: boolean } | null> {
  if (!url.includes('payment-result')) return null;
  const { queryParams } = Linking.parse(url);
  const orderId = String(queryParams?.orderId ?? '');
  const paymentId = String(queryParams?.razorpay_payment_id ?? '');
  const razorpayOrderId = String(queryParams?.razorpay_order_id ?? '');
  const signature = String(queryParams?.razorpay_signature ?? '');
  if (!orderId) return null;
  if (!paymentId || !razorpayOrderId || !signature) {
    return { orderId, paid: false };
  }
  await api.razorpayVerify({
    orderId,
    razorpayOrderId,
    razorpayPaymentId: paymentId,
    razorpaySignature: signature,
  });
  return { orderId, paid: true };
}
