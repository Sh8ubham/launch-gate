import test from 'node:test';
import assert from 'node:assert/strict';
import { estimate, decide, parseCsv, nextEvidence } from './model.js';

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const judge = { good: 120, goodPassed: 114, bad: 80, badFailed: 60 };

test('correction recovers true quality from a biased judge', () => {
  // True quality 90%, judge right 90% of the time on both kinds: it reports 82%.
  const e = estimate({ n: 1000, k: 820, good: 100, goodPassed: 90, bad: 100, badFailed: 90 });
  near(e.raw, 0.82, 1e-9); near(e.point, 0.9, 1e-9);
  assert.ok(e.low < 0.9 && e.high > 0.9);
});

test('95% range covers the truth about 95% of the time', () => {
  let s = 7; // fixed seed so the test is repeatable
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const bin = (n, p) => { let c = 0; for (let i = 0; i < n; i++) if (rnd() < p) c++; return c; };
  for (const [truth, q1, q0, n, m] of [[0.85, 0.95, 0.75, 400, 100], [0.7, 0.9, 0.8, 300, 60]]) {
    let hit = 0; const runs = 3000;
    for (let i = 0; i < runs; i++) {
      const e = estimate({ n, k: bin(n, truth * q1 + (1 - truth) * (1 - q0)), good: m, goodPassed: bin(m, q1), bad: m, badFailed: bin(m, q0) });
      if (e.ok && e.low <= truth && truth <= e.high) hit++;
    }
    near(hit / runs, 0.95, 0.025);
  }
});

test('a judge no better than guessing is refused', () => {
  assert.equal(estimate({ n: 100, k: 80, good: 50, goodPassed: 40, bad: 50, badFailed: 10 }).reason, 'judge');
});

test('raw average clears the bar while one segment fails it', () => {
  const d = decide({ judge, minimum: 0.85, severe: 0, segments: [
    { name: 'English', n: 400, k: 372 }, { name: 'Hindi', n: 250, k: 215 }, { name: 'Hinglish', n: 150, k: 108 }] });
  assert.ok(d.overall.raw > 0.85);
  assert.deepEqual(d.rows.map((r) => r.status), ['clears', 'unsure', 'below']);
  assert.equal(d.verdict, 'ship-part');
});

test('one severe failure holds the launch whatever the score', () => {
  assert.equal(decide({ judge, minimum: 0.5, severe: 1, segments: [{ name: 'A', n: 500, k: 480 }] }).verdict, 'hold-severe');
});

test('ship, collect and hold', () => {
  const v = (n, k, minimum) => decide({ judge, minimum, severe: 0, segments: [{ name: 'A', n, k }] }).verdict;
  assert.equal(v(500, 480, 0.85), 'ship');
  assert.equal(v(60, 53, 0.9), 'collect');
  assert.equal(v(500, 300, 0.85), 'hold');
});

test('more evidence never widens the range', () => {
  for (const o of nextEvidence({ n: 300, k: 250 }, judge)) assert.ok(o.half <= o.now + 1e-9);
});

test('CSV splits human-labelled rows from the test set', () => {
  const r = parseCsv('segment,judge,human\nHindi,pass,\nHindi,fail,\nEnglish,pass,pass\nEnglish,fail,fail\n');
  assert.deepEqual(r.segments, [{ name: 'Hindi', n: 2, k: 1 }]);
  assert.deepEqual(r.judge, { good: 1, goodPassed: 1, bad: 1, badFailed: 1 });
  assert.throws(() => parseCsv('judge,human\nmaybe,\n'), /Row 2/);
});

import { passesNeeded, withMore, decide as decideAgain, estimate as est2, status as status2 } from './model.js';
const judge2 = { good: 120, goodPassed: 114, bad: 80, badFailed: 60 };
test('passesNeeded is the exact tipping point', () => {
  const k = passesNeeded(250, judge2, 0.85);
  assert.equal(status2(est2({ n: 250, k, ...judge2 }), 0.85), 'clears');
  assert.notEqual(status2(est2({ n: 250, k: k - 1, ...judge2 }), 0.85), 'clears');
  assert.equal(passesNeeded(5, judge2, 0.99), null);
});
test('more evidence at the same rates narrows the range and keeps the raw score', () => {
  const s = { segments: [{ name: 'a', n: 200, k: 180 }], judge: judge2, minimum: 0.85, severe: 0 };
  const a = decideAgain(s).overall, b = decideAgain(withMore(s, 5, 5)).overall;
  assert.ok(b.high - b.low < a.high - a.low); assert.ok(Math.abs(a.raw - b.raw) < 1e-12);
});
