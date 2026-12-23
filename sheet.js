/* Draws the chart in millimetres, so what comes out of the printer has the same geometry the score was measured on. */
const Sheet = (() => {
  'use strict';
  const INK = '#17205c', RED = '#e0301e', FONT = 'Straight Lettering, sans-serif';
  const PAPERS = { A4: [297, 210], Letter: [279.4, 215.9], A6: [148, 105] };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const r2 = v => Math.round(v * 100) / 100;
  let ruler2d;
  const width = (t, size) => { ruler2d = ruler2d || document.createElement('canvas').getContext('2d'); ruler2d.font = '100px "Straight Lettering"'; return ruler2d.measureText(t).width * size / 100; };
  function wrap(t, size, max, most = 9) {
    const lines = ['']; for (const w of String(t).split(' ')) { const l = lines[lines.length - 1], n = l ? l + ' ' + w : w; if (!l || width(n, size) <= max) lines[lines.length - 1] = n; else lines.push(w); }
    if (lines.length > most) { lines.length = most; lines[most - 1] += '…'; }
    return lines;
  }
  const text = (x, y, t, size, o = {}) => `<text x="${r2(x)}" y="${r2(y)}" font-size="${size}" fill="${o.fill || INK}" stroke="${o.fill || INK}" stroke-width="${o.bold ? size * 0.045 : size * 0.008}" stroke-linejoin="round" text-anchor="${o.end || 'start'}">${esc(t)}</text>`;
  const rule = (x1, y1, x2, y2, w, c = INK) => `<path d="M${r2(x1)} ${r2(y1)}L${r2(x2)} ${r2(y2)}" stroke="${c}" stroke-width="${w}"/>`;

  // ---------- ticks ----------

  /* Splits each gap between two ticks into 10, 5 or 2, as finely as the drawn spacing allows. */
  function split(gaps, pos, lo, hi, min, whole, some) {
    const points = [], next = [];
    for (const [a, b] of gaps) {
      if (b <= lo || a >= hi) continue; // off the end of the scale
      const w = b - a, lead = Math.round(w / Math.pow(10, Math.floor(Math.log10(w) + 1e-9)));
      let done = false;
      // even splits first; next to zero also 1-2-5, the way slide rules do it
      const even = (lead === 5 ? [5] : lead === 2 ? [2] : lead === 3 ? [3] : [10, 5, 2]).map(n => Array.from({ length: n + 1 }, (_, i) => i / n));
      const ways = a !== 0 && b !== 0 ? even : [...even.slice(0, 2), ...(lead === 5 ? [[0, 0.2, 0.4, 1], [0, 0.2, 1]] : lead === 1 ? [[0, 0.1, 0.2, 0.5, 1], [0, 0.1, 0.5, 1], [0, 0.1, 1]] : []).map(q => a === 0 ? q : q.map(v => 1 - v).reverse()), ...even.slice(2)];
      for (const way of ways) {
        const all = way.map(q => Brain.tidy(a + w * q)), n = way.length - 1, on = all.filter(v => v >= lo - 1e-9 && v <= hi + 1e-9);
        if (whole && all.some(v => Math.abs(v - Math.round(v)) > 1e-6)) continue;
        if (on.some((v, i) => i && Math.abs(pos(v) - pos(on[i - 1])) < min)) continue;
        points.push(...all.slice(1, -1).filter(v => v >= lo - 1e-9 && v <= hi + 1e-9));
        for (let i = 0; i < n; i++) next.push([all[i], all[i + 1]]);
        done = true; break;
      }
      if (!done && some) for (let v = a + 1, last = pos(a); v < b; v++) if (v >= lo && v <= hi && Math.abs(pos(v) - last) >= min * 0.8 && Math.abs(pos(v) - pos(b)) >= min * 0.8) { points.push(v); last = pos(v); }
      if (!done) next.push([a, b]);
    }
    return { points, next };
  }
  function ticks(lo, hi, pos, minLabel, minTick, whole) {
    const S = Math.pow(10, Math.ceil(Math.log10(Math.max(Math.abs(lo), Math.abs(hi), 1e-9)) - 1e-9));
    let gaps = lo < 0 ? [[-S, 0], [0, S]] : [[0, S]]; const label = [-S, 0, S].filter(v => v >= lo && v <= hi), mid = [], small = [];
    for (let i = 0; i < 9; i++) { const s = split(gaps, pos, lo, hi, minLabel, whole); gaps = s.next; label.push(...s.points); if (!s.points.length && label.length > 1) break; }
    let s = split(gaps, pos, lo, hi, minTick, whole, whole && hi - lo < 200); mid.push(...s.points);
    for (let i = 0; i < 2; i++) { s = split(s.next, pos, lo, hi, minTick, whole); small.push(...s.points); }
    return { label, mid, small };
  }
  function chanceTicks(lo, hi, pos, minLabel) {
    const label = [], mid = [];
    for (const v of [50, 10, 90, 1, 99, 30, 70, 20, 80, 40, 60, 5, 95, 2, 98, 0.1, 99.9]) if (v / 100 >= lo && v / 100 <= hi && label.every(q => Math.abs(pos(q / 100) - pos(v / 100)) >= minLabel)) label.push(v);
    for (let v = 1; v < 100; v++) if (v / 100 >= lo && v / 100 <= hi && !label.includes(v) && Math.abs(pos(v / 100) - pos(v / 100 + (v < 50 ? 0.01 : -0.01))) > 0.7) mid.push(v);
    return { label: label.map(v => v / 100), mid: mid.map(v => v / 100), small: [] };
  }
  /* Moves labels apart just enough to be readable. Input and output in drawing order. */
  function spread(ys, gap, top, bottom) {
    const order = ys.map((y, i) => i).sort((a, b) => ys[a] - ys[b]), out = ys.slice();
    for (let k = 0; k < 200; k++) {
      let moved = false;
      for (let i = 1; i < order.length; i++) { const a = order[i - 1], b = order[i], d = gap - (out[b] - out[a]); if (d > 0.01) { out[a] -= d / 2; out[b] += d / 2; moved = true; } }
      if (out[order[0]] < top) { out[order[0]] = top; moved = true; }
      const l = order[order.length - 1]; if (out[l] > bottom) { out[l] = bottom; moved = true; }
      if (!moved) break;
    }
    return out;
  }

  // ---------- the sheet ----------

  /* d: { chart, title, names[], answerName, unit, prefix, units[], noun, luck, caution, art }. Returns the geometry the page needs. */
  function draw(svg, d, paper, turn) {
    const { chart } = d, n = chart.scales.length, small = paper === 'A6', u = small ? 0.72 : 1;
    const wide = turn === 'wide'; let [W, H] = PAPERS[paper]; if (!wide) [W, H] = [H, W];
    const m = 12 * u, side = wide && !small ? 66 : 0, T = { tick: 3.9 * u, name: 5 * u, title: 11 * u, body: 4.1 * u };
    const room = Math.max(17, ...[0, n - 1].map(i => chart.scales[i].form === 'slide' ? 15 : Math.min(34, 8 + Math.max(...chart.scales[i].names.map(t => width(t, T.tick)))))) * (small ? 0.85 : 1);
    const right = W - m - side - (side ? 5 : 0), titleLines = (() => { for (let s = T.title; ; s *= 0.9) { const l = wrap(d.title, s, right - m); if (l.length <= (wide ? 1 : 2) || s < T.title * 0.5) return { l, s }; } })();
    let y = m + titleLines.s * 0.8, out = `<rect width="${W}" height="${H}" fill="#fff"/>`;
    out += `<g class="edit" data-edit="title" tabindex="0" role="button" aria-label="Change the title">` + titleLines.l.map((t, i) => text(m, y + i * titleLines.s * 1.1, t, titleLines.s, { bold: true })).join('') + '</g>';
    y += (titleLines.l.length - 1) * titleLines.s * 1.1 + 7.5 * u;
    const how = n === 2 ? 'Lay a ruler from 1 to 2. The answer is where it crosses the red line.'
      : 'Lay a ruler from 1 to 2 and mark where it crosses the dashed line. Lay it again from the mark to 3. The answer is on the red line.';
    const hl = wrap(how, T.body, right - m); hl.forEach((t, i) => out += text(m, y + i * T.body * 1.3, t, T.body)); y += (hl.length - 1) * T.body * 1.3;

    // three clues: leave room for the words beside the middle line and beside the answer line
    const B = chart.scales[1], beside = n === 3 ? [B.form === 'slide' ? 15 * u : 9 * u + Math.max(...B.names.map(t => width(t, T.tick))), 24 * u].map(w => Math.max(0.17, w / (right - 2 * room - m))) : [];
    const L = chart.lay = Brain.arrange(chart, beside);
    const x0 = m + room, x1 = right - room, X = f => x0 + f * (x1 - x0), nameW = (x1 - x0) * (n === 2 ? 0.36 : 0.235);
    const heads = [...chart.scales.map((s, i) => wrap(d.names[i], T.name, i === 0 || i === n - 1 ? 2 * room + 6 * u : nameW, 3)), wrap(d.answerName, T.name * 1.1, nameW, 3)];
    const headH = Math.max(...heads.map(h => h.length)) * T.name * 1.15 + 8.5 * u;
    const block = side ? 0 : small ? 25 : 43, top = y + 6 * u + headH, bottom = H - m - block - 3 * u, Hc = bottom - top, Y = h => (top + bottom) / 2 - h * Hc;

    const heading = (x, lines, no, key, end) => {
      const c = key === 'answer' ? RED : INK, s = key === 'answer' ? T.name * 1.1 : T.name; let g = `<g class="edit" data-edit="${key}" tabindex="0" role="button" aria-label="Change this name">`;
      const b = top - 4 * u - (no ? 7.2 * u : 0);
      lines.forEach((t, i) => g += text(x, b - (lines.length - 1 - i) * s * 1.13, t, s, { end: 'middle', fill: c, bold: true })); g += '</g>';
      if (no) g += `<circle cx="${r2(x)}" cy="${r2(top - 6.2 * u)}" r="${2.9 * u}" fill="${INK}"/>` + text(x, top - 6.2 * u + 1.35 * u, no, 3.9 * u, { end: 'middle', fill: '#fff', bold: true });
      return g;
    };
    /* where: function from height in [-.5,.5]; `even` (0 to 1) blends from evenly spaced ticks to the learned ones */
    const scaleSvg = (i, even) => {
      const s = chart.scales[i], x = X(L.x[i]), left = i === 0, dir = left ? -1 : 1; let g = '';
      const h = v => Brain.clueY(chart, i, v), ends = s.form === 'slide' ? Brain.span(s) : null;
      if (ends) {
        const [a, b] = ends, up = h(b) > h(a) ? 1 : -1, f = s.log ? Math.log : v => v, size = Math.abs(h(b) - h(a));
        const flat = v => up * size * ((f(v) - f(a)) / (f(b) - f(a)) - 0.5), pos = v => Y(h(v)), at = v => Y(h(v) * (1 - even) + flat(v) * even);
        const t = ticks(a, b, pos, 6.2 * u, 1.15 * u, s.whole);
        g += rule(x, at(a), x, at(b), 0.45 * u);
        const seen = new Set();
        [[t.label, 4.2, 0.4], [t.mid, 2.8, 0.26], [t.small, 1.7, 0.2]].forEach(([list, len, w]) => list.forEach(v => { if (seen.has(v)) return; seen.add(v); g += rule(x, at(v), x + dir * len * u, at(v), w * u); }));
        t.label.forEach(v => g += text(x + dir * 5.6 * u, at(v) + T.tick * 0.35, plain(v, s.whole && a > 1000 && b < 2200), T.tick, { end: left ? 'end' : 'start' }));
      } else {
        const ys = s.names.map((_, j) => Y(h(j))), ls = spread(ys, T.tick * 1.25, top - 2 * u, bottom + 2 * u), a = Math.min(...ys), b = Math.max(...ys);
        const mid = (a + b) / 2, ev = ys.map((v, j) => { const o = ys.map((_, k) => k).sort((p, q) => ys[p] - ys[q]).indexOf(j); return (a + (b - a) * (ys.length > 1 ? o / (ys.length - 1) : 0.5)) * even + v * (1 - even); });
        g += rule(x, a - 2 * u, x, b + 2 * u, 0.45 * u) ;
        s.names.forEach((t, j) => { const ly = ls[j] * (1 - even) + ev[j] * even;
          g += `<circle cx="${r2(x)}" cy="${r2(ev[j])}" r="${1.15 * u}" fill="#fff" stroke="${INK}" stroke-width="${0.5 * u}"/><path d="M${r2(x + dir * 1.2 * u)} ${r2(ev[j])}L${r2(x + dir * 4 * u)} ${r2(ly)}L${r2(x + dir * 5 * u)} ${r2(ly)}" fill="none" stroke="${INK}" stroke-width="${0.22 * u}"/>` + text(x + dir * 5.8 * u, ly + T.tick * 0.35, wrap(t, T.tick, 32, 1)[0], T.tick, { end: left ? 'end' : 'start' }); });
      }
      return g;
    };
    const total = chart.scales.reduce((q, s, i) => q + (L.hi[i] - L.lo[i]), 0) * L.ks[L.ks.length - 1] / 2, ax = X(L.pivots[L.pivots.length - 1]);
    const aLo = Brain.answerAt(chart, -total), aHi = Brain.answerAt(chart, total), aPos = v => Y(Brain.answerY(chart, v)), chance = chart.link === 'logit';
    const at = chance ? chanceTicks(aLo, aHi, aPos, 6 * u) : ticks(aLo, aHi, aPos, 6.2 * u, 1.15 * u);
    let ans = rule(ax, Y(-total), ax, Y(total), 0.9 * u, RED);
    [[at.label, 4.6, 0.5], [at.mid, 3, 0.3], [at.small, 1.9, 0.22]].forEach(([list, len, w]) => list.forEach(v => ans += rule(ax, aPos(v), ax + len * u, aPos(v), w * u, RED)));
    at.label.forEach(v => ans += text(ax + 5.9 * u, aPos(v) + T.tick * 0.37, chance ? Brain.say(v * 100) + '%' : d.prefix + Brain.say(v), T.tick * 1.08, { fill: RED, bold: true }));
    let pivot = '';
    L.pivots.slice(0, -1).forEach(p => pivot += `<path d="M${r2(X(p))} ${r2(top)}V${r2(bottom)}" stroke="${INK}" stroke-width="${0.4 * u}" stroke-dasharray="${2 * u} ${1.6 * u}"/>` + text(X(p), top - 3.4 * u, 'mark', T.tick, { end: 'middle' }));

    out += '<g class="scales"></g>' + pivot + ans + heads.map((h, i) => i < n ? heading(X(L.x[i]), h, i + 1, 'n' + i) : heading(ax, h, 0, 'answer')).join('');

    // ---------- the title block, like the corner of an engineering drawing ----------
    const s = chart.score, money = v => amount(d, v), bar = chart.gap * L.ks[L.ks.length - 1] * Hc;
    const bx = side ? W - m - side : m, by = side ? m : H - m - block, bw = side || W - 2 * m, p = 3.4 * u; let bh = block;
    const big = chance ? `${Math.round(100 * (1 - s.miss))}% right` : `Off by ${money(s.miss)}`;
    const facts = [
      [chance ? `on ${s.n.toLocaleString('en')} ${d.noun} it never saw.` : `on average, on ${s.n.toLocaleString('en')} ${d.noun} it never saw.`],
      [chance ? `Always saying “${s.middle ? chart.answer.yes : chart.answer.no}”: ${Math.round(100 * (1 - s.base))}% right.` : `Always guessing ${money(s.middle)}: off by ${money(s.base)}.`]];
    if (d.luck) facts.push([chance ? `Other tries: usually ${Math.round(100 * (1 - d.luck.middle))}% right.` : `Other tries: usually off by ${money(d.luck.middle)}.`]);
    const barText = chance ? '' : 'Give or take: 8 in 10 land within this length of the ruler, up or down.';
    const barAt = (x, y, w) => { const b = Math.min(bar, w); return rule(x, y, x + b, y, 0.6 * u, RED) + rule(x, y - 1.6 * u, x, y + 1.6 * u, 0.6 * u, RED) + rule(x + b, y - 1.6 * u, x + b, y + 1.6 * u, 0.6 * u, RED); };
    const stampAt = (cx, cy, k) => { const [a, b, c] = d.caution ? ['FOR LEARNING', 'ONLY', INK] : s.better && !(d.luck && d.luck.ahead < 0.8 * d.luck.tries) ? ['STRAIGHT', 'ANSWER', RED] : ['NO STRAIGHT', 'ANSWER', INK];
      const w = Math.max(width(a, 6.4), width(b, 6.4)) + 9; return `<g class="stamp" transform="translate(${r2(cx)} ${r2(cy)}) rotate(-7) scale(${k})"><rect x="${-w / 2}" y="-9.4" width="${w}" height="18.8" rx="1.6" fill="#fff" stroke="${c}" stroke-width="1"/><rect x="${-w / 2 + 1.7}" y="-7.7" width="${w - 3.4}" height="15.4" rx=".7" fill="none" stroke="${c}" stroke-width=".35"/>` + text(0, -0.8, a, 6.4, { end: 'middle', fill: c, bold: true }) + text(0, 6, b, 6.4, { end: 'middle', fill: c, bold: true }) + '</g>'; };
    const fitBig = w => { let s = 8.6 * u; while (width(big, s) > w && s > 3) s *= 0.95; return s; };
    if (side) {
      let q = by + 3; if (d.art) { out += `<g transform="translate(${bx} ${by})">${d.art}</g>`; q = by + 86; out += rule(bx, q, bx + bw, q, 0.35); }
      const bs = fitBig(bw - 2 * p); q += 6 + bs * 0.7; out += text(bx + p, q, big, bs, { bold: true }); q += 6.5;
      facts.forEach(([t]) => { wrap(t, T.body, bw - 2 * p).forEach(l => { out += text(bx + p, q, l, T.body); q += T.body * 1.28; }); q += 1.6; });
      if (barText) { q += 2; out += barAt(bx + p, q, bw - 2 * p); q += 6.4; wrap(barText, T.body * 0.9, bw - 2 * p).forEach(l => { out += text(bx + p, q, l, T.body * 0.9); q += T.body * 1.15; }); }
      q += 13; out += stampAt(bx + bw / 2, q, 0.95); bh = q - by + 15;
    } else {
      const col = bw * (small ? 0.62 : 0.4), bs = fitBig(col - 2 * p); let q = by + 3.4 * u + bs * 0.8; out += text(bx + p, q, big, bs, { bold: true }); q += 6 * u; const f = small ? T.body * 0.88 : T.body;
      facts.forEach(([t]) => wrap(t, f, col - p * 1.3).forEach(l => { if (q < by + bh) out += text(bx + p, q, l, f); q += f * 1.24; }));
      if (barText && !small) { const cx = bx + col; q = by + 9; out += barAt(cx + 2, q, bw * 0.28); q += 7; wrap(barText, T.body * 0.92, bw * 0.29).forEach(l => { out += text(cx + 2, q, l, T.body * 0.92); q += T.body * 1.18; }); }
      out += stampAt(bx + bw * (small ? 0.81 : 0.845), by + bh * 0.5, small ? 0.62 : 0.93);
    }
    out += `<rect x="${bx}" y="${r2(by)}" width="${bw}" height="${r2(bh)}" fill="none" stroke="${INK}" stroke-width="${0.5 * u}"/>`;
    out += '<g class="threads"></g><g class="play"></g>';
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = out; svg.setAttribute('aria-label', d.title);
    const group = svg.querySelector('.scales'), learned = even => group.innerHTML = chart.scales.map((_, i) => scaleSvg(i, even)).join('');
    learned(0);
    return { W, H, u, X, Y, top, bottom, x: L.x.map(X), pivots: L.pivots.map(X), total, bar, toH: y => ((top + bottom) / 2 - y) / Hc, learned, svg, n };
  }
  const plain = (v, year) => year ? String(v) : Brain.say(v);
  function amount(d, v) { // a number with its unit, as precise as makes sense for this answer
    const size = Math.abs(d.typical || v), p = size > 0 ? Math.floor(Math.log10(size)) - 1 : 0, step = Math.pow(10, Math.max(-6, p));
    return d.prefix + Brain.say(Math.round(v / step) * step) + (d.unit ? (d.unit === '%' ? '' : '\u00a0') + d.unit : '');
  }
  return { draw, amount, text, width, INK, RED, FONT };
})();
