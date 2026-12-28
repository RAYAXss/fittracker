/* Construit www/ : la même interface que le serveur Flask, avec le moteur local et toutes les ressources embarquées. */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url)), racine = path.join(ici, '..'), www = path.join(ici, 'www');
const lire = f => fs.readFileSync(path.join(racine, f), 'utf8'), ecrire = (f, t) => { fs.mkdirSync(path.dirname(path.join(www, f)), { recursive: true }); fs.writeFileSync(path.join(www, f), t); };
fs.rmSync(www, { recursive: true, force: true }); // dossier généré
fs.cpSync(path.join(racine, 'static'), path.join(www, 'static'), { recursive: true });

// Données de départ : exercices et programmes versionnés, charges de départ de training.py
const depart = Object.fromEntries([...lire('training.py').match(/START = \{([\s\S]*?)\n\}/)[1].matchAll(/"([^"]+)": ([\d.]+)/g)].map(m => [m[1], +m[2]]));
const base = { exercises: JSON.parse(lire('data/exercises.json')), programs: JSON.parse(lire('data/programs.json')), depart };
if (Object.keys(depart).length < 20) throw new Error('Charges de départ introuvables dans training.py');
ecrire('static/js/base.js', `window.FT_LOCAL=true;window.FT_BASE=${JSON.stringify(base)};`);
await build({ entryPoints: [path.join(ici, 'natif.js')], outfile: path.join(www, 'static/js/natif.js'), bundle: true, minify: true, format: 'iife', target: ['safari16', 'chrome100'], logLevel: 'warning' });

// Polices et graphiques embarqués : rien n'est chargé depuis Internet
const nm = f => path.join(ici, 'node_modules', f);
for (const p of ['manrope', 'unbounded']) fs.cpSync(nm(`@fontsource-variable/${p}/files/${p}-latin-wght-normal.woff2`), path.join(www, `static/fonts/${p}.woff2`));
ecrire('static/css/polices.css', ['Manrope', 'Unbounded'].map(n => `@font-face{font-family:'${n}';src:url(../fonts/${n.toLowerCase()}.woff2) format('woff2');font-weight:200 900;font-display:swap}`).join('\n'));
fs.cpSync(nm('plotly.js-cartesian-dist-min/plotly-cartesian.min.js'), path.join(www, 'static/js/plotly.js'));

let h = lire('templates/index.html').replace(/\{%\s*include "([^"]+)"\s*%\}/g, (_, f) => lire('templates/' + f));
const mettre = (re, par) => { if (!re.test(h)) throw new Error('Introuvable dans index.html : ' + re); h = h.replace(re, par); };
mettre(/<link rel="manifest"[^>]*>/, '<link rel="manifest" href="static/manifest.webmanifest">');
mettre(/<link href="https:\/\/fonts[^>]*>/, '<link rel="stylesheet" href="static/css/polices.css">');
mettre(/<script defer src="https:\/\/cdnjs[^>]*><\/script>/, '<script defer src="static/js/plotly.js"></script>\n<script src="static/js/base.js"></script>\n<script src="static/js/natif.js"></script>\n<script src="static/js/local.js"></script>');
h = h.replace(/(["(])\/static\//g, '$1static/');
if (/\{[%{]/.test(h)) throw new Error('Gabarit Jinja non remplacé');
ecrire('index.html', h);
fs.cpSync(path.join(ici, 'confidentialite.html'), path.join(www, 'privacypolicy.html'));
console.log('www/ prêt :', Math.round(fs.readdirSync(www, { recursive: true }).reduce((s, f) => { const x = fs.statSync(path.join(www, f)); return s + (x.isFile() ? x.size : 0); }, 0) / 1024), 'Ko');
