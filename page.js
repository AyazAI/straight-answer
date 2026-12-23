'use strict';
const $ = id => document.getElementById(id);
document.head.appendChild(document.createElement('style')).textContent = FONTS;
const pageRule = document.head.appendChild(document.createElement('style'));
const { INK, RED, text } = Sheet, BLUE = '#1d8fe0';

const EXAMPLES = {
  penguins: { name: 'Weigh a penguin', target: 'body_mass_g', title: 'How heavy is this penguin?', answer: 'weight', unit: 'g', noun: 'penguins', start: [205, 1],
    use: ['flipper_length_mm', 'species'], names: { flipper_length_mm: 'flipper length, mm', species: 'kind of penguin' }, art: ART.penguin,
    about: '342 penguins measured near Palmer Station, Antarctica. Tick more clues to let it use the beak, the island or the sex.' },
  taxi: { name: 'Taxi ride', target: 'minutes', title: 'How long will this taxi ride take?', answer: 'minutes', unit: 'min', noun: 'rides',
    names: { miles: 'miles', hour: 'hour (0 to 23)', weekday: 'day' },
    about: '2,500 New York taxi rides from March 2019.' },
  diamonds: { name: 'Diamond', target: 'price', title: 'What does this diamond cost?', answer: 'price', prefix: '$', noun: 'diamonds', clues: 3,
    names: { carat: 'carats', clarity: 'clarity grade', color: 'color grade', cut: 'cut' },
    about: '4,000 diamonds with old prices, collected before 2009. Real prices have moved since.' },
  cars: { name: '1970s car', target: 'mpg', title: 'How far does this 1970s car go on a gallon?', answer: 'miles per gallon', unit: 'mpg', noun: 'cars',
    names: { weight: 'weight, pounds', model_year: 'model year, 19__', horsepower: 'horsepower' },
    about: '398 cars sold in the US, model years 1970 to 1982.' },
  tips: { name: 'Restaurant tip', target: 'tip_percent', title: 'How big a tip will this table leave?', answer: 'tip', unit: '%', noun: 'tables',
    names: { total_bill: 'bill, $', party_size: 'people at the table', sex: 'who pays', time: 'meal', day: 'day', smoker: 'smoker' },
    about: '244 tables served by one waiter. This one is here because it fails: the chart does no better than guessing the same tip every time, and says so.' }
};
const RISKY = /diagnos|disease|cancer|tumou?r|patient|symptom|diabet|stroke|cardi|cholest|glucose|insulin|medic|\bdos(e|age)|hire|hiring|applicant|candidate|resume|salary|loan|credit|mortgage|arrest|crime|recidiv|edible|poison|mushroom|suicid|blood|pregnan/i;
const UNITS = { mm: 'mm', cm: 'cm', m: 'm', km: 'km', g: 'g', kg: 'kg', lb: 'lb', lbs: 'lb', min: 'min', mins: 'min', minutes: 'min', hours: 'h', hrs: 'h', sec: 's', seconds: 's', days: 'days', years: 'years', mpg: 'mpg', kmh: 'km/h', mph: 'mph', c: '°C', f: '°F', kwh: 'kWh', percent: '%', pct: '%', usd: 'USD', pkr: 'PKR', eur: 'EUR', gbp: 'GBP' };

let S = null;       // the open table and settings
let doc = null;     // what is on the sheet
let view = null;    // its geometry
let tests = [];     // the hidden rows
let set = null;     // where the ruler lies: one value for each clue
let lazy = 0;       // the clue that moves when the answer is dragged
let truth = null;   // the real answer, when a hidden row is on show
let timer = 0;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, narrow = matchMedia('(max-width: 640px)');

// ---------- opening tables ----------

