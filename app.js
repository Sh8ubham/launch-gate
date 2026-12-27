import { decide, parseCsv } from './model.js';

const SAMPLE = {
  segments: [{ name: 'English', n: 400, k: 372 }, { name: 'Hindi', n: 250, k: 215 }, { name: 'Hinglish', n: 150, k: 108 }],
  judge: { good: 120, goodPassed: 114, bad: 80, badFailed: 60 }, minimum: 85, severe: 0,
};
const $ = (id) => document.getElementById(id);
const form = $('form');
const clone = (o) => JSON.parse(JSON.stringify(o));
const pct = (x) => `${Math.round(x * 100)}%`;
const names = (rows) => new Intl.ListFormat('en').format(rows.map((r) => r.name));
let state = fromHash() ?? clone(SAMPLE);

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

function el(tag, attrs = {}, text) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  return n;
}
function svg(tag, attrs = {}, text) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  return n;
}

function drawForm() {
  $('segments').replaceChildren(...state.segments.map((s, i) => {
    const row = el('div', { class: 'seg' });
    [['name', 'User group', 'text'], ['n', 'Answers', 'number'], ['k', 'Passed', 'number']].forEach(([key, label, type]) => {
      const l = el('label', {}, label), input = el('input', { type, 'data-seg': i, 'data-key': key });
      if (type === 'number') input.min = 0; else input.maxLength = 40;
      input.value = s[key]; l.append(input); row.append(l);
    });
    const b = el('button', { type: 'button', 'aria-label': `Remove ${s.name || 'group'}` }, '×');
    b.disabled = state.segments.length === 1;
    b.onclick = () => { state.segments.splice(i, 1); drawForm(); update(); };
    row.append(b);
    return row;
  }));
  for (const k of ['good', 'goodPassed', 'bad', 'badFailed']) form.elements[k].value = state.judge[k];
  form.elements.minimum.value = state.minimum;
  form.elements.severe.value = state.severe;
}

function check() {
  form.querySelectorAll('input').forEach((i) => i.removeAttribute('aria-invalid'));
  const bad = (input, msg) => { input?.setAttribute('aria-invalid', 'true'); return msg; };
  const seg = (i, k) => form.querySelector(`[data-seg="${i}"][data-key="${k}"]`);
  const whole = (v) => Number.isInteger(v) && v >= 0;
  for (const [i, s] of state.segments.entries()) {
    const who = s.name || `group ${i + 1}`;
    if (!whole(s.n) || s.n < 1) return bad(seg(i, 'n'), `Enter how many answers were scored for ${who}.`);
    if (!whole(s.k) || s.k > s.n) return bad(seg(i, 'k'), `Passed answers for ${who} should be between 0 and ${s.n}.`);
  }
  const j = state.judge, f = form.elements;
  if (!whole(j.good) || j.good < 1) return bad(f.good, 'Enter at least one answer that people said was good.');
  if (!whole(j.goodPassed) || j.goodPassed > j.good) return bad(f.goodPassed, `"Judge also passed" should be between 0 and ${j.good}.`);
  if (!whole(j.bad) || j.bad < 1) return bad(f.bad, 'Enter at least one answer that people said was bad.');
  if (!whole(j.badFailed) || j.badFailed > j.bad) return bad(f.badFailed, `"Judge also failed" should be between 0 and ${j.bad}.`);
  if (!(state.minimum >= 1 && state.minimum <= 99)) return bad(f.minimum, 'Set the minimum between 1% and 99%.');
  if (!whole(state.severe)) return bad(f.severe, 'Severe failures should be 0 or more.');
  return '';
}

