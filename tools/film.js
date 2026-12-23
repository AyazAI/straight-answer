// Films the demo: node tools/film.js <folder for frames> [part] [parts]   (needs Playwright)
// Every number on the sheet comes from the page itself. Only the captions are added here.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'), path = require('path'), fs = require('fs');
const [out, part = 0, parts = 1] = process.argv.slice(2), FPS = 30, END = 29500;

function build() {
  const st = document.createElement('div'); st.id = 'film';
  st.innerHTML = `<style>
    body>*:not(#film){display:none!important}
    #film{position:fixed;inset:0;background:#ffc400;overflow:hidden;color:#17205c}
    #film .cap{position:absolute;left:70px;top:0;bottom:0;width:480px;display:flex;align-items:center;font-size:70px;line-height:1.14;-webkit-text-stroke:.045em currentColor;white-space:pre-line}
    #film .sheet{position:absolute;left:590px;top:84px;width:1290px;height:912px;background:#fff;box-shadow:0 2px 2px #7a5b00,8px 20px 40px #a37a00aa}
    #film .sheet svg{width:100%;height:100%;display:block}
    #film pre{position:absolute;inset:0;margin:0;padding:34px 44px;font:500 27px/1.5 ui-monospace,"DejaVu Sans Mono",monospace;-webkit-text-stroke:0;overflow:hidden;background:#fff}
    #film .end{position:absolute;inset:0;background:#ffc400;text-align:center;padding-top:300px}
    #film .end b{display:block;font-weight:400;font-size:210px;line-height:1;-webkit-text-stroke:.05em currentColor}
    #film .end p{font-size:62px;line-height:1.4;margin:56px 0 0;-webkit-text-stroke:.03em currentColor}
  </style><div class="cap"><span></span></div><div class="sheet"><pre></pre></div><div class="end"><b>Straight Answer</b><p>Drop in a spreadsheet. Print the page.<br>No screen, no battery. Free and open source.</p></div>`;
  document.body.appendChild(st); const box = st.querySelector('.sheet'), cap = st.querySelector('.cap span'), pre = st.querySelector('pre'), end = st.querySelector('.end'); box.prepend(document.getElementById('sheet'));
  const play = () => view.svg.querySelector('.play'), clear = () => view.svg.querySelector('.threads').innerHTML = '', ease = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
  let on = null; const open = (k, reset) => { if (on !== k || reset) { openTable(TABLES[k], k, k); cancelAnimationFrame(timer); on = k; } };
  const glide = (from, to, k) => { set = to.map((v, i) => doc.chart.scales[i].form === 'slide' ? from[i] + (v - from[i]) * ease(k) : k < 0.5 ? from[i] : v); };
  const rows = TABLES.penguins.split('\n').slice(1).map(r => r.split(',').map((c, i) => c.padEnd([11, 11, 7, 7, 6, 7, 0][i])).join(''));
  const stop = [[205, 1], [190, 0], [222, 1], [197, 2]];
  const scenes = [
    [0, 'This is an AI.\n\nYou run it with a ruler.', t => { open('penguins'); const k = ease((t + 250) / 1000); set = [205 + (1 - k) * 24, 1]; drawRuler(); play().setAttribute('transform', `translate(0 ${70 * (1 - k)})`); }],
    [3000, 'Find the flipper length.\nFind the kind.\nRead the red line.', t => { open('penguins'); play().removeAttribute('transform'); const i = Math.min(2, Math.floor(t / 1250)); glide(stop[i], stop[i + 1], (t - i * 1250) / 750); drawRuler(); }],
    [7000, 'It used to be a spreadsheet.', t => { const n = Math.floor(ease(t / 2300) * (rows.length - 19)); pre.textContent = 'species    island     bill   depth  flip  mass   sex\n\n' + rows.slice(n, n + 19).join('\n'); }],
    [9500, 'It learned where every tick should go.', t => { open('penguins'); clear(); view.learned(1 - ease((t - 500) / 1700)); play().innerHTML = ''; }],
    [12500, 'Then it met 103 penguins it had never seen.', t => { open('penguins'); view.learned(0); threads(Math.ceil(clamp01((t - 200) / 2600) * tests.length)); }],
    [16000, 'Off by 300 g on average.\n\nAlways guessing the same: 600 g.', t => { open('penguins'); threads(tests.length); }],
    [18700, 'It runs backwards.\n\nWant 30 mpg in 1980? Read off the weight.', t => { open('cars'); clear(); lazy = 0; const y = a => Brain.answerY(doc.chart, a), k = ease((t - 700) / 1500); set = [3600, 80]; set[0] = Brain.back(doc.chart, set, 0, y(20) + (y(30) - y(20)) * k); drawRuler(); }],
    [22200, 'Three clues?\n\nLay it twice.', t => { open('diamonds'); const c = doc.chart.scales, at = (i, n) => c[i].form === 'slide' ? n : c[i].names.indexOf(n); glide([0.5, at(1, 'SI1'), at(2, 'G')], [1.2, at(1, 'VVS2'), at(2, 'E')], (t - 500) / 1200); drawRuler(); }],
    [24700, 'And if your data has no answer, it says so.', t => { open('tips'); drawRuler(); const s = view.svg.querySelector('.stamp'), k = clamp01((t - 700) / 180); s.dataset.t = s.dataset.t || s.getAttribute('transform'); s.setAttribute('transform', s.dataset.t.replace(/scale\(.*/, `scale(${0.95 * (2.2 - 1.2 * k)})`)); s.setAttribute('opacity', k); }],
    [27000, '', () => {}]];
  window.film = t => { const i = scenes.filter(s => t >= s[0]).length - 1, s = scenes[i]; cap.textContent = s[1]; pre.style.display = i === 2 ? '' : 'none'; end.style.display = i === 9 ? '' : 'none'; s[2](t - s[0]); };
}
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
  p.on('pageerror', e => { console.error(e); process.exit(1); });
  await p.goto('file://' + path.join(__dirname, '..', 'index.html')); await p.waitForFunction(() => view && document.fonts.check('20px "Straight Lettering"')); await p.evaluate(build); fs.mkdirSync(out, { recursive: true });
  if (process.env.STILLS) for (const t of process.env.STILLS.split(',')) { await p.evaluate(t => film(t), +t); await p.screenshot({ path: `${out}/still-${t}.jpg`, type: 'jpeg', quality: 85 }); }
  else for (let f = +part; f < END / 1000 * FPS; f += +parts) { await p.evaluate(t => film(t), f * 1000 / FPS); await p.screenshot({ path: `${out}/${String(f).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 93 }); }
  await b.close();
})();