function openTable(raw, name, example) {
  try {
    const table = Brain.parseTable(raw), cols = Brain.readColumns(table), ex = EXAMPLES[example], open = cols.filter(c => c.kind !== 'skip');
    if (open.length < 3) throw new Error('It needs one column with the answer and at least two with clues. Columns of names, free text or a single repeated value can\'t be used.');
    const can = open.filter(answers), nums = can.filter(c => c.kind === 'number');
    if (!can.length) throw new Error('It needs a column of numbers, or a yes/no column, to use as the answer.');
    const target = ex ? ex.target : (nums.length ? nums : can).slice(-1)[0].id;
    S = { table, cols, ex, name, target, off: new Set(ex && ex.use ? open.filter(c => c.id !== ex.target && !ex.use.includes(c.id)).map(c => c.id) : []), clues: ex && ex.clues || 2, hide: 'random', edits: {} };
  } catch (e) { return complain(e.message); }
  history.replaceState(null, '', location.pathname + location.search);
  $('settings').hidden = $('one').hidden = $('test').hidden = false; $('received').hidden = true;
  document.querySelectorAll('#samples button').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === example));
  settings(); learn();
}
const answers = c => c.kind === 'number' || c.kind === 'yesno' || c.kind === 'choice' && c.options.length === 2;
function complain(msg) { $('problem').textContent = msg; $('problem').hidden = !msg; }

function settings() {
  const open = S.cols.filter(c => c.kind !== 'skip');
  $('target').replaceChildren(...open.filter(answers).map(c => new Option(c.id.replace(/_/g, ' '), c.id, false, c.id === S.target)));
  $('use').replaceChildren(...open.filter(c => c.id !== S.target).map(c => {
    const l = document.createElement('label'), i = document.createElement('input');
    i.type = 'checkbox'; i.checked = !S.off.has(c.id); i.onchange = () => { i.checked ? S.off.delete(c.id) : S.off.add(c.id); learn(); };
    l.append(i, c.id.replace(/_/g, ' ')); return l;
  }));
  const left = S.cols.filter(c => c.kind === 'skip' && c.why !== 'date');
  $('skipped').textContent = left.length ? 'Left out: ' + left.map(c => `${c.name} (${c.why})`).join(', ') + '.' : '';
  $('clues').value = S.clues; $('hide').value = S.hide;
}

// ---------- learning ----------

const nice = s => s.replace(/_/g, ' ').trim(), cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function unitOf(name) { const m = /[_\s(]([a-z]+)\)?$/i.exec(name) || /^(minutes|hours|mpg|percent)$/i.exec(name); return m && UNITS[m[1].toLowerCase()] || ''; }
const label = name => { const u = unitOf(name), b = nice(name).replace(/\s*\(?[a-z]+\)?$/i, ''); return u && b ? `${b}, ${u}` : nice(name); };

function learn() {
  let got, luck = null;
  try {
    const opts = { target: S.target, use: S.cols.filter(c => c.kind !== 'skip' && c.id !== S.target && !S.off.has(c.id)).map(c => c.id), clues: S.clues, hide: S.hide };
    got = Brain.learn(S.table, S.cols, opts);
    if (S.hide === 'random' && got.chart.score.n + got.chart.score.study < 1500) luck = Brain.retry(S.table, S.cols, opts);
  } catch (e) { return complain(e.message); }
  complain('');
  const { chart } = got, ex = S.ex && S.ex.target === S.target ? S.ex : null, names = S.ex && S.ex.names || {}, chance = chart.link === 'logit', E = S.edits;
  const risky = !S.ex && [S.name, ...S.cols.map(c => c.name)].find(n => RISKY.test(n.replace(/_/g, ' ')));
  tests = got.tests;
  doc = { chart, luck, ids: chart.scales.map(s => s.id), target: S.target,
    title: E['title|' + S.target] || (ex ? ex.title : chance ? `How likely is ${chart.answer.yes === 'Yes' ? nice(S.target) : '“' + chart.answer.yes + '”'}?` : `What is the ${label(S.target).replace(/, .*/, '')}?`),
    names: chart.scales.map(s => E['n|' + s.id] || names[s.id] || label(s.id)),
    answerName: E['a|' + S.target] || (ex ? ex.answer : chance ? 'chance of ' + (chart.answer.yes === 'Yes' ? 'yes' : chart.answer.yes) : label(S.target)),
    unit: ex ? ex.unit || '' : unitOf(S.target), prefix: ex && ex.prefix || '', noun: ex ? ex.noun : 'rows', typical: chart.score.miss, caution: !!risky, art: ex && ex.art };
  const start = ex && ex.start && chart.scales[0].form === 'slide' && chart.scales.length === ex.start.length;
  place(start ? ex.start.map((v, i) => chart.scales[i].form === 'slide' ? v : Math.max(0, chart.scales[i].names.indexOf('Gentoo'))) : null);
  notes(risky); render(true);
}
function place(values) { // the ruler starts on an ordinary row
  const c = doc.chart; truth = null;
  set = values || c.scales.map((s, i) => { if (s.form !== 'slide') return s.form === 'bands' ? s.names.length >> 1 : 0; const [a, b] = Brain.span(s), t = [0.42, 0.6, 0.5][i], v = s.log ? a * Math.pow(b / a, t) : a + (b - a) * t; return s.whole ? Math.round(v) : v; });
  lazy = c.scales[0].form === 'slide' ? 0 : Math.max(0, c.scales.findIndex(s => s.form === 'slide'));
}

