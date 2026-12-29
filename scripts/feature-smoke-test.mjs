#!/usr/bin/env node
// Feature-expansion smoke test — no server or DB needed for the core
// checks. Imports the compiled API utils (run `npm --workspace
// @shopon/api run build` first) and asserts:
//   * Razorpay checkout + webhook HMAC sign/verify (valid & invalid)
//   * Offer discount math (percent/flat/min/max/subtotal cap) + eligibility
//   * Avatar Q&A grounding (price answered; unknown spec not invented)
//   * Avatar selection (catalog, persona scripts, grounded persona Q&A)
// Optional: set API_URL=http://localhost:3000 to also probe the live
// public endpoints (skipped gracefully when unreachable).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'apps', 'api', 'dist', 'modules');

for (const rel of [
  'payments/razorpay.util.js',
  'offers/offers.util.js',
  'avatar/avatar.util.js',
]) {
  if (!existsSync(join(dist, rel))) {
    console.error(
      `Missing ${join('apps/api/dist/modules', rel)} — build the API first:\n` +
        '  npm --workspace @shopon/api run build',
    );
    process.exit(1);
  }
}

const razorpay = require(join(dist, 'payments/razorpay.util.js'));
const offers = require(join(dist, 'offers/offers.util.js'));
const avatar = require(join(dist, 'avatar/avatar.util.js'));

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${name}`);
}

console.log('Razorpay signatures');
check('checkout signature verifies', () => {
  const secret = 'test_secret';
  const sig = razorpay.razorpayCheckoutSignature('order_123', 'pay_456', secret);
  assert.equal(
    razorpay.verifyRazorpayCheckoutSignature({
      razorpayOrderId: 'order_123',
      razorpayPaymentId: 'pay_456',
      razorpaySignature: sig,
      secret,
    }),
    true,
  );
});
check('tampered checkout signature rejected', () => {
  const secret = 'test_secret';
  const sig = razorpay.razorpayCheckoutSignature('order_123', 'pay_456', secret);
  assert.equal(
    razorpay.verifyRazorpayCheckoutSignature({
      razorpayOrderId: 'order_123',
      razorpayPaymentId: 'pay_999',
      razorpaySignature: sig,
      secret,
    }),
    false,
  );
  assert.equal(
    razorpay.verifyRazorpayCheckoutSignature({
      razorpayOrderId: 'order_123',
      razorpayPaymentId: 'pay_456',
      razorpaySignature: 'deadbeef',
      secret,
    }),
    false,
  );
});
check('webhook signature verifies over raw body', () => {
  const secret = 'whsec_test';
  const raw = Buffer.from(JSON.stringify({ event: 'payment.captured' }));
  const sig = razorpay.razorpayWebhookSignature(raw, secret);
  assert.equal(
    razorpay.verifyRazorpayWebhookSignature({ rawBody: raw, signature: sig, secret }),
    true,
  );
  assert.equal(
    razorpay.verifyRazorpayWebhookSignature({
      rawBody: Buffer.from('{"event":"payment.failed"}'),
      signature: sig,
      secret,
    }),
    false,
  );
});

console.log('Offer math');
const live10 = {
  sellerId: 'seller1',
  code: 'LIVE10',
  kind: 'PERCENT',
  value: 10,
  minOrderPaise: 49900,
  maxDiscountPaise: null,
  productId: null,
  showId: null,
  startsAt: new Date(Date.now() - 1000),
  endsAt: new Date(Date.now() + 30 * 24 * 3600 * 1000),
  usageLimit: null,
  usedCount: 0,
  isActive: true,
};
check('percent discount (10% of ₹1,499 = ₹149.90)', () => {
  assert.equal(offers.computeDiscountPaise(live10, 149900), 14990);
});
check('percent discount capped by maxDiscountPaise', () => {
  assert.equal(
    offers.computeDiscountPaise({ ...live10, maxDiscountPaise: 10000 }, 149900),
    10000,
  );
});
check('flat discount (₹200) and subtotal cap', () => {
  const flat = { kind: 'FLAT', value: 20000, maxDiscountPaise: null };
  assert.equal(offers.computeDiscountPaise(flat, 149900), 20000);
  assert.equal(offers.computeDiscountPaise(flat, 15000), 15000);
});
check('min order enforced', () => {
  assert.match(
    offers.offerRejectionReason(live10, { subtotalPaise: 10000, sellerId: 'seller1' }),
    /Minimum order/,
  );
  assert.equal(
    offers.offerRejectionReason(live10, { subtotalPaise: 49900, sellerId: 'seller1' }),
    null,
  );
});
check('seller scope, expiry, usage limit enforced', () => {
  assert.match(
    offers.offerRejectionReason(live10, { subtotalPaise: 99900, sellerId: 'other' }),
    /not valid for this seller/,
  );
  assert.match(
    offers.offerRejectionReason(
      { ...live10, endsAt: new Date(Date.now() - 1000) },
      { subtotalPaise: 99900, sellerId: 'seller1' },
    ),
    /expired/,
  );
  assert.match(
    offers.offerRejectionReason(
      { ...live10, usageLimit: 5, usedCount: 5 },
      { subtotalPaise: 99900, sellerId: 'seller1' },
    ),
    /usage limit/,
  );
});

console.log('Avatar Q&A grounding');
const earbuds = {
  title: 'Wireless Earbuds',
  brand: 'SoundWave',
  type: 'Earbuds',
  category: 'Electronics',
  description:
    'Bluetooth 5.3 wireless earbuds with 30 hours total playtime, IPX5 ' +
    'sweat resistance, touch controls and a USB-C charging case. ' +
    '1 year warranty included.',
  pricePaise: 149900,
  compareAtPaise: 499900,
  stock: 60,
  rating: 4.5,
  ratingCount: 1284,
  auctionStartPricePaise: 100,
  auctionIncrementPaise: 10000,
  sellerShopName: 'kicks.kart',
  offers: [
    { code: 'LIVE10', title: '10% off', kind: 'PERCENT', value: 10, minOrderPaise: 49900 },
  ],
};
check('price answer contains the price', () => {
  const { answer, grounded } = avatar.answerProductQuestion(earbuds, 'What is the price?');
  assert.equal(grounded, true);
  assert.ok(answer.includes('₹1,499'), answer);
});
check('known spec answered from description (battery/playtime)', () => {
  const { answer } = avatar.answerProductQuestion(
    earbuds,
    'How many hours playtime does it have?',
  );
  assert.ok(answer.includes('30 hours'), answer);
});
check('unknown spec is not invented', () => {
  const { answer } = avatar.answerProductQuestion(
    earbuds,
    'What colour options and material is it?',
  );
  assert.ok(answer.includes("hasn't specified"), answer);
});
check('offer + auction answers grounded', () => {
  assert.ok(
    avatar.answerProductQuestion(earbuds, 'Any discount code?').answer.includes('LIVE10'),
  );
  assert.ok(
    avatar.answerProductQuestion(earbuds, 'What is the auction start price?')
      .answer.includes('₹1'),
  );
});
check('avatar script mentions product, price and offer', () => {
  const script = avatar.generateAvatarScript(earbuds);
  assert.ok(script.includes('Wireless Earbuds'), script);
  assert.ok(script.includes('₹1,499'), script);
  assert.ok(script.includes('LIVE10'), script);
  assert.ok(avatar.productHighlights(earbuds).length > 0);
});

console.log('Avatar selection');
check('catalog has 6 avatars (Emma-style + 4 human portraits + Pip) with distinct pitch/rate', () => {
  assert.deepEqual(
    avatar.AVATARS.map((a) => a.id),
    ['emma', 'aria', 'kabir', 'meera', 'sana', 'pip'],
  );
  assert.equal(avatar.DEFAULT_AVATAR_ID, 'aria');
  const voices = avatar.AVATARS.map((a) => `${a.voice.pitch}/${a.voice.rate}`);
  assert.equal(new Set(voices).size, 6, voices.join(' '));
  for (const a of avatar.AVATARS) {
    assert.ok(['AI Avatar Presenter','Emma-style Preview Host'].includes(a.label), a.label);
    assert.ok(a.name && a.personality && a.specialty && a.description && a.greeting);
    assert.ok(a.colors.primary && a.colors.secondary && a.accessory);
  }
});
check('kabir vs meera scripts differ, name themselves, same facts', () => {
  const kabir = avatar.buildAvatarScript(earbuds, earbuds.offers, 'kabir');
  const meera = avatar.buildAvatarScript(earbuds, earbuds.offers, 'meera');
  assert.notEqual(kabir, meera);
  assert.ok(kabir.includes('Kabir'), kabir);
  assert.ok(meera.includes('Meera'), meera);
  for (const script of [kabir, meera]) {
    assert.ok(script.includes('Wireless Earbuds'), script);
    assert.ok(script.includes('₹1,499'), script);
    assert.ok(script.includes('LIVE10'), script);
  }
});
check('unknown spec still grounded (not invented) for pip', () => {
  const { answer, grounded } = avatar.answerQuestion(
    earbuds,
    'What colour options and material is it?',
    'pip',
  );
  assert.equal(grounded, true);
  assert.ok(answer.includes("hasn't specified"), answer);
  // Persona greeting, and price facts unchanged in persona tone.
  assert.ok(avatar.answerQuestion(earbuds, 'Hi!', 'pip').answer.includes('Pip'));
  assert.ok(
    avatar.answerQuestion(earbuds, 'What is the price?', 'kabir').answer.includes('₹1,499'),
  );
});
check("legacy 'mia' maps to aria; invalid ids fall back / fail validation", () => {
  assert.equal(avatar.getAvatar('mia').id, 'aria');
  assert.equal(avatar.getAvatar().id, 'aria');
  assert.equal(avatar.getAvatar(null).id, 'aria');
  assert.equal(avatar.getAvatar('nope').id, 'aria');
  assert.equal(avatar.normalizeAvatarId('mia'), 'aria');
  assert.equal(avatar.normalizeAvatarId('kabir'), 'kabir');
  assert.equal(avatar.normalizeAvatarId('sana'), 'sana');
  assert.equal(avatar.isAvatarId('sana'), true);
  assert.ok(avatar.buildAvatarScript(earbuds, earbuds.offers, 'sana').includes('Sana'));
  assert.equal(avatar.normalizeAvatarId('nope'), null);
  assert.equal(avatar.isAvatarId('kabir'), true);
  assert.equal(avatar.isAvatarId('mia'), false);
  assert.equal(avatar.isAvatarId('nope'), false);
  assert.equal(avatar.isAvatarId(undefined), false);
});

console.log(`\n${passed} checks passed.`);

// Optional live probes.
const apiUrl = process.env.API_URL?.replace(/\/$/, '');
if (apiUrl) {
  console.log(`\nLive checks against ${apiUrl} (optional)`);
  for (const path of ['/products/filters', '/offers/live', '/products?limit=1', '/avatars']) {
    try {
      const res = await fetch(`${apiUrl}${path}`, {
        signal: AbortSignal.timeout(5000),
      });
      const body = await res.json().catch(() => null);
      console.log(`  ${path} -> ${res.status} ${JSON.stringify(body).slice(0, 160)}`);
      assert.equal(res.status, 200, `${path} should return 200`);
    } catch (err) {
      console.log(`  ${path} skipped (${err instanceof Error ? err.message : err})`);
    }
  }
} else {
  console.log('Set API_URL=http://localhost:3000 for optional live endpoint checks.');
}
