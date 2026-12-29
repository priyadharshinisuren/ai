// Pure-logic smoke test for pre-recorded avatar video + Nuance config.
// Run after API build: node scripts/prerecorded-smoke-test.mjs
import assert from 'node:assert/strict';
import {
  TARGET_DURATION_SECONDS,
  avatarProviderFromEnv,
  build10MinuteScript,
  buildNuanceSystemPrompt,
  normalizeChapters,
  nuanceConfigured,
  providerStatus,
} from '../apps/api/dist/modules/avatar-videos/avatar-videos.util.js';

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log('ok -', name); };

const products = [
  { id: 'p1', title: 'Twinkle Pendant Necklace', description: 'Gold-plated pendant.', pricePaise: 299900, compareAtPaise: 999900, stock: 12 },
  { id: 'p2', title: 'Wireless Earbuds', description: 'ENC calls.', pricePaise: 149900, compareAtPaise: 499900, stock: 58 },
];

check('target duration is 10 minutes', () => {
  assert.equal(TARGET_DURATION_SECONDS, 600);
});

check('script covers 0:00-10:00 with all segments', () => {
  const script = build10MinuteScript(products, 'LIVE10');
  assert.equal(script[0].startSeconds, 0);
  assert.equal(script[script.length - 1].endSeconds, 600);
  const titles = script.map((s) => s.title).join(' | ');
  for (const part of ['Hook', 'explanation', 'Demo', 'Offer', 'Q&A', 'Auction', 'Closing']) {
    assert.ok(titles.includes(part), `missing ${part}`);
  }
  assert.ok(script.some((s) => s.script.includes('LIVE10')));
  assert.ok(script.some((s) => s.productId === 'p2'));
});

check('script grounded in product facts only', () => {
  const script = build10MinuteScript(products, 'LIVE10');
  const text = script.map((s) => s.script).join(' ');
  assert.ok(text.includes('Twinkle Pendant Necklace'));
  assert.ok(text.includes('₹2,999'));
});

check('chapters normalized, sorted, clamped', () => {
  const chapters = normalizeChapters([
    { startSeconds: 120, title: 'Product 1', productId: 'p1' },
    { startSeconds: -5, title: 'Intro' },
    { startSeconds: 99999, title: 'Too late' },
    { startSeconds: 60, title: '  ' },
  ], 600);
  assert.equal(chapters[0].startSeconds, 0);
  assert.equal(chapters[1].startSeconds, 120);
  assert.ok(chapters.every((c) => c.startSeconds < 600));
});

check('provider config: portrait default, nuance needs key', () => {
  assert.equal(avatarProviderFromEnv({}), 'portrait');
  assert.equal(avatarProviderFromEnv({ AVATAR_PROVIDER: 'nuance' }), 'nuance');
  assert.equal(nuanceConfigured({ AVATAR_PROVIDER: 'nuance' }), false);
  assert.equal(nuanceConfigured({ AVATAR_PROVIDER: 'nuance', NUANCE_LABS_API_KEY: 'nk_test' }), true);
  assert.equal(nuanceConfigured({ AVATAR_PROVIDER: 'nuance', NUANCE_API_KEY: 'nk_test' }), true);
  const status = providerStatus({ AVATAR_PROVIDER: 'nuance' });
  assert.equal(status.configured, false);
  assert.equal(status.fallback, 'portrait');
  assert.equal(status.personaId, 'mira');
});

check('nuance prompt grounded + English + length-safe', () => {
  const prompt = buildNuanceSystemPrompt({ shopName: 'glow.lab', products, offerCode: 'LIVE10' });
  assert.ok(prompt.includes('glow.lab'));
  assert.ok(prompt.includes('Twinkle Pendant Necklace'));
  assert.ok(prompt.includes('Never invent'));
  assert.ok(prompt.length <= 19000);
});

console.log(`\nprerecorded smoke: ${passed}/6 passed`);