function words(d) {
  const min = `${state.minimum}%`, o = d.overall;
  switch (d.verdict) {
    case 'ship': return ['Ship', '--go', `${d.rows.length > 1 ? 'Every user group is' : 'Quality is'} very likely above your ${min} bar.`];
    case 'ship-part': {
      const raw = o.raw * 100 >= state.minimum ? `The judge’s overall score is ${pct(o.raw)}, which looks like a pass. But ` : '';
      const below = d.notYet.filter((r) => r.status === 'below'), unsure = d.notYet.filter((r) => r.status === 'unsure');
      const rest = [below.length && `${names(below)} ${below.length > 1 ? 'miss' : 'misses'} your ${min} bar`, unsure.length && `${names(unsure)} could be on either side of it`].filter(Boolean).join(', and ');
      return [`Ship to ${names(d.shipTo)} only`, '--wait', `${raw}${raw ? rest : rest[0].toUpperCase() + rest.slice(1)}.`];
    }
    case 'collect': return ['Collect more evidence', '--wait', `True quality is probably between ${pct(o.low)} and ${pct(o.high)}, so you can’t yet say it meets your ${min} bar.`];
    case 'hold': return ['Hold', '--stop', `True quality is probably between ${pct(o.low)} and ${pct(o.high)}. Your bar is ${min}.`];
    case 'hold-severe': return ['Hold', '--stop', `${state.severe} severe ${state.severe === 1 ? 'failure needs' : 'failures need'} fixing first, whatever the average score says.`];
    default: return ['Fix the judge first', '--stop', 'It barely tells good answers from bad ones, so its scores can’t support a decision. Improve its instructions, then label a new batch.'];
  }
}

function drawChart(d) {
  const narrow = $('chart').clientWidth < 480;
  const W = narrow ? 360 : 680, left = narrow ? 82 : 120, right = W - 14, rowH = 58, top = 34, H = top + rowH * d.rows.length + 26;
  const ests = d.rows.filter((r) => r.est.ok);
  const lowest = Math.min(state.minimum / 100, ...ests.flatMap((r) => [r.est.low, r.est.raw]));
  const from = Math.max(0, Math.floor((lowest - 0.03) * 10) / 10);
  const x = (v) => left + ((v - from) / (1 - from)) * (right - left);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Quality range for each user group against your minimum. The table below has the same numbers.' });
  const step = 1 - from > 0.5 ? 0.2 : 0.1;
  for (let v = from; v <= 1.0001; v += step) {
    s.append(svg('line', { x1: x(v), x2: x(v), y1: top, y2: H - 26, stroke: '#d3dce2' }));
    s.append(svg('text', { x: x(v), y: H - 6, 'text-anchor': 'middle', 'font-size': 13, class: 'muted' }, pct(v)));
  }
  const colour = { clears: '#2f9379', unsure: '#c98a2b', below: '#c9544e' };
  d.rows.forEach((r, i) => {
    const y = top + rowH * i + rowH / 2, e = r.est;
    const name = r.name.length > (narrow ? 10 : 15) ? `${r.name.slice(0, narrow ? 9 : 14)}…` : r.name;
    s.append(svg('text', { x: 0, y: y + 5, 'font-size': 15, 'font-weight': 600 }, name));
    if (!e.ok) return;
    const g = svg('g');
    g.append(svg('title', {}, `${r.name}: best estimate ${pct(e.point)}, likely ${pct(e.low)} to ${pct(e.high)}. Judge reported ${pct(e.raw)}.`));
    g.append(svg('rect', { x: x(from), y: y - rowH / 2, width: right - left, height: rowH, fill: 'transparent' }));
    g.append(svg('rect', { x: x(e.low), y: y - 8, width: Math.max(4, x(e.high) - x(e.low)), height: 16, rx: 8, fill: colour[r.status] }));
    g.append(svg('circle', { cx: x(e.raw), cy: y, r: 6, fill: '#fff', stroke: '#16232e', 'stroke-width': 2 }));
    g.append(svg('circle', { cx: x(e.point), cy: y, r: 6, fill: '#16232e', stroke: '#edf2f5', 'stroke-width': 2 }));
    s.append(g);
  });
  const g = x(state.minimum / 100);
  s.append(svg('line', { x1: g, x2: g, y1: top - 8, y2: H - 26, stroke: '#16232e', 'stroke-width': 3 }));
  s.append(svg('text', { x: Math.min(Math.max(g, left + 50), right - 50), y: 16, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 600 }, `Your bar, ${state.minimum}%`));
  $('chart').replaceChildren(s);
}

