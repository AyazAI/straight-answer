// node test/test.js
const B = require('../brain.js'), fs = require('fs'), path = require('path');
let bad = 0; const ok = (name, yes, more = '') => { console.log((yes ? 'ok   ' : 'FAIL ') + name + (more ? '  ' + more : '')); if (!yes) bad++; };
const load = f => { const table = B.parseTable(fs.readFileSync(path.join(__dirname, '..', 'data', f + '.csv'), 'utf8')); return [table, B.readColumns(table)]; };
const csv = rows => { const table = B.parseTable(rows.map(r => r.join(',')).join('\n')); return [table, B.readColumns(table)]; };

// 1. The ruler gives the same answer as adding up the heights, on every example, and works backwards.
for (const [f, target] of [['penguins', 'body_mass_g'], ['penguins', 'sex'], ['taxi', 'minutes'], ['diamonds', 'price'], ['cars', 'mpg'], ['tips', 'tip_percent']]) for (const clues of [2, 3]) {
  const { chart: c, tests } = B.learn(...load(f), { target, clues }); let worst = 0, turned = 0, backwards = 0;
  for (const t of tests) {
    const sum = c.base + t.values.reduce((s, v, i) => s + B.height(c.scales[i], v), 0), plain = c.link === 'log' ? Math.exp(sum) : c.link === 'logit' ? 1 / (1 + Math.exp(-sum)) : sum;
    worst = Math.max(worst, Math.abs(t.said - plain) / (Math.abs(plain) + 1e-9));
    const l = B.lay(c, t.values).at, y = l[l.length - 1];
    c.scales.forEach((s, i) => { if (s.form !== 'slide') return; const again = t.values.slice(); again[i] = B.back(c, t.values, i, y); backwards = Math.max(backwards, Math.abs(B.lay(c, again).at.pop() - y)); });
  }
  for (const s of c.scales) if (s.form === 'slide') { const [a, b] = B.span(s); let last = B.height(s, a), up = B.height(s, b) > last; for (let i = 1; i <= 500; i++) { const h = B.height(s, a + (b - a) * i / 500); if (up ? h < last - 1e-9 : h > last + 1e-9) turned++; last = h; } }
  ok(`${f}: ${target}, ${clues} clues`, worst < 1e-9 && backwards < 1e-6 && !turned, `ruler error ${worst.toExponential(1)}, backwards ${backwards.toExponential(1)}`);
}

// 2. Hidden rows can't leak: scrambling their answers changes the score but not one tick.
{
  const [table, cols] = load('cars'), opts = { target: 'mpg', clues: 2, hide: 'last' }, a = B.learn(table, cols, opts), y = cols.find(c => c.id === 'mpg'), was = y.values.slice();
  a.tests.forEach((t, i) => y.values[t.row] = 10 + (i * 7919) % 40); const b = B.learn(table, cols, opts); y.values = was;
  ok('scrambled hidden answers leave the chart alone', JSON.stringify([a.chart.scales, a.chart.base, a.chart.gap]) === JSON.stringify([b.chart.scales, b.chart.base, b.chart.gap]) && b.chart.score.miss > 2 * a.chart.score.miss);
}

// 3. It can find a rule it isn't told about: volume of a cylinder, from width and height, with useless columns around it.
{
  const r = B.random(5), rows = [['width', 'height', 'luck', 'shoe', 'volume']]; for (let i = 0; i < 400; i++) { const w = 2 + 8 * r(), h = 3 + 20 * r(); rows.push([w.toFixed(2), h.toFixed(2), r().toFixed(2), (36 + 10 * r()).toFixed(0), (Math.PI * w * w / 4 * h).toFixed(1)]); }
  const { chart: c } = B.learn(...csv(rows), { target: 'volume' }), s = c.score; ok('finds width² × height by itself', c.link === 'log' && c.scales.map(q => q.id).sort().join() === 'height,width' && s.miss < 0.05 * s.base, `off by ${s.miss.toFixed(1)}, guessing is off by ${s.base.toFixed(0)}`);
}

// 4. Random noise should almost never earn the stamp.
{
  let stamped = 0; const N = 150, r = B.random(9);
  for (let k = 0; k < N; k++) { const rows = [['a', 'b', 'c', 'd', 'e']]; for (let i = 0; i < 150; i++) rows.push([r().toFixed(3), r().toFixed(3), 'xyz'[Math.floor(r() * 3)], r().toFixed(3), k % 2 ? r().toFixed(3) : r() < 0.5 ? 'yes' : 'no']);
    const t = csv(rows), o = { target: 'e' }, s = B.learn(...t, o).chart.score; if (s.better) { const l = B.retry(...t, o); if (l.ahead >= 0.8 * l.tries) stamped++; } }
  ok('noise gets no stamp', stamped <= N * 0.05, `${stamped} of ${N}`);
}

// 5. Awkward tables.
{
  const [, cols] = csv([['grade', 'cost', 'when'], ['VS1', '"$1,200"', '2026-01-02'], ['VS2', '$900', '2026-02-03'], ['SI1', '$15', '2026-03-04']]);
  ok('grades like VS1 are words and $1,200 is a number', cols[0].kind === 'choice' && cols[1].kind === 'number' && cols[1].values[0] === 1200);
  const says = (rows, o) => { try { B.learn(...csv(rows), o); return ''; } catch (e) { return e.message; } }, few = [['a', 'b', 'c'], ...Array.from({ length: 12 }, (_, i) => [i % 5, i * 3 % 7, i])];
  ok('too few rows is explained', /at least 30/.test(says(few, { target: 'a' })));
  const r = B.random(2), holes = [['a', 'b', 'c', 'same'], ...Array.from({ length: 200 }, () => { const a = r(), b = r(); return [r() < 0.2 ? '' : a.toFixed(3), r() < 0.2 ? 'NA' : b.toFixed(3), (a + b).toFixed(3), 1]; })];
  const h = B.learn(...csv(holes), { target: 'c' }).chart.score; ok('blanks are skipped, not guessed', h.better && h.skipped > 5, `${h.skipped} skipped`);
}
process.exit(bad ? 1 : 0);
