import { decide, parseCsv, passesNeeded, withMore } from './model.js';
import { announce, copy, el, field, mover, remember, svg, toast } from './controls.js';

const SAMPLE = {
  segments: [{ name: 'English', n: 400, k: 372 }, { name: 'Hindi', n: 250, k: 215 }, { name: 'Hinglish', n: 150, k: 108 }],
  judge: { good: 120, goodPassed: 114, bad: 80, badFailed: 60 }, minimum: 85, severe: 0,
};
const TONE = { clears: '#2fd6a0', unsure: '#ffc23d', below: '#ff7b6e', unknown: '#9fb3bc' };
const INK = { clears: '#007a5a', unsure: '#ffb81c', below: '#c8202f', unknown: '#9fb3bc' };
const RESULT = { clears: 'Clears the bar', below: 'Misses the bar', unsure: 'Not clear yet', unknown: 'Unknown' };
const $ = (id) => document.getElementById(id);
const clone = (o) => JSON.parse(JSON.stringify(o));
const pct = (x) => `${Math.round(x * 100)}%`;
const names = (rows) => new Intl.ListFormat('en').format(rows.map((r) => r.name || 'Unnamed group'));
let state = fromHash() ?? valid(remember.get('launch-gate')) ?? clone(SAMPLE);
let more = { answers: 1, labels: 1 }, note = '';

function valid(s) { try { return s.segments.length && s.segments.every((x) => Number.isFinite(x.n) && Number.isFinite(x.k)) && Number.isFinite(s.minimum) && Number.isFinite(s.judge.good) ? s : null; } catch { return null; } }
function fromHash() {
  try {
    const o = JSON.parse(decodeURIComponent(location.hash.slice(1)));
    const num = (v) => { if (!Number.isFinite(v)) throw 0; return v; };
    return {
      segments: o.s.slice(0, 12).map(([name, n, k]) => ({ name: String(name).slice(0, 40), n: num(n), k: num(k) })),
      judge: { good: num(o.j[0]), goodPassed: num(o.j[1]), bad: num(o.j[2]), badFailed: num(o.j[3]) },
      minimum: num(o.m), severe: num(o.x),
    };
  } catch { return null; }
}
const toHash = () => encodeURIComponent(JSON.stringify({
  s: state.segments.map((s) => [s.name, s.n, s.k]),
  j: [state.judge.good, state.judge.goodPassed, state.judge.bad, state.judge.badFailed], m: state.minimum, x: state.severe,
}));

function words(d) {
  const min = `${state.minimum}%`, o = d.overall;
  switch (d.verdict) {
    case 'ship': return ['Ship', 'go', `${d.rows.length > 1 ? 'Every user group is' : 'Quality is'} very likely above your ${min} bar.`];
    case 'ship-part': {
      const raw = o.raw * 100 >= state.minimum ? `The judge’s overall score is ${pct(o.raw)}, which looks like a pass. But ` : '';
      const below = d.notYet.filter((r) => r.status === 'below'), unsure = d.notYet.filter((r) => r.status === 'unsure');
      const rest = [below.length && `${names(below)} ${below.length > 1 ? 'miss' : 'misses'} your ${min} bar`, unsure.length && `${names(unsure)} could be on either side of it`].filter(Boolean).join(', and ');
      return [`Ship to ${names(d.shipTo)} only`, 'wait', `${raw}${raw ? rest : rest[0].toUpperCase() + rest.slice(1)}.`];
    }
    case 'collect': return ['Collect more evidence', 'wait', `True quality is probably between ${pct(o.low)} and ${pct(o.high)}, so you can’t yet say it meets your ${min} bar.`];
    case 'hold': return ['Hold', 'stop', `True quality is probably between ${pct(o.low)} and ${pct(o.high)}. Your bar is ${min}.`];
    case 'hold-severe': return ['Hold', 'stop', `${state.severe} severe ${state.severe === 1 ? 'failure needs' : 'failures need'} fixing first, whatever the average score says.`];
    default: return ['Fix the judge first', 'stop', 'It barely tells good answers from bad ones, so its scores can’t support a decision. Improve its instructions, then label a new batch.'];
  }
}