function notes(risky) {
  const out = [], p = (t, c) => { const e = document.createElement('p'); e.textContent = t; if (c) e.className = c; out.push(e); }, { score: s } = doc.chart;
  if (risky) p('This looks like it could affect someone\'s health, job, money or safety. Use the chart to learn about the data, not to decide about people.', 'warn');
  if (!passed()) p('It didn\'t clearly beat giving the same answer every time, so don\'t trust it.', 'warn');
  if (s.miss < 0.03 * s.base) p('Almost perfect. Check that one of the clues isn\'t the answer in disguise.', 'warn');
  if (S.ex && S.ex.target === S.target) p(S.ex.about);
  p(`${s.n.toLocaleString('en')} rows were hidden before learning started.` + (s.skipped ? ` ${s.skipped} more had a blank clue, so they weren't tested.` : '') + (doc.luck ? ` With a table this small, luck matters, so it also hid different rows and started over ${doc.luck.tries} times. Trust “other tries” more than the big number.` : ''));
  if (S.table.total > S.table.rows.length) p(`The file has ${S.table.total.toLocaleString('en')} rows. It used ${S.table.rows.length.toLocaleString('en')}, evenly spread.`);
  p('Drag the round marks to move the ruler. Drag the red one to work backwards. Click any name to change it.');
  $('notes').replaceChildren(...out);
}
const passed = () => doc.chart.score.better && !(doc.luck && doc.luck.ahead < 0.8 * doc.luck.tries);

// ---------- the sheet ----------

function render(learning) {
  cancelAnimationFrame(timer);
  view = Sheet.draw($('sheet'), doc, $('paper').value, $('turn').value);
  const box = view.W / view.H;
  document.querySelector('.stage').style.maxWidth = narrow.matches ? '' : box > 1 ? `max(660px, calc((100vh - 215px) * ${box}))` : '760px';
  pageRule.textContent = `@page{size:${view.W}mm ${view.H}mm;margin:0} :root{--w:${view.W}mm;--h:${view.H}mm}`;
  drawRuler();
  if (learning && !still) { // the ticks start evenly spaced and slide to where learning put them
    const t0 = performance.now(), v = view;
    (function tick(now) { const t = clamp01((now - t0) / 1100), e = 1 - Math.pow(1 - t, 3); v.learned(1 - e); drawRuler(t); if (t < 1) timer = requestAnimationFrame(tick); })(t0);
  }
}
const clamp01 = v => Math.max(0, Math.min(1, v));
const nameOf = (i, v) => { const s = doc.chart.scales[i]; if (s.form !== 'slide') return s.names[v]; const [a, b] = Brain.span(s), p = Math.pow(10, Math.floor(Math.log10(b - a)) - 2); return Brain.say(s.whole ? Math.round(v) : Math.round(v / p) * p); };
const chance = () => doc.chart.link === 'logit';
const sayAnswer = v => chance() ? (v < 0.01 ? 'under 1%' : v > 0.99 ? 'over 99%' : Math.round(100 * v) + '%') : Sheet.amount(doc, v);

