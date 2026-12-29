// Pure Razorpay signature helpers (no Nest/DB deps) so
// scripts/feature-smoke-test.mjs can import the compiled dist copy and
// assert valid/invalid signatures without a server or real keys.
//
// Razorpay checkout verification: HMAC-SHA256 hex of
// `${razorpay_order_id}|${razorpay_payment_id}` with the key secret.
// Webhooks: HMAC-SHA256 hex of the raw request body with the webhook
// secret. Both compared in constant time.
import { createHmac, timingSafeEqual } from 'crypto';

export function razorpayCheckoutSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  secret: string,
): string {
  return createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
}

export function verifyRazorpayCheckoutSignature(args: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  secret: string;
}): boolean {
  if (!args.secret || !args.razorpaySignature) return false;
  const expected = razorpayCheckoutSignature(
    args.razorpayOrderId,
    args.razorpayPaymentId,
    args.secret,
  );
  return safeEqualHex(expected, args.razorpaySignature);
}

export function razorpayWebhookSignature(
  rawBody: Buffer | string,
  secret: string,
): string {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}

export function verifyRazorpayWebhookSignature(args: {
  rawBody: Buffer | string;
  signature: string;
  secret: string;
}): boolean {
  if (!args.secret || !args.signature) return false;
  const expected = razorpayWebhookSignature(args.rawBody, args.secret);
  return safeEqualHex(expected, args.signature);
}

function safeEqualHex(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual.trim().toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
