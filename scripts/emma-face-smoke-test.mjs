// Emma face animation smoke test (pure logic, no device rendering).
// Compile first: npx tsc apps/mobile/src/lib/emmaFace.ts
//   apps/mobile/src/lib/avatarLive.ts --module nodenext
//   --target es2022 --outDir /tmp/emma-face-test --skipLibCheck
// Then: EMMA_FACE_DIR=/tmp/emma-face-test node scripts/emma-face-smoke-test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.env.EMMA_FACE_DIR || '/tmp/emma-face-test';
const mod = await import(pathToFileURL(path.join(dir, 'lib/emmaFace.js')).href);
const {
  EMMA_LANDMARKS,
  coverRect,
  landmarkPoint,
  visemeForSpeech,
  mouthShape,
  expressionForChapter,
  expressionPose,
  emmaLipCadence,
  expressionForSentence,
} = mod;

let passed = 0;
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log('ok -', name);
};

check('cover rect maps Emma lips onto phone screen', () => {
  // Tall phone 390x844, portrait 800x1000 cover-cropped.
  const rect = coverRect(390, 844);
  const lips = landmarkPoint(rect, EMMA_LANDMARKS.mouth);
  assert.ok(lips.x > 150 && lips.x < 230, `lips x ${lips.x}`);
  assert.ok(lips.y > 320 && lips.y < 375, `lips y ${lips.y}`);
  // Square frame: lips near centre, upper-middle.
  const sq = coverRect(400, 400);
  const sqLips = landmarkPoint(sq, EMMA_LANDMARKS.mouth);
  assert.ok(Math.abs(sqLips.x - 200) < 25);
  assert.ok(sqLips.y > 140 && sqLips.y < 180);
});

check('visemes follow spoken word and silence closes mouth', () => {
  assert.equal(visemeForSpeech('mama', 0.4, 0.85, true), 'closed');
  assert.equal(visemeForSpeech('wow', 0.62, 0.55, true), 'round');
  assert.equal(visemeForSpeech('see', 0.95, 1.1, true), 'smile');
  assert.equal(visemeForSpeech('amazing', 0.95, 1.1, true), 'open');
  assert.equal(visemeForSpeech('hello', 0.42, 0.85, true), 'small');
  assert.equal(visemeForSpeech('hello', 0.95, 1.1, false), 'closed');
  assert.equal(visemeForSpeech('', 0.1, 0.85, true), 'closed');
});

check('mouth shapes open, pucker and smile distinctly', () => {
  assert.ok(mouthShape('open', 0.95).scaleY > mouthShape('small', 0.42).scaleY);
  assert.ok(mouthShape('round', 0.62).scaleX < mouthShape('smile', 0.95).scaleX);
  assert.equal(mouthShape('closed', 0).tongue, 0);
  assert.ok(mouthShape('smile', 0.95).teeth > mouthShape('round', 0.62).teeth);
});

check('expressions follow chapter sentiment', () => {
  assert.equal(expressionForChapter('Hook', 'Hi everyone!', true), 'happy');
  assert.equal(expressionForChapter('Product demo', 'Watch this', true), 'excited');
  assert.equal(expressionForChapter('Q&A pause', 'Ask me anything', true), 'thinking');
  assert.equal(expressionForChapter('Live auction', 'Place your bid', true), 'excited');
  assert.equal(expressionForChapter('Offer', 'Wow, amazing discount!', true), 'surprised');
  assert.equal(expressionForChapter('Closing', 'Thank you, bye!', true), 'happy');
  assert.equal(expressionForChapter('Product explanation', 'Details', false), 'idle');
});

check('expression poses move brows and cheeks', () => {
  assert.ok(expressionPose('surprised').browLift < expressionPose('idle').browLift);
  assert.ok(expressionPose('excited').cheekOpacity > expressionPose('thinking').cheekOpacity);
  assert.notEqual(
    expressionPose('thinking').browTiltLeft,
    expressionPose('thinking').browTiltRight,
  );
});

check('self-driven cadence moves lips without TTS callbacks', () => {
  const seq = Array.from({length:10},(_,i)=>emmaLipCadence(i,'hello'));
  assert.ok(seq.some(x=>x.viseme==='closed' && x.level<0.2));
  assert.ok(seq.some(x=>x.viseme==='open' && x.level>0.9));
  assert.ok(seq.some(x=>x.viseme==='round' && x.width<0.6));
  assert.ok(seq.some(x=>x.viseme==='smile' && x.width>1.1));
  assert.equal(emmaLipCadence(0,'mama').viseme,'closed');
});

check('expression changes sentence by sentence', () => {
  assert.equal(expressionForSentence('Hook','Wow amazing price!',0,true),'surprised');
  assert.equal(expressionForSentence('Demo','Watch how it works',1,true),'excited');
  assert.equal(expressionForSentence('Q&A','What about delivery?',2,true),'thinking');
  assert.notEqual(expressionForSentence('Hook','Clear details here',0,true), expressionForSentence('Hook','Clear details here',1,true));
});

console.log(`\nemma face smoke: ${passed}/7 passed`);