/* The see-through ruler: its top edge is the line that does the sum. */
function rulerSvg(x1, y1, x2, y2, faint) {
  const u = view.u, a = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1), over = 20 * u, w = 17 * u, L = Math.ceil((len + 2 * over) / 10) * 10, from = -(L - len) / 2; let t = '';
  for (let i = 0; i <= L - 4; i++) { const h = i % 10 === 0 ? 5 : i % 5 === 0 ? 3.8 : 2.6; t += `M${from + 2 + i} 0v${h * u}`; }
  let nums = ''; for (let c = 1; c * 10 <= L - 6; c++) nums += `<text x="${from + 2 + c * 10}" y="${8.6 * u}" font-size="${3 * u}" text-anchor="middle" fill="${INK}" opacity=".75">${c}</text>`;
  return `<g transform="translate(${x1} ${y1}) rotate(${a * 180 / Math.PI})" opacity="${faint ? 0.6 : 1}" pointer-events="none"><rect x="${from}" y="0" width="${L}" height="${w}" rx="${1.2 * u}" fill="${BLUE}" fill-opacity=".3"/><path d="M${from} ${w - 2.4 * u}h${L}" stroke="#fff" stroke-opacity=".55" stroke-width="${1.2 * u}"/><path d="${t}" stroke="${INK}" stroke-opacity=".7" stroke-width="${0.18 * u}"/>${nums}<path d="M${from} 0h${L}" stroke="${BLUE}" stroke-width="${0.7 * u}"/></g>`;
}
function flag(x, y, words, side, color, big) {
  const u = view.u, s = (big ? (view.n === 3 && u < 1 ? 5.6 : 7.2) : 4.6) * u, w = Sheet.width(words, s) + s * 0.9, h = s * 1.45, gap = (big ? 5.2 : 4.2) * u, X = side > 0 ? x + gap : x - gap - w;
  return `<g pointer-events="none"><rect x="${X}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h * 0.16}" fill="${color}"/>${text(X + w / 2, y + s * 0.36, words, s, { end: 'middle', fill: '#fff', bold: true })}</g>`;
}
function where() { // ruler positions on paper, all from the laid line
  const c = doc.chart, l = Brain.lay(c, set), ys = l.ys.map(view.Y), at = l.at.map(view.Y);
  return { ys, at, answer: Brain.answerAt(c, l.at[l.at.length - 1]) };
}
function drawRuler(show = 1) {
  const p = where(), u = view.u, n = view.n, last = n - 2, ax = view.pivots[last], ay = p.at[last]; let g = '';
  if (n === 2) g += rulerSvg(view.x[0], p.ys[0], view.x[1], p.ys[1]);
  else { g += rulerSvg(view.x[0], p.ys[0], view.x[1], p.ys[1], true) + rulerSvg(view.pivots[0], p.at[0], view.x[2], p.ys[2]); g += `<circle cx="${view.pivots[0]}" cy="${p.at[0]}" r="${1.5 * u}" fill="${INK}"/>`; }
  if (!chance()) g += `<path d="M${ax - 2.6 * u} ${ay - view.bar}V${ay + view.bar}M${ax - 4.2 * u} ${ay - view.bar}h${3.2 * u}M${ax - 4.2 * u} ${ay + view.bar}h${3.2 * u}" stroke="${RED}" stroke-width="${0.6 * u}" fill="none"/>`;
  const dot = (x, y, i, color, name, now) => `<g class="grip" data-i="${i}" tabindex="0" role="slider" aria-orientation="vertical" aria-label="${name.replace(/"/g, '')}" aria-valuetext="${String(now).replace(/"/g, '')}" aria-valuenow="0"><circle cx="${x}" cy="${y}" r="${7 * u}" fill="transparent"/><circle class="ring" cx="${x}" cy="${y}" r="${2.7 * u}" fill="#fff" stroke="${color}" stroke-width="${1.1 * u}"/></g>`;
  if (truth !== null) { const h = chance() ? (truth ? view.total : -view.total) : clampH(Brain.answerY(doc.chart, truth)), y = view.Y(h); g += `<path d="M${ax - 3 * u} ${y - 3 * u}l${6 * u} ${6 * u}m0 ${-6 * u}l${-6 * u} ${6 * u}" stroke="${INK}" stroke-width="${1.2 * u}"/>` + flag(ax, Math.abs(y - ay) < 10 * u ? ay + (y >= ay ? 11 : -11) * u : y, 'really ' + (chance() ? (truth ? doc.chart.answer.yes : doc.chart.answer.no) : Sheet.amount(doc, truth)), 1, INK); }
  view.x.forEach((x, i) => g += dot(x, p.ys[i], i, INK, doc.names[i], nameOf(i, set[i])) + flag(x, p.ys[i], nameOf(i, set[i]), i === 0 ? 1 : -1, INK));
  g += dot(ax, ay, 'answer', RED, doc.answerName, sayAnswer(p.answer)) + flag(ax, ay, sayAnswer(p.answer), 1, RED, true);
  const play = view.svg.querySelector('.play'), focus = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.i;
  play.innerHTML = g; play.style.opacity = show;
  if (focus !== undefined && focus !== null) { const f = play.querySelector(`[data-i="${focus}"]`); if (f) f.focus({ preventScroll: true }); }
  $('says').textContent = doc.names.map((q, i) => { const u = /, (mm|cm|m|km|g|kg|lb|min|h|s|°C|°F)$/.exec(q); return doc.chart.scales[i].form === 'slide' ? `${u ? q.slice(0, u.index) : q}: ${nameOf(i, set[i])}${u ? ' ' + u[1] : ''}` : nameOf(i, set[i]); }).join(', ') + '. The ruler says ' + sayAnswer(p.answer) + '.' + (truth !== null ? ` It was really ${chance() ? (truth ? doc.chart.answer.yes : doc.chart.answer.no) : Sheet.amount(doc, truth)}.` : '');
}
const clampH = h => Math.max(-0.52, Math.min(0.52, h));

