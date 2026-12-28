/* Joue les requêtes reçues sur l'entrée standard avec static/js/local.js et renvoie les réponses. Lancé par test_parite.py. */
import fs from 'node:fs';
import vm from 'node:vm';
const { base, requetes, codeLocal, google } = JSON.parse(fs.readFileSync(0, 'utf8')), mem = {}, appels = [];
const fetchFaux = async (url, o) => { appels.push({ url, cle: o.headers['x-goog-api-key'], corps: o.body ? JSON.parse(o.body) : null });
  const r = google.shift(); return new Response(JSON.stringify(r.corps), { status: r.statut }); };
const w = { FT_LOCAL: true, FT_BASE: base, fetch: fetchFaux };
const ctx = vm.createContext({ window: w, localStorage: { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } }, document: { documentElement: { classList: { add() {} } } }, URL, Response, AbortSignal, console, setTimeout, clearTimeout });
vm.runInContext(fs.readFileSync(codeLocal, 'utf8'), ctx);
const out = [];
for (const [m, url, corps] of requetes) { const r = await w.fetch(url, { method: m, ...(corps === null ? {} : { body: JSON.stringify(corps) }) }); out.push([r.status, await r.json()]); }
console.log(JSON.stringify({ out, appels }));