/* ---------- the road: one lane per group, one barrier each ---------- */
let dragging = false, from = 0.5, chart = null;
function layout(rows) {
  const narrow = innerWidth < 640, W = narrow ? 360 : 1176, lane = narrow ? 104 : 92, top = 44;
  return { narrow, W, lane, top, left: narrow ? 14 : 210, right: W - (narrow ? 92 : 170), H: top + lane * rows.length + 30 };
}
function buildRoad(rows) {
  const g = layout(rows), key = `${g.narrow}|${rows.map((r) => r.name).join('|')}`;
  if (chart?.key === key) return;
  const s = svg('svg', { viewBox: `0 0 ${g.W} ${g.H}`, role: 'img', 'aria-label': 'Quality range for each user group against your bar. The table further down has the same numbers.' });
  const ticks = svg('g'), lanes = rows.map((r, i) => {
    const y = g.top + g.lane * i, mid = y + (g.narrow ? 68 : 46), px = g.W - 16, py = y + g.lane - 16, len = g.narrow ? 56 : 92;
    if (i) s.append(svg('line', { x1: 0, x2: g.W, y1: y, y2: y, stroke: '#fff', 'stroke-opacity': 0.55, 'stroke-width': 3, 'stroke-dasharray': '26 20' }));
    const cut = g.narrow ? 22 : 17, name = (r.name || 'Unnamed').length > cut ? `${r.name.slice(0, cut - 1)}…` : r.name || 'Unnamed';
    s.append(svg('text', { x: g.narrow ? 14 : 0, y: g.narrow ? y + 32 : mid - 1, 'font-size': g.narrow ? 19 : 23, 'font-weight': 800 }, name));
    const state = svg('text', { x: g.narrow ? g.W - 14 : 0, y: g.narrow ? y + 32 : mid + 22, 'text-anchor': g.narrow ? 'end' : 'start', 'font-size': 15 });
    const range = svg('rect', { y: mid - 13, height: 26, rx: 13 }), raw = svg('circle', { cy: mid, r: 7, fill: '#22343d', stroke: '#fff', 'stroke-width': 3 }), point = svg('circle', { cy: mid, r: 9, fill: '#fff', stroke: '#22343d', 'stroke-width': 3 }), tip = svg('title');
    const hit = svg('g'); hit.append(tip, svg('rect', { x: g.left, y, width: g.right - g.left, height: g.lane, fill: 'transparent' }), range, raw, point);
    const arm = svg('g', { class: 'arm', style: `transform-origin:${px}px ${py}px` });
    arm.append(svg('rect', { x: px - len, y: py - 6, width: len, height: 12, rx: 3, fill: '#fff' }));
    for (let k = 0; k < len / 22 - 1; k++) arm.append(svg('rect', { x: px - len + 4 + k * 22, y: py - 6, width: 11, height: 12, fill: '#e0303f' }));
    const lamp = svg('circle', { cx: px, cy: py, r: 11, stroke: '#fff', 'stroke-width': 3 });
    s.append(state, hit, arm, svg('rect', { x: px - 7, y: py, width: 14, height: 16, fill: '#fff' }), lamp);
    return { state, range, raw, point, tip, arm, lamp };
  });
  const bar = svg('g', { class: 'grab' }), wide = svg('rect', { y: 0, width: 44, height: g.H - 26, fill: 'transparent' }), post = svg('line', { y1: 34, y2: g.H - 26, stroke: '#ffb81c', 'stroke-width': 5 }), tag = svg('rect', { y: 2, width: 122, height: 32, rx: 7, fill: '#ffb81c' }), label = svg('text', { y: 24, 'text-anchor': 'middle', 'font-size': 16, class: 'bar-label' });
  bar.append(wide, post, tag, label); s.append(ticks, bar);
  const move = (e) => {
    const box = s.getBoundingClientRect(), x = ((e.clientX - box.left) / box.width) * g.W;
    const v = Math.round((from + ((x - g.left) / (g.right - g.left)) * (1 - from)) * 100);
    state.minimum = Math.min(99, Math.max(Math.ceil(from * 100) + 1, v)); barField.set(state.minimum); update();
  };
  bar.addEventListener('pointerdown', (e) => { dragging = true; bar.setPointerCapture(e.pointerId); e.preventDefault(); });
  bar.addEventListener('pointermove', (e) => { if (dragging) move(e); });
  for (const n of ['pointerup', 'pointercancel']) bar.addEventListener(n, () => { dragging = false; update(); });
  $('chart').replaceChildren(s); chart = { key, g, lanes, ticks, bar: { wide, post, tag, label } };
}
const paint = (v) => {
  const { g, lanes, ticks, bar } = chart, [lo, min, ...q] = v, x = (n) => g.left + ((n - lo) / (1 - lo)) * (g.right - g.left);
  const marks = [], step = 1 - lo > 0.55 ? 0.2 : 0.1;
  for (let t = Math.ceil(lo * 10 - 0.001) / 10; t <= 1.0001; t += step) marks.push(svg('text', { x: x(t), y: g.H - 6, 'text-anchor': 'middle', 'font-size': 14 }, pct(t)));
  ticks.replaceChildren(...marks);
  lanes.forEach((l, i) => { const [low, high, point, raw] = q.slice(i * 4, i * 4 + 4); l.range.setAttribute('x', x(low)); l.range.setAttribute('width', Math.max(6, x(high) - x(low))); l.point.setAttribute('cx', x(point)); l.raw.setAttribute('cx', x(raw)); });
  const b = x(min), mid = Math.min(g.W - 61, Math.max(61, b));
  bar.wide.setAttribute('x', b - 22); bar.post.setAttribute('x1', b); bar.post.setAttribute('x2', b); bar.tag.setAttribute('x', mid - 61); bar.label.setAttribute('x', mid); bar.label.textContent = `Your bar ${Math.round(min * 100)}%`;
};
const moveRoad = mover(paint);
function drawRoad(d) {
  const fresh = !chart; buildRoad(d.rows);
  const ok = d.rows.filter((r) => r.est.ok);
  if (!dragging) from = Math.max(0, Math.floor((Math.min(state.minimum / 100, ...ok.flatMap((r) => [r.est.low, r.est.raw])) - 0.03) * 10) / 10);
  const held = ['hold-severe', 'fix-judge'].includes(d.verdict);
  d.rows.forEach((r, i) => {
    const l = chart.lanes[i], st = held ? 'below' : r.status, angle = { clears: 62, unsure: 20, below: 0, unknown: 0 }[st];
    l.arm.style.transform = `rotate(${angle}deg)`; l.lamp.setAttribute('fill', TONE[st]); l.range.setAttribute('fill', TONE[r.status]);
    l.state.textContent = held ? 'Held for everyone' : RESULT[r.status];
    for (const n of [l.range, l.raw, l.point]) n.style.display = r.est.ok ? '' : 'none';
    l.tip.textContent = r.est.ok ? `${r.name}: best estimate ${pct(r.est.point)}, likely ${pct(r.est.low)} to ${pct(r.est.high)}. The judge reported ${pct(r.est.raw)}.` : '';
  });
  moveRoad([from, state.minimum / 100, ...d.rows.flatMap((r) => (r.est.ok ? [r.est.low, r.est.high, r.est.point, r.est.raw] : [1, 1, 1, 1]))], dragging || fresh);
}