// ---------- moving the ruler ----------

function move(i, y) { // y: height on the sheet, in mm
  const c = doc.chart, h = view.toH(y); truth = null; view.svg.querySelector('.threads').innerHTML = '';
  if (i === 'answer') set[lazy] = Brain.back(c, set, lazy, Math.max(-view.total, Math.min(view.total, h)));
  else { set[i] = Brain.valueAt(c.scales[i], h / c.lay.k[i] + c.lay.mid[i]); if (c.scales[i].whole) set[i] = Math.round(set[i]); const others = c.scales.map((s, k) => k).filter(k => k !== i && c.scales[k].form === 'slide'); if (others.length) lazy = others[0]; }
  drawRuler();
}
const mm = e => { const m = view.svg.getScreenCTM().inverse(); return new DOMPoint(e.clientX, e.clientY).matrixTransform(m); };
let held = null;
$('sheet').addEventListener('pointerdown', e => {
  const g = e.target.closest('.grip'); if (!g) return;
  cancelAnimationFrame(timer); view.learned(0); held = g.dataset.i === 'answer' ? 'answer' : +g.dataset.i; $('sheet').setPointerCapture(e.pointerId); e.preventDefault(); g.focus({ preventScroll: true });
});
$('sheet').addEventListener('pointermove', e => { if (held !== null) move(held, mm(e).y); });
['pointerup', 'pointercancel'].forEach(t => $('sheet').addEventListener(t, () => held = null));
$('sheet').addEventListener('keydown', e => {
  const g = e.target.closest('.grip'), d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]; if (!g || !d) return;
  e.preventDefault(); const i = g.dataset.i === 'answer' ? 'answer' : +g.dataset.i, p = where(), s = doc.chart.scales[i];
  if (s && s.form !== 'slide') { const order = s.at.map((h, k) => k).sort((a, b) => s.at[a] - s.at[b]); set[i] = order[Math.max(0, Math.min(order.length - 1, order.indexOf(set[i]) + Math.sign(d)))]; truth = null; return drawRuler(); }
  if (s && s.whole) { const [a, b] = Brain.span(s), up = Brain.height(s, b) > Brain.height(s, a) ? 1 : -1; set[i] = Math.max(Math.ceil(a), Math.min(Math.floor(b), set[i] + d * up)); truth = null; return drawRuler(); }
  move(i, (i === 'answer' ? p.at[p.at.length - 1] : p.ys[i]) - d * 0.8);
});

