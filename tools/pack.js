// Puts the font, the drawing and the example tables into packed.js, and everything into one file: node tools/pack.js
const fs = require('fs'), path = require('path'), at = f => path.join(__dirname, '..', f), read = f => fs.readFileSync(at(f), 'utf8');
const font = fs.readFileSync(at('font/straight-lettering.woff2')).toString('base64'), tables = {};
for (const f of fs.readdirSync(at('data')).sort()) tables[f.replace('.csv', '')] = read('data/' + f).trim();
fs.writeFileSync(at('packed.js'), `// made by tools/pack.js\nconst FONTS = '@font-face{font-family:"Straight Lettering";src:url(data:font/woff2;base64,${font})}';\n${read('tools/art.js')}const TABLES = ${JSON.stringify(tables)};\n`);
let html = read('index.html').replace('<link rel="stylesheet" href="style.css">', () => `<style>${read('style.css')}</style>`);
html = html.replace(/<script src="(.+?)"><\/script>/g, (_, f) => `<script>${read(f).replace(/<\/script/g, '<\\/script')}</script>`);
fs.writeFileSync(process.argv[2] || at('straight-answer.html'), html);