/* ---------- inputs ---------- */
const edited = () => update();
const barField = field({ label: 'Your bar: minimum good answers, %. Drag it on the road or here.', min: 50, max: 99, onInput: (v) => { state.minimum = v; edited(); } });
$('bar').append(barField.node);
const judgeFields = {
  good: field({ label: 'Answers people called good', min: 1, slider: false, onInput: (v) => { state.judge.good = v; if (v > 0) judgeFields.goodPassed.limit(v); edited(); } }),
  goodPassed: field({ label: 'Of those, the judge also passed', min: 0, max: 120, onInput: (v) => { state.judge.goodPassed = v; edited(); } }),
  bad: field({ label: 'Answers people called bad', min: 1, slider: false, onInput: (v) => { state.judge.bad = v; if (v > 0) judgeFields.badFailed.limit(v); edited(); } }),
  badFailed: field({ label: 'Of those, the judge also failed', min: 0, max: 80, onInput: (v) => { state.judge.badFailed = v; edited(); } }),
};
$('judge').append(...Object.values(judgeFields).map((f) => f.node));
const severeField = field({ label: 'Severe failures found', hint: 'Harmful, not just wrong. One is enough to hold the launch.', min: 0, slider: false, onInput: (v) => { state.severe = v; edited(); } });
$('severe').append(severeField.node);
const moreFields = { answers: field({ label: 'Times as many answers scored', min: 1, max: 10, step: 0.5, onInput: (v) => { more.answers = v >= 1 ? Math.min(v, 1000) : 1; update(); } }), labels: field({ label: 'Times as many answers labelled by people', min: 1, max: 10, step: 0.5, onInput: (v) => { more.labels = v >= 1 ? Math.min(v, 1000) : 1; update(); } }) };
$('more').append(moreFields.answers.node, moreFields.labels.node);
let segFields = [];