// ---------- the test ----------

let next = 0;
$('one').onclick = () => {
  if (!tests.length) return;
  cancelAnimationFrame(timer); view.learned(0); view.svg.querySelector('.threads').innerHTML = '';
  const t = tests[next++ % tests.length], from = set.slice(), t0 = performance.now(), c = doc.chart, ok = c.scales.map((s, i) => s.form === 'slide'); truth = null;
  if (still) { set = t.values.slice(); truth = t.truth; return drawRuler(); }
  (function tick(now) { const k = clamp01((now - t0) / 550), e = k * k * (3 - 2 * k); set = t.values.map((v, i) => ok[i] ? from[i] + (v - from[i]) * e : k < 0.5 ? from[i] : v); if (k === 1) { set = t.values.slice(); truth = t.truth; } drawRuler(); if (k < 1) timer = requestAnimationFrame(tick); })(t0);
};
/* Every hidden row as a thread across the sheet: blue if the real answer was within the give-or-take, red if not. */
function threads(count) {
  const u = view.u, show = tests.slice(0, 400), c = doc.chart; let g = '', good = 0; count = Math.min(count, show.length);
  show.slice(0, count).forEach(t => {
    const l = Brain.lay(c, t.values), ys = l.ys.map(view.Y), at = l.at.map(view.Y), ok = chance() ? !t.miss : t.near; if (ok) good++;
    const pts = view.n === 2 ? `M${view.x[0]} ${ys[0]}L${view.x[1]} ${ys[1]}` : `M${view.x[0]} ${ys[0]}L${view.x[1]} ${ys[1]}M${view.pivots[0]} ${at[0]}L${view.x[2]} ${ys[2]}`;
    g += `<path d="${pts}" stroke="${ok ? BLUE : RED}" stroke-width="${0.32 * u}" stroke-opacity="${show.length > 150 ? 0.4 : 0.6}" fill="none"/>`;
  });
  view.svg.querySelector('.threads').innerHTML = g; view.svg.querySelector('.play').style.opacity = 0;
  $('says').textContent = chance() ? `${good} right out of ${count}.` : `${good} of ${count} ${doc.noun} were within the give-or-take (blue). ${count - good} were not (red).`;
}
$('test').onclick = () => {
  if (!tests.length) return;
  cancelAnimationFrame(timer); view.learned(0); truth = null; const n = Math.min(400, tests.length), t0 = performance.now();
  if (still) return threads(n);
  (function tick(now) { const k = clamp01((now - t0) / 3200); threads(Math.ceil(k * n)); if (k < 1) timer = requestAnimationFrame(tick); })(t0);
};
$('sheet').addEventListener('click', () => { if (view.svg.querySelector('.threads').innerHTML) { cancelAnimationFrame(timer); view.svg.querySelector('.threads').innerHTML = ''; drawRuler(); } });

// ---------- changing the words ----------

