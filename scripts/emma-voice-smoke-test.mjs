// Emma voiceover smoke test (pure logic, no device TTS).
// Compile first: npx tsc apps/mobile/src/lib/emmaVoiceover.ts
//   apps/mobile/src/types.ts --module nodenext --target es2022
//   --outDir /tmp/emma-voice-test --skipLibCheck
// Then: EMMA_VOICE_DIR=/tmp/emma-voice-test node scripts/emma-voice-smoke-test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.env.EMMA_VOICE_DIR || '/tmp/emma-voice-test';
const mod = await import(
  pathToFileURL(path.join(dir, 'lib/emmaVoiceover.js')).href
);
const { chapterVoiceoverLines, shouldUseEmmaTts } = mod;

let passed = 0;
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log('ok -', name);
};

const product = {
  id: 'p1',
  title: 'Twinkle Pendant Necklace',
  description: 'Gold-plated pendant with crystal.',
  pricePaise: 299900,
  compareAtPaise: 999900,
  stock: 12,
};
const chapter = {
  startSeconds: 40,
  title: 'Product explanation',
  productId: 'p1',
  script: "Hi everyone, I'm Emma! Let me explain this necklace for you.",
};

check('TTS only for preview, never over real MP4', () => {
  const base = { playing: true, audioUnlocked: true, isActive: true };
  assert.equal(shouldUseEmmaTts({ ...base, hasRealVideo: false }), true);
  assert.equal(shouldUseEmmaTts({ ...base, hasRealVideo: true }), false);
  assert.equal(
    shouldUseEmmaTts({ ...base, hasRealVideo: false, audioUnlocked: false }),
    false,
  );
  assert.equal(
    shouldUseEmmaTts({ ...base, hasRealVideo: false, isActive: false }),
    false,
  );
  assert.equal(
    shouldUseEmmaTts({ ...base, hasRealVideo: false, playing: false }),
    false,
  );
});

check('voiceover starts with chapter script and fills chapter time', () => {
  const lines = chapterVoiceoverLines(chapter, product, 160);
  assert.ok(lines[0].includes("I'm Emma"));
  const words = lines.join(' ').split(/\s+/).filter(Boolean).length;
  // 120s chapter at ~125 wpm = ~250 words of speech.
  assert.ok(words >= 220, `expected >=220 words, got ${words}`);
  const text = lines.join(' ');
  assert.ok(text.includes('Twinkle Pendant Necklace'));
  assert.ok(text.includes('₹2,999'));
});

check('short closing chapter still speaks', () => {
  const lines = chapterVoiceoverLines(
    { startSeconds: 580, title: 'Closing', script: 'Thank you for watching!' },
    product,
    600,
  );
  assert.ok(lines.join(' ').includes('Thank you'));
  assert.ok(lines.length >= 2);
});

console.log(`\nemma voice smoke: ${passed}/3 passed`);