function drawTable(d) {
  const label = { clears: 'Clears the bar', below: 'Misses the bar', unsure: 'Not clear yet', unknown: 'Unknown' };
  const line = (tag, cells) => { const tr = el('tr'); cells.forEach((c) => tr.append(el(tag, {}, c))); return tr; };
  const row = (name, e, st) => line('td', [name, pct(e.raw), e.ok ? pct(e.point) : 'n/a', e.ok ? `${pct(e.low)} to ${pct(e.high)}` : 'n/a', label[st]]);
  $('table').replaceChildren(line('th', ['User group', 'Judge said', 'Corrected', 'Likely range', 'Result']),
    ...d.rows.map((r) => row(r.name || 'Unnamed', r.est, r.status)),
    ...(d.rows.length > 1 ? [row('Everyone', d.overall, d.overallStatus)] : []));
}

let note = '';
function update() {
  const error = check();
  $('error').textContent = error && `${error} Until then, the result shown is for your last valid numbers.`;
  $('copy').disabled = $('link').disabled = !!error;
  if (error) return;
  const d = decide({ segments: state.segments, judge: state.judge, minimum: state.minimum / 100, severe: state.severe });
  const [title, colour, why] = words(d);
  $('verdict').textContent = title;
  $('why').textContent = why;
  $('sign').style.setProperty('--sign', `var(${colour})`);
  $('sample').hidden = JSON.stringify(state) !== JSON.stringify(SAMPLE);
  drawChart(d); drawTable(d);
  const [best] = d.next;
  $('next-lead').textContent = best ? `The overall range is now plus or minus ${(best.now * 100).toFixed(1)} points. Here is what each batch would do, most useful first.` : 'More answers won’t help until the judge improves.';
  $('next').replaceChildren(...d.next.map((o) => el('li', {}, `${o.label}: plus or minus ${(o.half * 100).toFixed(1)} points`)));
  note = [`Launch decision: ${title}`, why, '', `Bar: at least ${state.minimum}% good answers, no severe failures (${state.severe} found)`,
    ...d.rows.filter((r) => r.est.ok).map((r) => `${r.name}: ${pct(r.est.point)} estimated, likely ${pct(r.est.low)} to ${pct(r.est.high)} (judge said ${pct(r.est.raw)}, ${r.n} answers)`),
    `Judge check: ${state.judge.good + state.judge.bad} answers labelled by people`, best ? `Best next evidence: ${best.label}` : ''].join('\n').trim();
}

let timer;
function toast(msg) { $('toast').textContent = msg; clearTimeout(timer); timer = setTimeout(() => { $('toast').textContent = ''; }, 4000); }
async function copy(text, done) { try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('Your browser blocked copying. Allow clipboard access and try again.'); } }

form.addEventListener('submit', (e) => e.preventDefault());
form.addEventListener('input', ({ target: t }) => {
  const v = t.type === 'number' ? (t.value === '' ? NaN : Number(t.value)) : t.value;
  if (t.dataset.key) state.segments[t.dataset.seg][t.dataset.key] = v;
  else if (t.name in state.judge) state.judge[t.name] = v;
  else state[t.name] = v;
  update();
});
$('add').onclick = () => {
  if (state.segments.length >= 12) return toast('12 groups is the most this page can show.');
  state.segments.push({ name: `Group ${state.segments.length + 1}`, n: 100, k: 85 }); drawForm(); update();
};
$('reset').onclick = () => { state = clone(SAMPLE); history.replaceState(null, '', location.pathname); drawForm(); update(); toast('Reset to sample'); };
$('copy').onclick = () => copy(note, 'Decision note copied');
$('link').onclick = () => { history.replaceState(null, '', `#${toHash()}`); copy(location.href, 'Link copied. Anyone with it can see these numbers.'); };
$('csv').onchange = async ({ target }) => {
  const f = target.files[0]; if (!f) return;
  try {
    const r = parseCsv(await f.text());
    if (r.segments.length > 12) throw new Error(`This file has ${r.segments.length} groups. The most this page can show is 12.`);
    Object.assign(state, r); drawForm(); update(); toast(`Loaded ${f.name}`);
  } catch (e) { $('error').textContent = e.message; }
  target.value = '';
};
let w = innerWidth;
addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; update(); } });
drawForm(); update();