function edit(g) {
  const key = g.dataset.edit, b = g.getBoundingClientRect(), box = document.querySelector('.paper'), h = box.getBoundingClientRect(), was = key === 'title' ? doc.title : key === 'answer' ? doc.answerName : doc.names[+key.slice(1)];
  const t = document.createElement('textarea'), w = Math.min(h.width, Math.max(b.width + 20, 190)); t.className = 'editor'; t.value = was; t.maxLength = 90; t.setAttribute('aria-label', 'New wording');
  Object.assign(t.style, { left: Math.max(0, Math.min(h.width - w, b.left + b.width / 2 - h.left - w / 2)) + 'px', top: Math.max(0, b.top - h.top - 6) + 'px', width: w + 'px', height: Math.max(b.height + 14, 60) + 'px' });
  box.appendChild(t); t.focus(); t.select(); let over = false;
  const close = save => {
    if (over) return; over = true; const v = t.value.trim().replace(/\s+/g, ' '); t.remove(); if (!save || !v || v === was) return;
    if (key === 'title') { doc.title = v; if (S) S.edits['title|' + S.target] = v; } else if (key === 'answer') { doc.answerName = v; if (S) S.edits['a|' + S.target] = v; }
    else { const i = +key.slice(1); doc.names[i] = v; if (S) S.edits['n|' + doc.ids[i]] = v; }
    render();
  };
  t.onblur = () => close(true); t.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); close(true); } if (e.key === 'Escape') close(false); };
}
$('sheet').addEventListener('click', e => { const g = e.target.closest('.edit'); if (g) edit(g); });
$('sheet').addEventListener('keydown', e => { const g = e.target.closest('.edit'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); edit(g); } });

// ---------- taking it away ----------

const settle = () => { cancelAnimationFrame(timer); if (view) view.learned(0); };
$('print').onclick = () => { settle(); window.print(); };
addEventListener('beforeprint', settle);
$('paper').onchange = $('turn').onchange = () => render();
function flash(b, t) { const was = b.dataset.was || b.textContent; b.dataset.was = was; b.textContent = t; setTimeout(() => b.textContent = was, 1800); }
$('png').onclick = async () => {
  settle();
  const copy = $('sheet').cloneNode(true), st = document.createElementNS('http://www.w3.org/2000/svg', 'style'); st.textContent = FONTS; copy.prepend(st); copy.setAttribute('font-family', 'Straight Lettering'); const k = 2400 / Math.max(view.W, view.H);
  copy.setAttribute('width', view.W * k); copy.setAttribute('height', view.H * k);
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy)); await img.decode();
  const c = document.createElement('canvas'); c.width = view.W * k; c.height = view.H * k; c.getContext('2d').drawImage(img, 0, 0);
  const a = document.createElement('a'); a.href = URL.createObjectURL(await new Promise(r => c.toBlob(r, 'image/png'))); a.download = (doc.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'chart') + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

