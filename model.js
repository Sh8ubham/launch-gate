// Launch Gate: decision logic. No DOM code here, so every rule can be tested.
// Interval method: Lee et al., "How to correctly report LLM-as-a-judge
// evaluations", arXiv 2511.21140.
export const Z = 1.96;
const clip = (x) => Math.min(1, Math.max(0, x));

// n: answers scored by the AI judge, k: how many it passed.
// good: answers humans called good, goodPassed: how many of those the judge passed.
// bad: answers humans called bad, badFailed: how many of those the judge failed.
export function estimate({ n, k, good, goodPassed, bad, badFailed }) {
  if (!(n > 0) || !(good > 0) || !(bad > 0)) return { ok: false, reason: 'missing' };
  const p = k / n;
  const z2 = Z * Z;
  const nT = n + z2;
  const pT = (k + z2 / 2) / nT;
  const q1 = (goodPassed + 1) / (good + 2);
  const q0 = (badFailed + 1) / (bad + 2);
  const j = q0 + q1 - 1;
  // Below this the judge barely separates good from bad and the correction explodes.
  if (j < 0.1) return { ok: false, reason: 'judge', raw: p };

  const rawJ = badFailed / bad + goodPassed / good - 1;
  const point = clip((p + badFailed / bad - 1) / rawJ);
  const t = (pT + q0 - 1) / j;
  const vGood = (q1 * (1 - q1)) / (good + 2);
  const vBad = (q0 * (1 - q0)) / (bad + 2);
  const shift = 2 * z2 * (-(1 - t) * vBad + t * vGood);
  const parts = {
    answers: (pT * (1 - pT)) / nT,
    good: t * t * vGood,
    bad: (1 - t) * (1 - t) * vBad,
  };
  const se = Math.sqrt(parts.answers + parts.good + parts.bad) / j;
  return {
    ok: true, raw: p, point,
    low: clip(t + shift - Z * se),
    high: clip(t + shift + Z * se),
    parts,
  };
}

export function status(e, minimum) {
  if (!e.ok) return 'unknown';
  if (e.low >= minimum) return 'clears';
  if (e.high < minimum) return 'below';
  return 'unsure';
}

// Which purchase of evidence narrows the range the most?
export function nextEvidence(total, judge) {
  const now = estimate({ ...total, ...judge });
  if (!now.ok) return [];
  const width = (e) => (e.ok ? (e.high - e.low) / 2 : Infinity);
  const grow = (o, a, b, add) => {
    const f = (o[a] + add) / o[a];
    return { ...o, [a]: o[a] + add, [b]: o[b] * f };
  };
  return [
    { id: 'answers', label: '100 more answers for the AI judge to score', half: width(estimate({ ...grow(total, 'n', 'k', 100), ...judge })) },
    { id: 'good', label: '100 more answers that people call good', half: width(estimate({ ...total, ...grow(judge, 'good', 'goodPassed', 100) })) },
    { id: 'bad', label: '100 more answers that people call bad', half: width(estimate({ ...total, ...grow(judge, 'bad', 'badFailed', 100) })) },
  ].map((o) => ({ ...o, now: width(now) })).sort((a, b) => a.half - b.half);
}

export function decide({ segments, judge, minimum, severe }) {
  const rows = segments.map((s) => {
    const e = estimate({ n: s.n, k: s.k, ...judge });
    return { ...s, est: e, status: status(e, minimum) };
  });
  const total = { n: segments.reduce((a, s) => a + s.n, 0), k: segments.reduce((a, s) => a + s.k, 0) };
  const overall = estimate({ ...total, ...judge });
  const out = { rows, total, overall, overallStatus: status(overall, minimum), next: nextEvidence(total, judge) };
  const by = (st) => rows.filter((r) => r.status === st);

  if (!overall.ok) return { ...out, verdict: overall.reason === 'judge' ? 'fix-judge' : 'missing' };
  if (severe > 0) return { ...out, verdict: 'hold-severe' };
  if (by('clears').length === rows.length) return { ...out, verdict: 'ship' };
  if (by('clears').length) return { ...out, verdict: 'ship-part', shipTo: by('clears'), notYet: rows.filter((r) => r.status !== 'clears') };
  if (by('below').length === rows.length || out.overallStatus === 'below') return { ...out, verdict: 'hold' };
  return { ...out, verdict: 'collect' };
}

// CSV with a header: segment, judge (pass/fail), human (pass/fail or blank).
// Rows with a human label measure the judge. Rows without one are the test set.
export function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error('Add a header row and at least one answer.');
  const cells = (l) => l.split(',').map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
  const head = cells(lines[0]).map((h) => h.toLowerCase());
  const [si, ji, hi] = ['segment', 'judge', 'human'].map((h) => head.indexOf(h));
  if (ji < 0 || hi < 0) throw new Error('The header needs "judge" and "human" columns. "segment" is optional.');
  const read = (v, row, col) => {
    if (/^(pass|1|true|yes)$/i.test(v)) return true;
    if (/^(fail|0|false|no)$/i.test(v)) return false;
    throw new Error(`Row ${row}: "${v}" in the ${col} column should be pass or fail.`);
  };
  const seg = new Map();
  const judge = { good: 0, goodPassed: 0, bad: 0, badFailed: 0 };
  lines.slice(1).forEach((l, i) => {
    const c = cells(l);
    const j = read(c[ji] ?? '', i + 2, 'judge');
    if (c[hi]) {
      if (read(c[hi], i + 2, 'human')) { judge.good++; if (j) judge.goodPassed++; }
      else { judge.bad++; if (!j) judge.badFailed++; }
    } else {
      const name = (si >= 0 && c[si]) || 'All answers';
      const s = seg.get(name) ?? { name, n: 0, k: 0 };
      s.n++; if (j) s.k++;
      seg.set(name, s);
    }
  });
  if (!seg.size) throw new Error('Every row has a human label. Leave "human" blank on the answers you want to estimate.');
  if (!judge.good || !judge.bad) throw new Error('Include some human-labelled good answers and some bad ones, so the judge can be checked.');
  return { segments: [...seg.values()], judge };
}

// Fewest passes, out of the same number of answers, that would put the whole range above the bar.
// Returns null when even a perfect score would not be enough evidence.
export function passesNeeded(n, judge, minimum) {
  for (let k = 0; k <= n; k++) if (status(estimate({ n, k, ...judge }), minimum) === 'clears') return k;
  return null;
}

// The same rates with more evidence behind them. Kept unrounded, since it is a projection.
export function withMore({ segments, judge, ...rest }, answers, labels) {
  return { ...rest, segments: segments.map((s) => ({ ...s, n: s.n * answers, k: s.k * answers })), judge: Object.fromEntries(Object.entries(judge).map(([k, v]) => [k, v * labels])) };
}