function fill() {
  segFields = [];
  $('segments').replaceChildren(...state.segments.map((s, i) => {
    const name = el('input', { type: 'text', maxlength: 40 }), n = el('input', { type: 'number', min: 1, inputmode: 'numeric' }); name.value = s.name; n.value = s.n;
    const k = field({ label: 'Passed by the judge', min: 0, max: Math.max(1, s.n), onInput: (v) => { s.k = v; edited(); } }); k.set(s.k);
    name.oninput = () => { s.name = name.value; edited(); }; n.oninput = () => { s.n = n.value === '' ? NaN : Number(n.value); if (s.n > 0) k.limit(s.n); edited(); };
    const x = el('button', { type: 'button', class: 'x', 'aria-label': `Remove ${s.name || 'group'}`, onclick: () => { state.segments.splice(i, 1); fill(); edited(); } }, '×'); x.disabled = state.segments.length === 1;
    segFields.push({ n, k: k.input });
    return el('div', { class: 'seg' }, el('label', {}, 'User group', name), el('label', {}, 'Answers', n), k.node, x);
  }));
  const j = state.judge; judgeFields.good.set(j.good); judgeFields.bad.set(j.bad); judgeFields.goodPassed.limit(j.good); judgeFields.badFailed.limit(j.bad); judgeFields.goodPassed.set(j.goodPassed); judgeFields.badFailed.set(j.badFailed);
  barField.set(state.minimum); severeField.set(state.severe);
}
function check() {
  document.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
  const bad = (input, msg) => { input.setAttribute('aria-invalid', 'true'); return msg; };
  const whole = (v) => Number.isInteger(v) && v >= 0, max = 1e6;
  for (const [i, s] of state.segments.entries()) {
    const who = s.name || `group ${i + 1}`;
    if (!whole(s.n) || s.n < 1 || s.n > max) return bad(segFields[i].n, `Enter how many answers were scored for ${who}, as a whole number up to 1,000,000.`);
    if (!whole(s.k) || s.k > s.n) return bad(segFields[i].k, `Passed answers for ${who} should be between 0 and ${s.n}.`);
  }
  const j = state.judge, f = judgeFields;
  if (!whole(j.good) || j.good < 1 || j.good > max) return bad(f.good.input, 'Enter at least one answer that people called good.');
  if (!whole(j.goodPassed) || j.goodPassed > j.good) return bad(f.goodPassed.input, `Good answers the judge also passed should be between 0 and ${j.good}.`);
  if (!whole(j.bad) || j.bad < 1 || j.bad > max) return bad(f.bad.input, 'Enter at least one answer that people called bad.');
  if (!whole(j.badFailed) || j.badFailed > j.bad) return bad(f.badFailed.input, `Bad answers the judge also failed should be between 0 and ${j.bad}.`);
  if (!(state.minimum >= 1 && state.minimum <= 99)) return bad(barField.input, 'Set your bar between 1% and 99%.');
  if (!whole(state.severe)) return bad(severeField.input, 'Severe failures should be 0 or more.');
  return '';
}