// A link carries the chart: where the ticks go, the words and the score. It never carries rows.
const pump = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
async function toLink() {
  const short = (k, v) => typeof v === 'number' && !Number.isInteger(v) ? +v.toPrecision(7) : v, { art, ...rest } = doc, { lay, ...chart } = doc.chart;
  const z = await pump(new TextEncoder().encode(JSON.stringify({ ...rest, chart, set }, short)), new CompressionStream('deflate-raw'));
  return location.href.split('#')[0] + '#c=' + btoa(String.fromCharCode(...z)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function fromLink(hash) {
  const d = JSON.parse(new TextDecoder().decode(await pump(Uint8Array.from(atob(hash.slice(3).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), new DecompressionStream('deflate-raw'))));
  const str = s => String(s === undefined || s === null ? '' : s).slice(0, 120), num = v => { if (typeof v !== 'number' || !isFinite(v)) throw 0; return v; }, nums = a => { if (!Array.isArray(a) || a.length > 20) throw 0; return a.map(num); };
  const c = d.chart, s = c.score; if (!['plain', 'log', 'logit'].includes(c.link) || !(c.scales.length === 2 || c.scales.length === 3)) throw 0;
  const scales = c.scales.map(q => {
    const o = { id: str(q.id), name: str(q.name), form: q.form === 'slide' ? 'slide' : 'names', at: nums(q.at), log: !!q.log, whole: !!q.whole };
    if (o.form === 'slide') { o.knots = nums(q.knots); if (o.knots.length !== o.at.length || o.knots.length < 2 || o.knots.some((k, i) => i && k <= o.knots[i - 1])) throw 0; } else { o.names = q.names.map(str); if (o.names.length !== o.at.length || !o.names.length) throw 0; }
    return o;
  });
  const chart = { scales, link: c.link, base: num(c.base), gap: num(c.gap), answer: { yes: str(c.answer.yes), no: str(c.answer.no) }, score: { n: num(s.n), study: num(s.study), skipped: 0, miss: num(s.miss), base: num(s.base), middle: num(s.middle), better: !!s.better } };
  chart.lay = Brain.arrange(chart); const at = nums(d.set).slice(0, scales.length); if (at.length !== scales.length) throw 0;
  S = null; tests = []; truth = null; set = at.map((v, i) => scales[i].form === 'slide' ? v : Math.max(0, Math.min(scales[i].names.length - 1, Math.round(v)))); lazy = Math.max(0, scales.findIndex(q => q.form === 'slide'));
  doc = { chart, luck: d.luck ? { tries: num(d.luck.tries), ahead: num(d.luck.ahead), middle: num(d.luck.middle) } : null, ids: scales.map(q => q.id), title: str(d.title), names: scales.map((_, i) => str(d.names[i])), answerName: str(d.answerName), unit: str(d.unit).slice(0, 8), prefix: str(d.prefix).slice(0, 4), noun: str(d.noun), typical: num(s.miss), caution: !!d.caution };
  $('settings').hidden = true; $('received').hidden = false; $('notes').replaceChildren(); complain(''); $('one').hidden = $('test').hidden = true;
  document.querySelectorAll('#samples button').forEach(b => b.setAttribute('aria-pressed', false)); render(true);
}
$('share').onclick = async e => { const link = await toLink(); try { await navigator.clipboard.writeText(link); flash(e.target, 'Copied'); } catch { prompt('Copy this link:', link); } };

// ---------- wiring ----------

for (const k in EXAMPLES) { const b = document.createElement('button'); b.textContent = EXAMPLES[k].name; b.dataset.k = k; b.onclick = () => openTable(TABLES[k], k, k); $('samples').appendChild(b); }
$('target').onchange = e => { S.target = e.target.value; settings(); learn(); };
$('clues').onchange = e => { S.clues = +e.target.value; learn(); };
$('hide').onchange = e => { S.hide = e.target.value; learn(); };
const readFile = async f => {
  if (!f) return;
  if (/\.(xlsx?|ods|numbers)$/i.test(f.name)) return complain('That is a spreadsheet file. Save it as CSV first, or copy the cells and use “Paste a table”.');
  openTable(await f.text(), f.name);
};
$('open').onclick = () => $('file').click();
$('file').onchange = e => { readFile(e.target.files[0]); e.target.value = ''; };
$('paste').onclick = () => { $('pasted').value = ''; $('pastebox').returnValue = ''; $('pastebox').showModal(); };
$('pastebox').onclose = () => { if ($('pastebox').returnValue === 'ok' && $('pasted').value.trim()) openTable($('pasted').value, 'pasted table'); };
addEventListener('paste', e => { if (/TEXTAREA|INPUT/.test(e.target.tagName)) return; const t = e.clipboardData.getData('text'); if (t.includes('\n')) openTable(t, 'pasted table'); });
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('dropping'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('dropping'); readFile(e.dataTransfer.files[0]); });

if (narrow.matches) { $('paper').value = 'A6'; $('turn').value = 'tall'; }
const first = () => openTable(TABLES.penguins, 'penguins', 'penguins');
const start = () => location.hash.startsWith('#c=') ? fromLink(location.hash).catch(() => { first(); complain('That link is damaged or cut short, so here is an example instead.'); }) : first();
addEventListener('hashchange', () => { if (location.hash.startsWith('#c=')) start(); });
document.fonts.load('20px "Straight Lettering"').then(start, start);
