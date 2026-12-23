/* Straight Answer's brain: reads a table, learns where every tick goes on a ruler chart, and tests the
   chart on rows it never saw. Works in the browser and in Node. No dependencies. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Brain = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BLANK = /^(|na|n\/a|nan|null|none|\?|-|--|unknown)$/i;
  const YES = /^(yes|y|true|t)$/i, NO = /^(no|n|false|f)$/i;
  const MAX_ROWS = 50000;

  // ---------- reading the table ----------

  function parseTable(text) {
    text = text.replace(/^\uFEFF/, '');
    const delim = findDelimiter(text);
    const rows = [];
    let row = [], cell = '', quoted = false;
    const endRow = () => {
      row.push(cell.trim()); cell = '';
      if (row.some(c => c !== '')) rows.push(row);
      row = [];
    };
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else if (c === '"' && cell.trim() === '') { quoted = true; cell = ''; }
      else if (c === delim) { row.push(cell.trim()); cell = ''; }
      else if (c === '\n') endRow();
      else if (c === '\r') { if (text[i + 1] !== '\n') endRow(); }
      else cell += c;
    }
    if (cell !== '' || row.length) endRow();
    if (rows.length < 2) throw new Error('That needs a row of column names and some rows under it.');

    const width = rows[0].length;
    if (width < 2) throw new Error('That has only one column. It needs the answer in one column and some clues in others.');
    const seen = {};
    const names = rows[0].map((n, i) => {
      n = n || 'column ' + (i + 1);
      seen[n] = (seen[n] || 0) + 1;
      return seen[n] > 1 ? n + ' (' + seen[n] + ')' : n;
    });
    const total = rows.length - 1;
    let body = rows.slice(1).map(r => names.map((_, i) => r[i] === undefined ? '' : r[i]));
    if (body.length > MAX_ROWS) { // an even spread, in the original order
      const step = body.length / MAX_ROWS;
      body = Array.from({ length: MAX_ROWS }, (_, i) => body[Math.floor(i * step)]);
    }
    return { names, rows: body, total };
  }

  function findDelimiter(text) {
    // count separators outside quotes on the first few lines; the steadiest one wins
    const counts = { ',': [], ';': [], '\t': [], '|': [] };
    let quoted = false, line = 0, now = { ',': 0, ';': 0, '\t': 0, '|': 0 };
    for (let i = 0; i < text.length && line < 10; i++) {
      const c = text[i];
      if (c === '"') quoted = !quoted;
      else if (!quoted && c in now) now[c]++;
      else if (!quoted && c === '\n') {
        for (const d in now) { counts[d].push(now[d]); now[d] = 0; }
        line++;
      }
    }
    let best = ',', score = 0;
    for (const d in counts) {
      const c = counts[d];
      if (!c.length || !c[0]) continue;
      const s = c[0] * c.filter(x => x === c[0]).length / c.length;
      if (s > score) { score = s; best = d; }
    }
    return best;
  }

  const DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function toNumber(s, decimalComma) {
    s = s.replace(/^([^\p{L}\d.,+-]{1,3}|(rs|pkr|inr|usd|eur|gbp)\.?\s*)(?=[\d.,+-])/iu, '').replace(/\s*[%°a-zA-Z]{0,4}$/, '').replace(/[\s\u00a0]/g, '');
    if (decimalComma) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
    return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? parseFloat(s) : NaN;
  }

  /* Decides what each column holds. kinds: number, yesno, choice, or skip (with a reason). */
  function readColumns(table) {
    const out = [];
    table.names.forEach((name, i) => {
      const raw = table.rows.map(r => r[i]);
      const filled = raw.filter(v => !BLANK.test(v));
      const missing = raw.length - filled.length;
      const base = { name, missing, id: name };
      if (!filled.length) return out.push({ ...base, kind: 'skip', why: 'empty' });

      if (filled.every(v => DATE.test(v))) {
        const when = raw.map(v => { const m = DATE.exec(v); return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3])) : null; });
        out.push({ ...base, kind: 'skip', why: 'date' });
        out.push(choice({ ...base, id: name + ' · month', name: 'month' }, when.map(d => d && MONTHS[d.getUTCMonth()])));
        out.push(choice({ ...base, id: name + ' · weekday', name: 'weekday' }, when.map(d => d && DAYS[d.getUTCDay()])));
        return;
      }

      const distinct = new Set(filled.map(v => v.toLowerCase()));
      if (distinct.size === 1) return out.push({ ...base, kind: 'skip', why: 'always the same' });
      if (distinct.size === 2) {
        const words = [...distinct];
        const yes = words.find(w => YES.test(w) || w === '1'), no = words.find(w => NO.test(w) || w === '0');
        if (yes && no) return out.push({ ...base, kind: 'yesno', values: raw.map(v => BLANK.test(v) ? null : v.toLowerCase() === yes ? 1 : 0) });
      }

      const commas = filled.every(v => /^\S{0,3}\s?[+-]?[\d.]*(,\d+)?\s*\S{0,3}$/.test(v)) && filled.some(v => /,\d{1,2}(\D|$)/.test(v));
      const nums = filled.map(v => toNumber(v, commas));
      const good = nums.filter(v => !isNaN(v)).length;
      if (good >= filled.length * 0.95) {
        const values = raw.map(v => { const x = BLANK.test(v) ? NaN : toNumber(v, commas); return isNaN(x) ? null : x; });
        const rowNumber = distinct.size === raw.length && raw.length > 10 &&
          values.every((v, k) => v !== null && (k === 0 || v === values[k - 1] + 1));
        if (rowNumber) return out.push({ ...base, kind: 'skip', why: 'row number' });
        return out.push({ ...base, kind: 'number', values });
      }
      if (distinct.size > 12 && distinct.size > filled.length * 0.5) return out.push({ ...base, kind: 'skip', why: 'names or text' });
      out.push(choice(base, raw.map(v => BLANK.test(v) ? null : v)));
    });
    return out;
  }

  function choice(base, raw) {
    const spelled = new Map(); // first spelling of each value wins
    const values = raw.map(v => {
      if (v === null || v === undefined) return null;
      const k = v.toLowerCase();
      if (!spelled.has(k)) spelled.set(k, v);
      return spelled.get(k);
    });
    return { ...base, kind: 'choice', values, options: [...spelled.values()] };
  }


  const tidy = v => +v.toPrecision(12);
  function say(v) {
    const s = String(tidy(v));
    return Math.abs(v) >= 1000 && !/e/.test(s) ? s.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : s;
  }


  // ---------- small tools ----------

  const sum = a => a.reduce((s, x) => s + x, 0), mean = a => sum(a) / a.length;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const sorted = a => Float64Array.from(a).sort();
  const quantile = (s, q) => { const p = q * (s.length - 1), i = Math.floor(p); return s[i] + (p - i) * ((s[i + 1] === undefined ? s[i] : s[i + 1]) - s[i]); };
  function random(seed) { // mulberry32
    return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function shuffle(a, rnd) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  /* The answer column: a number, or one of two things (then the chart gives a chance in percent). */
  function readAnswer(col) {
    if (col.kind === 'number') {
      const filled = col.values.filter(v => v !== null);
      return { type: 'number', y: col.values, positive: Math.min(...sorted(filled).slice(0, 1)) > 0 };
    }
    if (col.kind === 'yesno') return { type: 'chance', y: col.values, yes: 'Yes', no: 'No' };
    if (col.options.length === 2) {
      const n = col.options.map(o => col.values.filter(v => v === o).length), k = n[1] <= n[0] ? 1 : 0;
      return { type: 'chance', y: col.values.map(v => v === null ? null : v === col.options[k] ? 1 : 0), yes: col.options[k], no: col.options[1 - k] };
    }
    throw new Error(`“${col.name}” has ${col.options.length} different answers. A ruler chart can answer with a number, or with the chance of a yes. Pick a column like that.`);
  }

  // ---------- turning a clue into something with adjustable ticks ----------

  /* A number clue becomes a sliding scale: the stretch between two knots is one adjustable length, and lengths
     can't be negative, so the ticks never cross. If up-then-down fits better, it becomes a few named bands. */
  function shapes(col, rows) {
    const out = [];
    if (col.kind === 'number') {
      const v = sorted(rows.map(r => col.values[r]).filter(x => x !== null));
      if (v.length < 10 || v[0] === v[v.length - 1]) return out;
      let lo = quantile(v, 0.005), hi = quantile(v, 0.995);
      if (lo === hi) { lo = v[0]; hi = v[v.length - 1]; }
      const log = lo > 0 && hi / lo > 12, w = log ? Math.log : x => x;
      const distinct = [...new Set(v)].filter(x => x >= lo && x <= hi), a = w(lo), b = w(hi), knots = [a], most = Math.min(8, distinct.length - 1);
      for (let i = 1; i < most; i++) { // half even spacing, half "where the rows are"
        const k = 0.5 * (a + (b - a) * i / most) + 0.5 * w(quantile(v, i / most));
        if (k - knots[knots.length - 1] > (b - a) * 0.04 && b - k > (b - a) * 0.04) knots.push(k);
      }
      knots.push(b);
      out.push({ col, form: 'slide', log, knots, size: knots.length - 1 });
      if (distinct.length > 6) {
        const cuts = [];
        for (let i = 1; i < 6; i++) {
          const c = roundest(quantile(v, (i - 0.25) / 6), quantile(v, (i + 0.25) / 6) + 1e-9);
          if (c > v[0] && c < v[v.length - 1] && !cuts.includes(c)) cuts.push(c);
        }
        cuts.sort((x, y) => x - y);
        if (cuts.length > 1) out.push({ col, form: 'bands', cuts, names: bandNames(cuts), size: cuts.length + 1 });
      }
      return out;
    }
    const count = new Map(), of = v => col.kind === 'yesno' ? (v ? 'yes' : 'no') : v;
    rows.forEach(r => { const v = col.values[r]; if (v !== null) count.set(of(v), (count.get(of(v)) || 0) + 1); });
    let names = [...count.keys()].filter(k => count.get(k) >= 3).sort((a, b) => count.get(b) - count.get(a));
    if (names.length < 2) return out;
    const rest = names.length > 12 || names.length < count.size;
    if (rest) names = names.slice(0, 11).concat('anything else');
    out.push({ col, form: 'names', names, rest, size: names.length });
    return out;
  }

  /* The roundest number in [a, b]. "Under 20" beats "under 19.73". */
  function roundest(a, b) {
    if (a <= 0 && b >= 0) return 0;
    for (let p = Math.ceil(Math.log10(Math.max(Math.abs(a), Math.abs(b)))) + 1; p > -12; p--)
      for (const m of [1, 0.5]) { const s = m * Math.pow(10, p), v = tidy(Math.ceil(a / s - 1e-9) * s); if (v <= b) return v; }
    return a;
  }
  const bandNames = cuts => ['under ' + say(cuts[0]), ...cuts.slice(1).map((c, i) => say(cuts[i]) + ' to ' + say(c)), say(cuts[cuts.length - 1]) + ' or more'];

  const bandOf = (cuts, v) => { let i = 0; while (i < cuts.length && v >= cuts[i]) i++; return i; };
  /* Which named mark a value belongs to, or -1. */
  function markOf(shape, v) {
    if (v === null) return -1;
    if (shape.form === 'bands') return bandOf(shape.cuts, v);
    const i = shape.names.indexOf(shape.col && shape.col.kind === 'yesno' ? (v ? 'yes' : 'no') : v);
    return i < 0 && shape.rest ? shape.names.length - 1 : i;
  }
  /* Writes the clue's inputs for one row into x from position `at`. False if the row can't be placed. */
  function fill(shape, r, x, at) {
    const v = shape.col.values[r];
    if (shape.form !== 'slide') { const m = markOf(shape, v); if (m < 0) return false; for (let j = 0; j < shape.size; j++) x[at + j] = j === m ? 1 : 0; return true; }
    if (v === null) return false;
    const w = shape.log ? (v > 0 ? Math.log(v) : -Infinity) : v, k = shape.knots;
    for (let j = 0; j < shape.size; j++) x[at + j] = clamp((w - k[j]) / (k[j + 1] - k[j]), 0, 1);
    return true;
  }

  // ---------- learning ----------

  /* Least squares with ticks in order. A = X'X and b = X'y, both centred; n is the number of rows behind them. */
  function solve(A, b, n, parts, smooth) {
    const d = b.length, P = Array.from({ length: d }, (_, i) => Float64Array.from(A[i])), sign = new Float64Array(d);
    // which way does each sliding scale run? ask a plain straight-line fit
    const L = parts.map(p => p.shape.form === 'slide'
      ? [Array.from({ length: p.shape.size }, (_, j) => [p.at + j, (p.shape.knots[j + 1] - p.shape.knots[j]) / (p.shape.knots[p.shape.size] - p.shape.knots[0])])]
      : Array.from({ length: p.shape.size }, (_, j) => [[p.at + j, 1]])).flat();
    const M = L.map((u, i) => L.map((v, j) => { let s = i === j ? 0.002 * n + 1 : 0; for (const [a, p] of u) for (const [c, q] of v) s += p * q * A[a][c]; return s; }));
    const plain = gauss(M, L.map(u => u.reduce((s, [a, p]) => s + p * b[a], 0)));
    let l = 0;
    parts.forEach(p => {
      const { form, size, knots } = p.shape;
      if (form === 'slide') {
        const s = plain[l++] < 0 ? -1 : 1, whole = knots[size] - knots[0];
        const w = i => (knots[i + 1] - knots[i]) / whole;
        for (let j = 0; j < size; j++) { sign[p.at + j] = s; P[p.at + j][p.at + j] += 1e-4 * n; }
        for (let j = 0; j + 1 < size; j++) { // neighbouring stretches should have similar scales
          const a = p.at + j, c = a + 1, u = 1 / w(j), v = 1 / w(j + 1), k = smooth * n;
          P[a][a] += k * u * u; P[c][c] += k * v * v; P[a][c] -= k * u * v; P[c][a] -= k * u * v;
        }
      } else { l += size; for (let j = 0; j < size; j++) P[p.at + j][p.at + j] += 2 * n / Math.max(n, 1) + 1e-4 * n; }
    });
    const w = new Float64Array(d), g = Float64Array.from(b);
    for (let pass = 0; pass < 400; pass++) {
      let moved = 0;
      for (let j = 0; j < d; j++) {
        let v = w[j] + g[j] / P[j][j];
        if (sign[j] && v * sign[j] < 0) v = 0;
        const dv = v - w[j];
        if (dv) { w[j] = v; const row = P[j]; for (let k = 0; k < d; k++) g[k] -= dv * row[k]; moved = Math.max(moved, dv * dv * P[j][j]); }
      }
      if (moved < 1e-9 * n * 1e-3) break;
    }
    // no two ticks may sit on exactly the same spot
    parts.forEach(({ at, shape: { form, size, knots } }) => {
      if (form !== 'slide') return;
      let total = 0; for (let j = 0; j < size; j++) total += Math.abs(w[at + j]);
      for (let j = 0; j < size; j++) { const least = 0.06 * total * (knots[j + 1] - knots[j]) / (knots[size] - knots[0]); if (Math.abs(w[at + j]) < least) w[at + j] = sign[at + j] * least; }
    });
    return w;
  }
  function gauss(M, b) {
    const n = b.length; M = M.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < n; i++) {
      let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
      [M[i], M[p]] = [M[p], M[i]];
      for (let j = i + 1; j < n; j++) { const f = M[j][i] / M[i][i]; if (f) for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
    }
    const x = new Array(n);
    for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let k = i + 1; k < n; k++) s -= M[i][k] * x[k]; x[i] = s / M[i][i]; }
    return x;
  }

  /* Weighted X'X and X'y, centred. */
  function gram(X, y, w, d) {
    const m = new Float64Array(d), A = Array.from({ length: d }, () => new Float64Array(d)), b = new Float64Array(d);
    let W = 0, my = 0;
    X.forEach((x, i) => { const q = w ? w[i] : 1; W += q; my += q * y[i]; for (let j = 0; j < d; j++) if (x[j]) { const u = q * x[j]; m[j] += u; b[j] += u * y[i]; const r = A[j]; for (let k = j; k < d; k++) r[k] += u * x[k]; } });
    my /= W; for (let j = 0; j < d; j++) m[j] /= W;
    for (let j = 0; j < d; j++) { b[j] -= W * m[j] * my; for (let k = j; k < d; k++) A[k][j] = A[j][k] -= W * m[j] * m[k]; }
    return { A, b, m, my, W };
  }
  const dot = (x, w) => { let s = 0; for (let j = 0; j < w.length; j++) s += x[j] * w[j]; return s; };
  const sigmoid = t => 1 / (1 + Math.exp(-t));

  /* The careful fit for the chosen clues. Aims at the typical miss (absolute error) or, for chances, at log loss. */
  function fit(parts, X, y, link, smooth) {
    const d = sum(parts.map(p => p.shape.size)), n = y.length;
    let w, c, weights = null, z = link === 'log' ? y.map(Math.log) : y;
    for (let round = 0; round < (link === 'logit' ? 12 : 8); round++) {
      if (link === 'logit') {
        const p0 = clamp(mean(y), 0.01, 0.99);
        const t = round ? X.map(x => clamp(c + dot(x, w), -6, 6)) : y.map(() => Math.log(p0 / (1 - p0)));
        weights = t.map(v => { const p = sigmoid(v); return Math.max(p * (1 - p), 0.01); });
        z = t.map((v, i) => v + (y[i] - sigmoid(v)) / weights[i]);
      } else if (round) {
        const miss = X.map((x, i) => Math.abs(z[i] - c - dot(x, w))), typical = quantile(sorted(miss), 0.5) || 1e-9;
        weights = miss.map(m => typical / Math.max(m, 0.4 * typical));
        const k = n / sum(weights); weights = weights.map(q => q * k);
      }
      const g = gram(X, z, weights, d);
      w = solve(g.A, g.b, g.W, parts, smooth); c = g.my - dot(g.m, w);
    }
    return { w, c };
  }

  const rowsFor = (parts, rows, y) => { // rows with every chosen clue filled in
    const d = sum(parts.map(p => p.shape.size)), X = [], Y = [], kept = [];
    for (const r of rows) { const x = new Float64Array(d); if (parts.every(p => fill(p.shape, r, x, p.at))) { X.push(x); Y.push(y[r]); kept.push(r); } }
    return { X, y: Y, rows: kept };
  };
  const line = list => { let at = 0; return list.map(shape => { const p = { shape, at }; at += shape.size; return p; }); };
  const answerOf = (link, t) => link === 'log' ? Math.exp(t) : link === 'logit' ? sigmoid(t) : t;

  /* Finds the clues that predict best together, by practising on the learning rows only (five folds). */
  function choose(all, rows, fold, targets, clues) {
    const parts = line(all), d = sum(all.map(s => s.size)), K = 5, best = {};
    const X = rows.map(r => { const x = new Float64Array(d); parts.forEach(p => { if (!fill(p.shape, r, x, p.at)) x.fill(NaN, p.at, p.at + p.shape.size); }); return x; });
    for (let j = 0; j < d; j++) { let s = 0, n = 0; X.forEach(x => { if (x[j] === x[j]) { s += x[j]; n++; } }); X.forEach(x => { if (x[j] !== x[j]) x[j] = s / n; }); }
    for (const link in targets) {
      const y = targets[link], train = [], test = [];
      for (let f = 0; f < K; f++) {
        train.push(gram(X.filter((_, i) => fold[rows[i]] !== f), y.filter((_, i) => fold[rows[i]] !== f), null, d));
        test.push(rows.map((r, i) => i).filter(i => fold[rows[i]] === f));
      }
      const cache = new Map();
      const tryOut = ids => {
        const key = ids.join(); if (cache.has(key)) return cache.get(key);
        const ps = line(ids.map(i => all[i])), idx = ids.flatMap(i => Array.from({ length: all[i].size }, (_, j) => parts[i].at + j));
        let err = 0;
        for (let f = 0; f < K; f++) {
          const g = train[f], w = solve(idx.map(i => Float64Array.from(idx, j => g.A[i][j])), idx.map(i => g.b[i]), g.W, ps, 0.003);
          const c = g.my - idx.reduce((s, i, k) => s + g.m[i] * w[k], 0);
          for (const i of test[f]) { let t = c; const x = X[i]; for (let k = 0; k < w.length; k++) t += w[k] * x[idx[k]]; err += (y[i] - t) ** 2; }
        }
        cache.set(key, err); return err;
      };
      // a sliding scale is nicer than bands, so bands must be clearly better
      const ids = new Map();
      all.forEach((s, i) => { const e = tryOut([i]) * (s.form === 'bands' ? 1.03 : 1), was = ids.get(s.col.id); if (!was || e < was.e) ids.set(s.col.id, { i, e }); });
      const list = [...ids.values()].sort((a, b) => a.e - b.e).slice(0, 14).map(o => o.i);
      let top = null;
      for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) { const e = tryOut([list[a], list[b]]); if (!top || e < top.e) top = { ids: [list[a], list[b]], e }; }
      const reshape = () => { // now that the clues are together, is each one still in its best shape?
        for (const i of top.ids.slice()) all.forEach((s, j) => {
          if (j === i || s.col.id !== all[i].col.id) return;
          const swap = top.ids.map(k => k === i ? j : k), e = tryOut(swap);
          if (s.form === 'bands' ? e * 1.03 < top.e : e < top.e * 1.03) top = { ids: swap, e };
        });
      };
      if (top) reshape();
      while (top && top.ids.length < clues) {
        let next = null;
        for (const i of list) if (!top.ids.some(k => all[k].col.id === all[i].col.id)) { const e = tryOut([...top.ids, i]); if (!next || e < next.e) next = { ids: [...top.ids, i], e }; }
        if (!next) break; top = next; reshape();
      }
      if (top) best[link] = top.ids.sort((a, b) => ids.get(all[a].col.id).e - ids.get(all[b].col.id).e).map(i => all[i]);
    }
    return best;
  }

  /* opts: target (column id), use (ids of columns it may use), clues (2 or 3), hide ('random' or 'last'), seed */
  function learn(table, cols, opts) {
    const target = cols.find(c => c.id === opts.target), { type, y, positive, yes, no } = readAnswer(target), count = opts.clues || 2;
    const clues = cols.filter(c => c.kind !== 'skip' && c.name !== target.name && (!opts.use || opts.use.includes(c.id)));
    const usable = y.map((v, i) => v !== null ? i : -1).filter(i => i >= 0);
    if (usable.length < 30) throw new Error(`Only ${usable.length} rows have an answer. It needs at least 30, and a few hundred is better.`);
    if (new Set(usable.map(r => y[r])).size < 2) throw new Error('Every row has the same answer, so there is nothing to learn.');
    if (clues.length < 2) throw new Error('A ruler needs two things to lie across. Tick at least two clues.');
    const rnd = random(opts.seed || 1);

    // Hide 3 rows in 10. Identical rows stay together, so a hidden row can't have a twin in the learning pile.
    let groups;
    if (opts.hide === 'last') groups = usable.map(r => [r]);
    else {
      const twins = new Map();
      usable.forEach(r => { const key = clues.map(c => c.values[r]).join('\u0001') + '\u0001' + y[r]; twins.has(key) ? twins.get(key).push(r) : twins.set(key, [r]); });
      groups = shuffle([...twins.values()], rnd);
    }
    const want = Math.round(usable.length * 0.7), study = [], hidden = [], fold = {};
    groups.forEach(g => { if (study.length < want) { const f = Math.floor(rnd() * 5); study.push(...g); g.forEach(r => fold[r] = f); } else hidden.push(...g); });
    if (hidden.length < 5) throw new Error('Nearly every row is a copy of another, so there is nothing left to test on.');

    // Everything from here to "The test" sees the learning rows only.
    const step = Math.max(1, study.length / 2500), practice = Array.from({ length: Math.floor(study.length / step) }, (_, i) => study[Math.floor(i * step)]);
    const all = clues.flatMap(c => shapes(c, study));
    if (new Set(all.map(s => s.col.id)).size < 2) throw new Error('A ruler needs two clues that change from row to row. Tick some more.');
    const links = type === 'chance' ? ['logit'] : positive && study.every(r => y[r] > 0) ? ['plain', 'log'] : ['plain'];
    const targets = {}; links.forEach(k => targets[k] = practice.map(r => k === 'log' ? Math.log(y[r]) : y[r]));
    const picks = choose(all, practice, fold, targets, count);
    let best = null;
    for (const link of links) for (const smooth of [0.0003, 0.003, 0.03]) {
      const parts = line(picks[link]), D = rowsFor(parts, practice, y), miss = [], gaps = [];
      for (let f = 0; f < 5; f++) {
        const a = D.rows.map((r, i) => i).filter(i => fold[D.rows[i]] !== f), b = D.rows.map((r, i) => i).filter(i => fold[D.rows[i]] === f);
        if (!b.length || a.length < 10) continue;
        const m = fit(parts, a.map(i => D.X[i]), a.map(i => D.y[i]), link, smooth);
        b.forEach(i => { const t = m.c + dot(D.X[i], m.w); gaps.push(Math.abs((link === 'log' ? Math.log(D.y[i]) : D.y[i]) - t));
          miss.push(link === 'logit' ? -Math.log(clamp(D.y[i] ? sigmoid(t) : 1 - sigmoid(t), 0.002, 1)) : Math.abs(D.y[i] - answerOf(link, t))); });
      }
      const e = mean(miss) / (smooth === 0.03 ? 1.005 : 1);
      if (!best || e < best.e * 0.999) best = { e, link, smooth, parts, gap: quantile(sorted(gaps), 0.8) };
    }
    const { link, parts } = best, D = rowsFor(parts, study, y), m = fit(parts, D.X, D.y, link, best.smooth);
    const chart = pack(m, parts, link, best.gap, { type, yes, no });
    chart.lay = arrange(chart);

    // The test: lay the ruler for every hidden row and read where it crosses. First use of the hidden rows.
    const middle = quantile(sorted(D.y), 0.5), usual = mean(D.y) > 0.5 ? 1 : 0, tests = [];
    let skipped = 0;
    for (const r of hidden) {
      const values = parts.map(p => { const v = p.shape.col.values[r]; return p.shape.form === 'slide' ? v : markOf(p.shape, v); });
      if (values.some(v => v === null || v === -1)) { skipped++; continue; }
      const said = read(chart, values), t = { row: r, values, said, truth: y[r] };
      if (type === 'chance') { t.miss = (said > 0.5 ? 1 : 0) === y[r] ? 0 : 1; t.base = usual === y[r] ? 0 : 1; }
      else { t.miss = Math.abs(said - y[r]); t.base = Math.abs(middle - y[r]); t.near = Math.abs((link === 'log' ? Math.log(said) - Math.log(Math.max(y[r], 1e-12)) : said - y[r])) <= chart.gap; }
      tests.push(t);
    }
    const n = tests.length;
    if (n < 5) throw new Error('Too few hidden rows had both clues filled in to test it.');
    const gain = tests.map(t => t.base - t.miss), g = mean(gain), sd = Math.sqrt(sum(gain.map(x => (x - g) ** 2)) / (n - 1)), miss = mean(tests.map(t => t.miss)), base = mean(tests.map(t => t.base));
    chart.score = { n, study: D.rows.length, skipped, miss, base, near: type === 'chance' ? null : tests.filter(t => t.near).length / n, middle: type === 'chance' ? usual : middle,
      better: g > 0 && g > 1.65 * sd / Math.sqrt(n) && miss < 0.95 * base };
    return { chart, tests };
  }

  /* With few rows, the score depends a lot on which ones got hidden. Hide others and start over, a fixed number of times. */
  function retry(table, cols, opts) {
    const miss = [], tries = table.rows.length < 1000 ? 12 : 6; let ahead = 0;
    for (let seed = 2; seed < 2 + tries; seed++) {
      const { score } = learn(table, cols, { ...opts, seed }).chart;
      miss.push(score.miss); if (score.miss < score.base) ahead++;
    }
    const s = sorted(miss);
    return { tries: s.length, ahead, low: s[0], high: s[s.length - 1], middle: quantile(s, 0.5) };
  }

  // ---------- the finished chart: plain data, no rows ----------

  /* scale: { name, form: 'slide', log, knots, at } where at[i] is the height of knot i, or { name, form, names, cuts, at }. */
  function pack(m, parts, link, gap, answer) {
    const scales = parts.map(({ shape: s, at }) => {
      const w = Array.from(m.w.slice(at, at + s.size));
      if (s.form === 'slide') { const h = [0]; w.forEach(x => h.push(h[h.length - 1] + x)); return { id: s.col.id, name: s.col.name, form: 'slide', log: s.log, whole: s.col.values.every(v => v === null || Number.isInteger(v)), knots: s.knots, at: h }; }
      return { id: s.col.id, name: s.col.name, form: s.form, names: s.names, cuts: s.cuts, rest: s.rest, at: w };
    });
    return { scales, link, base: m.c, gap, answer };
  }

  /* Height of a value on a clue's scale: a smooth curve through the knots that never turns back (Fritsch-Carlson). */
  function height(s, v) {
    if (s.form !== 'slide') return s.at[v];
    const k = s.knots, h = s.at, n = k.length - 1, x = clamp(s.log ? (v > 0 ? Math.log(v) : k[0]) : v, k[0], k[n]);
    let i = 0; while (i < n - 1 && x > k[i + 1]) i++;
    const slope = j => (h[j + 1] - h[j]) / (k[j + 1] - k[j]);
    const tangent = j => { if (j === 0) return slope(0); if (j === n) return slope(n - 1); const a = slope(j - 1), b = slope(j); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
    const d = k[i + 1] - k[i], t = (x - k[i]) / d, u = 1 - t;
    return h[i] * u * u * (1 + 2 * t) + h[i + 1] * t * t * (3 - 2 * t) + d * t * u * (tangent(i) * u - tangent(i + 1) * t);
  }
  const span = s => s.form === 'slide' ? [s.log ? Math.exp(s.knots[0]) : s.knots[0], s.log ? Math.exp(s.knots[s.knots.length - 1]) : s.knots[s.knots.length - 1]] : [0, s.names.length - 1];
  function valueAt(s, h) { // the reverse: which value sits at this height
    if (s.form !== 'slide') { let b = 0; s.at.forEach((a, i) => { if (Math.abs(a - h) < Math.abs(s.at[b] - h)) b = i; }); return b; }
    let [a, b] = span(s); const up = height(s, b) > height(s, a);
    for (let i = 0; i < 50; i++) { const m = s.log ? Math.sqrt(a * b) : (a + b) / 2; if ((height(s, m) < h) === up) a = m; else b = m; }
    return (a + b) / 2;
  }

  /* Where the upright lines stand, as fractions of the width, and how much each is stretched.
     If line R stands a fraction t of the way from P to C, the ruler gives R = (1 - t)·P + t·C. For that to be
     "P plus C" the two must be stretched by k and k(1 - t)/t. So the spacing between lines is part of the sum. */
  function arrange(chart, beside = []) {
    const lo = chart.scales.map(s => Math.min(...s.at)), hi = chart.scales.map(s => Math.max(...s.at)), range = lo.map((l, i) => Math.max(hi[i] - l, 1e-9));
    const GAP = chart.scales.length === 2 ? 0.34 : 0.17, [toAnswer = GAP, toLast = GAP] = beside; let best = null;
    const consider = (x, pivots) => { // x: clue lines, pivots: lines the ruler crosses, the last is the answer
      const k = [1]; let kp = 1, xp = x[0];
      pivots.forEach((p, i) => { const t = (p - xp) / (x[i + 1] - xp); k.push(kp * (1 - t) / t); kp *= 1 - t; xp = p; });
      const M = 1 / Math.max(...k.map((a, i) => a * range[i])), sizes = k.map((a, i) => a * range[i] * M);
      const score = Math.log(kp * M * sum(range)) + 0.4 * Math.log(Math.min(...sizes));
      if (!best || score > best.score + 1e-9) best = { score, x, pivots, k: k.map(a => a * M), kp: kp * M };
    };
    if (range.length === 2) for (let p = GAP; p <= 1 - GAP + 1e-9; p += 0.01) consider([0, 1], [p]);
    else for (let p = GAP; p < 1; p += 0.01) for (let b = p + GAP; b < 1; b += 0.01) for (let q = b + toAnswer; q <= 1 - toLast + 1e-9; q += 0.01) consider([0, b, 1], [p, q]);
    const mid = lo.map((l, i) => (l + hi[i]) / 2), ks = [];
    let kp = best.k[0]; best.pivots.forEach((_, i) => { kp = 1 / (1 / kp + 1 / best.k[i + 1]); ks.push(kp); });
    return { x: best.x, pivots: best.pivots, k: best.k, ks, mid, whole: chart.base + sum(mid), lo, hi };
  }
  /* Heights run from -0.5 (bottom) to 0.5 (top). */
  const clueY = (chart, i, v) => (height(chart.scales[i], v) - chart.lay.mid[i]) * chart.lay.k[i];
  const toScale = (chart, a) => chart.link === 'log' ? Math.log(a) : chart.link === 'logit' ? Math.log(a / (1 - a)) : a;
  const answerY = (chart, a) => (toScale(chart, a) - chart.lay.whole) * chart.lay.ks[chart.lay.ks.length - 1];
  const answerAt = (chart, y) => answerOf(chart.link, y / chart.lay.ks[chart.lay.ks.length - 1] + chart.lay.whole);
  const cross = (x1, y1, x2, y2, x) => y1 + (y2 - y1) * (x - x1) / (x2 - x1);

  /* Lays the ruler. Every reading on the page and in the score comes from this, not from the formula. */
  function lay(chart, values) {
    const { x, pivots } = chart.lay, ys = values.map((v, i) => clueY(chart, i, v)), at = [];
    let px = x[0], py = ys[0];
    pivots.forEach((p, i) => { py = cross(px, py, x[i + 1], ys[i + 1], p); px = p; at.push(py); });
    return { ys, at };
  }
  const read = (chart, values) => { const l = lay(chart, values).at; return answerAt(chart, l[l.length - 1]); };
  /* Backwards: keep the answer and every other clue, and see where the ruler hits clue i. */
  function back(chart, values, i, y) {
    const { x, pivots, k, mid } = chart.lay, ys = values.map((v, j) => clueY(chart, j, v));
    let t = y;
    for (let p = pivots.length - 1; p >= 0; p--) {
      const right = x[p + 1];
      if (i === p + 1) { let px = x[0], py = ys[0]; for (let q = 0; q < p; q++) { py = cross(px, py, x[q + 1], ys[q + 1], pivots[q]); px = pivots[q]; } t = cross(px, py, pivots[p], t, right); return valueAt(chart.scales[i], t / k[i] + mid[i]); }
      t = cross(right, ys[p + 1], pivots[p], t, p ? pivots[p - 1] : x[0]);
    }
    return valueAt(chart.scales[0], t / k[0] + mid[0]);
  }

  return { parseTable, readColumns, learn, retry, say, tidy, height, span, valueAt, clueY, answerY, answerAt, lay, read, back, arrange, markOf, random };
});