/* ---------- everything that follows from the numbers ---------- */
function drawTake(d) {
  $('take').replaceChildren(...d.rows.map((r) => {
    const who = r.name || 'Unnamed group'; let text;
    if (!r.est.ok) text = 'Can’t be judged until the AI judge improves.';
    else if (r.status === 'clears') text = `Clears any bar up to ${Math.floor(r.est.low * 100)}%.`;
    else { const k = r.n <= 20000 ? passesNeeded(r.n, state.judge, state.minimum / 100) : undefined;
      text = k === undefined ? 'Raise its pass rate to clear the bar.' : k === null ? `Even a perfect score on ${r.n} answers wouldn’t be enough evidence. Score or label more.` : `Needs ${k} of ${r.n} answers to pass. It has ${r.k}.`; }
    return el('li', { style: `--c:${INK[r.status]}` }, el('b', {}, who), text);
  }));
}
function drawTable(d) {
  const line = (tag, cells) => el('tr', {}, ...cells.map((c) => el(tag, {}, c)));
  const row = (name, e, st) => line('td', [name, pct(e.raw), e.ok ? pct(e.point) : 'n/a', e.ok ? `${pct(e.low)} to ${pct(e.high)}` : 'n/a', RESULT[st]]);
  $('table').replaceChildren(line('th', ['User group', 'Judge said', 'Corrected', 'Likely range', 'Result']), ...d.rows.map((r) => row(r.name || 'Unnamed', r.est, r.status)), ...(d.rows.length > 1 ? [row('Everyone', d.overall, d.overallStatus)] : []));
}
function update() {
  const error = check(); $('error').textContent = error && `${error} Until then, you’re seeing the result for your last complete numbers.`;
  $('copy').disabled = $('link').disabled = !!error; if (error) return;
  const input = { segments: state.segments, judge: state.judge, minimum: state.minimum / 100, severe: state.severe }, d = decide(input), [title, tone, why] = words(d);
  $('stage').dataset.tone = tone; if ($('verdict').textContent !== title) $('verdict').textContent = title; if ($('why').textContent !== why) $('why').textContent = why;
  const same = JSON.stringify(state) === JSON.stringify(SAMPLE);
  $('sample').textContent = same ? 'Sample: a homework helper that answers in three languages. Numbers invented.' : `Checked against a bar of ${state.minimum}%`;
  if (!dragging) { remember.set('launch-gate', same ? null : state); if (location.hash) history.replaceState(null, '', location.pathname); }
  announce(`${title}. ${why}`); drawRoad(d); drawTake(d); drawTable(d);
  const big = decide(withMore(input, more.answers, more.labels)), half = (e) => ((e.high - e.low) * 50).toFixed(1), [then] = words(big);
  $('more-text').textContent = !d.overall.ok ? 'More answers won’t help until the judge improves.' : more.answers === 1 && more.labels === 1 ? `The overall range is plus or minus ${half(d.overall)} points now. Drag to see what more would buy you.` : `Plus or minus ${half(big.overall)} points instead of ${half(d.overall)}. If the rates hold, the decision would ${then === title ? 'still be' : 'become'} “${then}”.`;
  const [best] = d.next; $('next').textContent = best ? `Best value next: ${best.label}.` : '';
  note = [`Launch decision: ${title}`, why, '', `Bar: at least ${state.minimum}% good answers, no severe failures (${state.severe} found)`,
    ...d.rows.filter((r) => r.est.ok).map((r) => `${r.name || 'Unnamed'}: ${pct(r.est.point)} estimated, likely ${pct(r.est.low)} to ${pct(r.est.high)} (judge said ${pct(r.est.raw)}, ${r.n} answers)`),
    `Judge check: ${state.judge.good + state.judge.bad} answers labelled by people`, best ? `Best next evidence: ${best.label}` : ''].join('\n').trim();
}

$('own').onclick = () => { $('groups').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); $('segments').querySelector('input').focus({ preventScroll: true }); };
$('add').onclick = () => { if (state.segments.length >= 12) return toast('12 groups is the most this page can show.'); state.segments.push({ name: `Group ${state.segments.length + 1}`, n: 100, k: 85 }); fill(); update(); };
$('reset').onclick = () => { state = clone(SAMPLE); fill(); update(); toast('Reset to sample'); };
$('copy').onclick = () => copy(note, 'Decision note copied');
$('link').onclick = () => copy(`${location.origin}${location.pathname}#${toHash()}`, 'Link copied. Anyone with it can see these numbers.');
$('template').onclick = () => { const a = el('a', { href: URL.createObjectURL(new Blob(['segment,judge,human\nEnglish,pass,\nHindi,fail,\nEnglish,pass,pass\nHindi,pass,fail\n'], { type: 'text/csv' })), download: 'launch-gate-template.csv' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast('One row per answer. Leave “human” blank where nobody checked.'); };
$('csv').onchange = async ({ target }) => {
  const f = target.files[0]; if (!f) return;
  try { const r = parseCsv(await f.text()); if (r.segments.length > 12) throw new Error(`This file has ${r.segments.length} groups. The most this page can show is 12.`); Object.assign(state, r); fill(); update(); toast(`Loaded ${f.name}`); } catch (e) { $('error').textContent = e.message; }
  target.value = '';
};
let w = innerWidth; addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; update(); } });
moreFields.answers.set(1); moreFields.labels.set(1); fill(); update();
