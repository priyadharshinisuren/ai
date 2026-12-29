#!/usr/bin/env node
// Real-time live avatar smoke test — pure logic only, no server/DB.
// Compiles apps/mobile/src/lib/avatarLive.ts with the workspace
// TypeScript and asserts:
//   * speech chunking (sentences + long-sentence clause splits)
//   * lip-sync levels (vowels open, punctuation closed, round pucker)
//   * live-chat question detection (addressed questions only)
//   * unknown-answer detection + expression mapping
//   * reaction lines carry event facts (bid amount, offer code)
//   * speech throttle (questions always, routine bids spaced out)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tscCandidates = [
  join(root, 'node_modules', 'typescript', 'bin', 'tsc'),
  join(root, 'apps', 'mobile', 'node_modules', 'typescript', 'bin', 'tsc'),
];
const tsc = tscCandidates.find((p) => existsSync(p));
if (!tsc) {
  console.error('TypeScript not found — run npm install first.');
  process.exit(1);
}
const outDir = mkdtempSync(join(tmpdir(), 'shopon-avatar-live-'));
execFileSync(
  process.execPath,
  [
    tsc,
    join(root, 'apps', 'mobile', 'src', 'lib', 'avatarLive.ts'),
    '--outDir', outDir,
    '--module', 'commonjs',
    '--target', 'es2022',
    '--moduleResolution', 'node',
    '--skipLibCheck',
  ],
  { stdio: 'inherit' },
);
const live = require(join(outDir, 'lib', 'avatarLive.js'));

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${name}`);
}

const aria = {
  id: 'aria', name: 'Aria', label: 'Friendly Host',
  personality: '', description: '', greeting: "Hi there! I'm Aria!",
  voice: { pitch: 1.05, rate: 0.98 },
  colors: { primary: '#f4005f', secondary: '#ff8fab' }, accessory: '🎀',
};

console.log('Speech chunking');
check('splits sentences', () => {
  assert.deepEqual(
    live.splitSpeechChunks('Hello everyone! Today is a great day. Bid now?'),
    ['Hello everyone!', 'Today is a great day.', 'Bid now?'],
  );
});
check('splits long sentences at clauses', () => {
  const long =
    'These wireless earbuds come with deep bass, a pocketable charging case, ' +
    'crystal clear calls for your meetings, and a battery that easily lasts ' +
    'the whole day without any worry at all.';
  const chunks = live.splitSpeechChunks(long);
  assert.ok(chunks.length >= 2, `expected >=2 chunks, got ${chunks.length}`);
  assert.ok(chunks.every((c) => c.length <= 115));
});
check('empty text -> no chunks', () => {
  assert.deepEqual(live.splitSpeechChunks('   '), []);
});
check('duration estimate scales with rate', () => {
  assert.ok(live.estimateSpeechMs('one two three four five', 0.5) >
    live.estimateSpeechMs('one two three four five', 1));
});

console.log('Lip-sync');
check('vowels open wider than punctuation', () => {
  assert.ok(live.lipSyncLevel('a', 0) > live.lipSyncLevel('.', 0));
  assert.ok(live.lipSyncLevel('m', 0) > live.lipSyncLevel(' ', 0));
});
check('round vowels pucker narrower', () => {
  assert.ok(live.lipSyncWidth('o', 0) < live.lipSyncWidth('a', 0));
});

console.log('Question detection');
check('addressed question detected', () => {
  assert.equal(live.isQuestionForAvatar('@Aria price?', 'Aria'), true);
  assert.equal(live.isQuestionForAvatar('Aria, any offer?', 'Aria'), true);
  assert.equal(live.isQuestionForAvatar('avatar delivery details', 'Aria'), true);
});
check('plain chatter ignored', () => {
  assert.equal(live.isQuestionForAvatar('nice product!', 'Aria'), false);
  assert.equal(live.isQuestionForAvatar('bid bid bid', 'Aria'), false);
  assert.equal(live.isQuestionForAvatar('Aria is great', 'Aria'), false);
});
check('address stripped for Q&A', () => {
  assert.equal(live.stripAvatarAddress('@Aria price?', 'Aria'), 'price?');
});

console.log('Expressions');
check('unknown answer -> surprised, deal -> excited', () => {
  assert.equal(live.isUnknownAnswer("The seller hasn't specified that yet."), true);
  assert.equal(
    live.expressionForAnswer("The seller hasn't specified that yet."),
    'surprised',
  );
  assert.equal(live.expressionForAnswer('Use LIVE10 for 10% off!'), 'excited');
  assert.equal(live.expressionForAnswer('It costs ₹1,499.'), 'happy');
});

console.log('Reaction lines carry event facts');
check('bid reaction includes amount + leader', () => {
  const r = live.bidReaction(aria, { amountPaise: 90000, leaderName: 'arjun_22' });
  assert.match(r.text, /₹900/);
  assert.match(r.text, /arjun_22/);
  assert.equal(r.expression, 'excited');
});
check('outbid reaction is surprised', () => {
  const r = live.bidReaction(aria, { amountPaise: 100000, outbid: true });
  assert.match(r.text, /outbid/i);
  assert.equal(r.expression, 'surprised');
});
check('offer reaction includes code', () => {
  const r = live.offerReaction(aria, { code: 'LIVE10', title: '10% off' });
  assert.match(r.text, /LIVE10/);
});
check('ended reaction includes winner + price', () => {
  const r = live.endedReaction(aria, { winnerName: 'priya', finalPricePaise: 250000 });
  assert.match(r.text, /priya/);
  assert.match(r.text, /₹2,500/);
});

console.log('Speech throttle');
check('questions always speak', () => {
  assert.equal(
    live.shouldSpeakReaction({ priority: 3, nowMs: 1000, lastSpokenAtMs: 999, speaking: true }),
    true,
  );
});
check('routine bids spaced out + dropped while speaking', () => {
  assert.equal(
    live.shouldSpeakReaction({ priority: 1, nowMs: 5000, lastSpokenAtMs: 0, speaking: false }),
    false,
  );
  assert.equal(
    live.shouldSpeakReaction({ priority: 1, nowMs: 20000, lastSpokenAtMs: 0, speaking: true }),
    false,
  );
  assert.equal(
    live.shouldSpeakReaction({ priority: 1, nowMs: 20000, lastSpokenAtMs: 0, speaking: false }),
    true,
  );
});
check('big moments need only a short gap', () => {
  assert.equal(
    live.shouldSpeakReaction({ priority: 2, nowMs: 3000, lastSpokenAtMs: 0, speaking: true }),
    true,
  );
});

console.log(`\nAvatar live smoke: ${passed}/${passed} passed`);
