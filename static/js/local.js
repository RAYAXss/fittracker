/* FitTracker sans serveur : dans l'app iPhone et Android, ce fichier répond aux adresses /api/… sur le téléphone.
   Les données restent sur l'appareil. Les calculs suivent app.py et training.py : tests/test_parite.py compare les deux. */
(() => {
'use strict';
if (!window.FT_LOCAL) return;
document.documentElement.classList.add('local');
const N = window.Natif || {}, reseau = window.fetch.bind(window);

/* ── Stockage ─────────────────────────────────────────────── */
const VIDE = { exercises: () => copie(window.FT_BASE.exercises), programs: () => copie(window.FT_BASE.programs), logs: () => [], config: () => ({}),
  nutrition: () => ({ profil: null, semaine: null, menus: null, jours: {}, poids: {}, hebdo: {}, sante: {} }) };
const copie = o => JSON.parse(JSON.stringify(o));
const coffre = N.coffre || { lire: async k => localStorage.getItem(k), ecrire: async (k, v) => localStorage.setItem(k, v) };
const D = {};
const pret = (async () => { for (const k in VIDE) { const v = await coffre.lire('ft-' + k); D[k] = v ? (k === 'nutrition' ? { ...VIDE[k](), ...JSON.parse(v) } : JSON.parse(v)) : VIDE[k](); } })();
const garder = k => coffre.ecrire('ft-' + k, JSON.stringify(D[k]));

/* ── Outils ───────────────────────────────────────────────── */
class Err extends Error { constructor(code, statut, message = '') { super(message || code); Object.assign(this, { code, statut, detail: message }); } }
const nid = () => Math.random().toString(16).slice(2, 10).padEnd(8, '0');
const deux = n => String(n).padStart(2, '0');
const jourLocal = (d = new Date()) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
const DATE = /^\d{4}-\d{2}-\d{2}$/, objet = o => !!o && typeof o === 'object' && !Array.isArray(o);
const parId = l => Object.fromEntries(l.map(x => [x.id, x]));
const seances = () => D.programs.flatMap(p => p.sessions);
const arr1 = n => Math.round(n * 10) / 10;
function semaineIso(s) {
  const [y, m, j] = s.slice(0, 10).split('-').map(Number), d = new Date(Date.UTC(y, m - 1, j));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const an = d.getUTCFullYear();
  return `${an}-W${deux(Math.ceil(((d - Date.UTC(an, 0, 1)) / 864e5 + 1) / 7))}`;
}

/* ── Entraînement (training.py) ───────────────────────────── */
const DEPART = window.FT_BASE.depart, BAS = ['Jambes', 'Fessiers', 'Mollets'];
const e1rm = (w, r) => !w || !r || r < 1 || r > 12 ? null : arr1(r === 1 ? w : w * (1 + r / 30));
const charge = kg => { const p = kg < 12 ? 1 : 2.5; return Math.max(1, Math.round(kg / p) * p); };
function fourchette(t) { const n = String(t || '').match(/\d+/g); return n && !String(t).toLowerCase().replace('reps', '').includes('s') ? [+n[0], +n[n.length - 1]] : null; }
function conseil(ex, cible) {
  if (!['free_weight', 'machine'].includes(ex.category)) return null;
  const bas = BAS.includes(ex.muscle_group), f = fourchette(cible), cle = l => (l.log_date || '') + ' ' + (l.created_at || '');
  for (const l of [...D.logs].sort((a, b) => cle(a) < cle(b) ? 1 : -1)) {
    const s = (l.sets || []).filter(x => x.exercise_id === ex.id && x.weight && x.reps);
    if (!s.length) continue;
    const top = Math.max(...s.map(x => x.weight)), r = s.filter(x => x.weight === top).map(x => x.reps), avant = `Dernière fois : ${top} kg × ${r.join('/')}`;
    if (f && Math.min(...r) >= f[1]) return { poids: top + (top < 12 ? 1 : bas ? 5 : 2.5), source: 'progression', texte: avant + '. Objectif atteint, on monte.' };
    if (f && Math.max(...r) < f[0]) return { poids: charge(top * .95), source: 'progression', texte: avant + ". Sous l'objectif, on allège." };
    return { poids: top, source: 'progression', texte: avant + '. Même charge, vise plus de répétitions.' };
  }
  const p = D.nutrition.profil || {};
  let c = DEPART[ex.name];
  if (!c || !p.poids) return null;
  if ((p.sexe || 'f') === 'f') c *= bas ? .75 : .6;
  if ((p.age || 0) >= 50) c *= .85;
  return { poids: charge(p.poids * c), source: 'corps', texte: "Point de départ estimé selon ton poids, ton sexe et ton âge. Ajuste si c'est trop lourd." };
}
const volume = l => (l.sets || []).reduce((a, s) => a + (s.weight || 0) * (s.reps || 0), 0);
function parJour() {
  const se = parId(seances()), tps = new Set(D.exercises.filter(e => e.category === 'cardio').map(e => e.id)), o = {};
  D.logs.forEach(l => {
    const s = se[l.session_id] || {}, min = l.duration_min || Math.min(180, Math.max(10, (l.sets || []).reduce((a, x) => a + (tps.has(x.exercise_id) ? x.reps || 0 : 3), 0)));
    (o[l.log_date.slice(0, 10)] ||= []).push({ nom: s.name || 'Séance libre', sport: s.sport || 'muscu', duree: min, series: (l.sets || []).length, volume: Math.round(volume(l)), ...(s.intens ? { intens: s.intens } : {}) });
  });
  return o;
}
function enrichir(logs) {
  const ex = parId(D.exercises), pr = parId(D.programs), se = parId(seances());
  return copie(logs).map(l => ({ ...l, program_name: pr[l.program_id]?.name || '', session_name: se[l.session_id]?.name || 'Séance libre',
    sets: (l.sets || []).map(s => ({ ...s, exercise_name: ex[s.exercise_id]?.name || '?', category: ex[s.exercise_id]?.category || '' })) }));
}
function records() {
  const ex = parId(D.exercises), o = {}, m1 = {}, kg = (D.nutrition.profil || {}).poids;
  D.logs.forEach(l => (l.sets || []).forEach(s => {
    const id = s.exercise_id, w = s.weight || 0, e = ex[id] || {}, m = e1rm(s.weight, s.reps);
    if (w > 0 && (!o[id] || w > o[id].max_weight)) o[id] = { exercise_id: id, exercise_name: e.name || '?', category: e.category || '', muscle_group: e.muscle_group || '', max_weight: w, reps_at_max: s.reps, last_performed: l.log_date.slice(0, 10) };
    if (m) m1[id] = Math.max(m, m1[id] || 0);
  }));
  return Object.values(o).map(r => ({ ...r, e1rm: m1[r.exercise_id] || null, ratio: kg && m1[r.exercise_id] ? Math.round(m1[r.exercise_id] / kg * 100) / 100 : null }))
    .sort((a, b) => a.exercise_name < b.exercise_name ? -1 : 1);
}

/* ── Graphiques (mêmes figures que app.py) ────────────────── */
const AXE = { gridcolor: '#3a2d30', linecolor: '#3a2d30', tickfont: { color: '#b9a5a7' }, zerolinecolor: '#3a2d30', automargin: true };
const fig = (titre, data, plus = {}) => ({ data, layout: { paper_bgcolor: '#231b1d', plot_bgcolor: '#231b1d', font: { family: 'Manrope, sans-serif', color: '#b9a5a7', size: 12 }, margin: { t: 50, b: 40, l: 50, r: 30 }, hovermode: 'x unified',
  hoverlabel: { bgcolor: '#2e2427', font: { color: '#f5eaea' }, bordercolor: '#3a2d30' }, legend: { bgcolor: '#1c1517', bordercolor: '#3a2d30', borderwidth: 1, font: { color: '#dccaca', size: 11 } },
  title: { text: titre, font: { color: '#f5eaea', size: 14 } }, xaxis: AXE, yaxis: AXE, ...plus } });
const COUL = ['#f0404a', '#f3d9c4', '#ffab5e', '#86c79a', '#d0709a', '#a83240', '#9fb0c4', '#c98a4b'];
const COULM = { Pectoraux: '#f0404a', Dos: '#f3d9c4', Jambes: '#86c79a', Épaules: '#ffab5e', Biceps: '#d0709a', Triceps: '#a83240', Fessiers: '#9fb0c4', Mollets: '#c98a4b', Abdominaux: '#7fb3a6', 'Full Body': '#f08fae' };
const GRAPH = {
  weekly_volume() {
    const v = {}, n = {};
    D.logs.forEach(l => { const w = semaineIso(l.log_date); n[w] = (n[w] || 0) + 1; v[w] = (v[w] || 0) + volume(l); });
    const s = Object.keys(n).sort().slice(-16), x = s.map(w => `S${w.split('-W')[1]} '${w.slice(2, 4)}`);
    if (!s.length) return {};
    return fig('Volume et séances par semaine', [
      { type: 'bar', x, y: s.map(w => Math.round(v[w])), name: 'Volume (kg)', marker: { color: '#f0404a', opacity: .85 } },
      { type: 'scatter', x, y: s.map(w => n[w]), name: 'Séances', mode: 'lines+markers', yaxis: 'y2', line: { color: '#f3d9c4', width: 2.5 }, marker: { color: '#f3d9c4', size: 7 } }],
      { yaxis2: { overlaying: 'y', side: 'right', tickfont: { color: '#f3d9c4' }, showgrid: false, dtick: 1, rangemode: 'tozero' }, legend: { orientation: 'h', y: -.2 } });
  },
  muscle_distribution() {
    const ex = parId(D.exercises), m = {};
    D.logs.forEach(l => (l.sets || []).forEach(s => { const g = ex[s.exercise_id]?.muscle_group || 'Autre'; m[g] = (m[g] || 0) + (s.weight || 0) * (s.reps || 0); }));
    const l = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8);
    return l.length ? fig('Répartition du volume par muscle', [{ type: 'pie', labels: l.map(x => x[0]), values: l.map(x => Math.round(x[1])), hole: .58, textinfo: 'label+percent', textfont: { size: 11 }, marker: { colors: COUL, line: { color: '#231b1d', width: 2 } } }], { showlegend: false }) : {};
  },
  heatmap() {
    const ex = parId(D.exercises), d = {};
    D.logs.forEach(l => { const w = d[semaineIso(l.log_date)] ||= {}; (l.sets || []).forEach(s => { const g = ex[s.exercise_id]?.muscle_group || 'Autre'; w[g] = (w[g] || 0) + (s.weight || 0) * (s.reps || 0); }); });
    const s = Object.keys(d).sort().slice(-14), m = [...new Set(s.flatMap(w => Object.keys(d[w])))].sort();
    return m.length ? fig('Volume par muscle et par semaine', [{ type: 'heatmap', x: s.map(w => 'S' + w.split('-W')[1]), y: m, z: m.map(g => s.map(w => Math.round(d[w][g] || 0))), colorscale: [[0, '#1c1517'], [.15, '#46232a'], [.5, '#f0404a'], [1, '#ffab5e']], colorbar: { tickfont: { color: '#b9a5a7', size: 10 }, title: { text: 'kg' } } }]) : {};
  },
  pr_bars() {
    const l = records().sort((a, b) => b.max_weight - a.max_weight).slice(0, 15);
    return l.length ? fig('Tes meilleurs records', [{ type: 'bar', orientation: 'h', y: l.map(r => r.exercise_name), x: l.map(r => r.max_weight), marker: { color: l.map(r => COULM[r.muscle_group] || '#b9a5a7'), opacity: .9 }, text: l.map(r => `  ${r.max_weight} kg`), textposition: 'outside', cliponaxis: false }], { height: Math.max(360, l.length * 30 + 90), hovermode: 'closest', yaxis: { ...AXE, autorange: 'reversed' } }) : {};
  },
  exercise_progress(id) {
    const ex = D.exercises.find(e => e.id === id), d = {};
    if (!ex) throw new Err('not_found', 404);
    D.logs.forEach(l => (l.sets || []).filter(s => s.exercise_id === id).forEach(s => { const j = d[l.log_date.slice(0, 10)] ||= { w: 0, r: 0, v: 0 }; j.w = Math.max(j.w, s.weight || 0); j.r = Math.max(j.r, s.reps || 0); j.v += (s.weight || 0) * (s.reps || 0); }));
    const x = Object.keys(d).sort(), cali = ex.category === 'calisthenics', c = cali ? '#86c79a' : '#f0404a';
    return x.length ? fig('Progression : ' + ex.name, [
      { type: 'scatter', mode: 'lines+markers', x, y: x.map(k => cali ? d[k].r : d[k].w), name: cali ? 'Reps max' : 'Poids max', line: { color: c, width: 2.5 }, marker: { color: c, size: 7 } },
      { type: 'bar', x, y: x.map(k => Math.round(d[k].v)), name: 'Volume', yaxis: 'y2', marker: { color: '#f3d9c4', opacity: .75 } }],
      { yaxis: { ...AXE, domain: [.46, 1] }, yaxis2: { ...AXE, domain: [0, .36] }, legend: { orientation: 'h', y: -.15 } }) : {};
  },
};

/* ── Santé (health.py) ────────────────────────────────────── */
function poidsProfil() { const n = D.nutrition, k = Object.keys(n.poids).sort().pop(); if (k && n.profil) n.profil.poids = n.poids[k].kg; }
function fusionnerSante(jours) {
  const n = D.nutrition, maj = new Date().toISOString();
  for (const k in jours) {
    if (!DATE.test(k)) continue;
    const { poids, seances: s, ...v } = jours[k], c = n.sante[k] ||= {};
    if (poids && (!n.poids[k] || n.poids[k].source === 'sante')) n.poids[k] = { date: k, kg: arr1(poids), source: 'sante' };
    for (const f in v) c[f] = f === 'pas' || f === 'kcal_actives' ? Math.max(c[f] || 0, v[f]) : v[f];
    if (s && s.length) c.seances = Object.values(Object.fromEntries([...(c.seances || []), ...s].map(w => [w.debut + w.nom, w]))).sort((a, b) => a.debut < b.debut ? -1 : 1);
    c.maj = maj;
  }
  poidsProfil();
}

/* ── IA (ai.py) ───────────────────────────────────────────── */
const MODELE = { google: 'gemini-flash-latest', claude: 'claude-opus-5-6' }, SECOURS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
const G = 'https://generativelanguage.googleapis.com/v1beta/';
const ia = () => D.config.ia ||= {}, cleIA = p => (ia().cles || {})[p] || '', modeleIA = p => (ia().modeles || {})[p] || MODELE[p];
const actif = () => cleIA(ia().fournisseur) ? ia().fournisseur : ['google', 'claude'].find(cleIA) || null;
const etatIA = () => ({ actif: actif(), fournisseurs: Object.fromEntries(['google', 'claude'].map(p => [p, { pret: !!cleIA(p), source: cleIA(p) ? 'app' : null, fin: cleIA(p).slice(-4), modele: modeleIA(p) }])) });
function causeGoogle(statut, detail) {
  const t = JSON.stringify(detail).toLowerCase();
  if (t.includes('api_key_invalid') || t.includes('api key not valid') || statut === 401) return 'not_granted';
  if (t.includes('leaked')) return 'key_leaked';
  if (t.includes('service_disabled') || t.includes('has not been used in project')) return 'api_disabled';
  if (t.includes('_blocked') || t.includes('are blocked')) return 'key_restricted';
  if (t.includes('location is not supported')) return 'region';
  if (statut === 429) return /limit: 0\b/.test(t) ? 'no_quota' : 'rate_limited';
  return statut === 403 ? 'not_granted' : statut === 404 ? 'bad_model' : statut >= 500 ? 'overloaded' : statut === 400 ? 'bad_request_ai' : 'fail';
}
async function google(chemin, cle, corps, ms = 85000) {
  let r;
  try { r = await reseau(G + chemin, { method: corps ? 'POST' : 'GET', headers: { 'x-goog-api-key': cle, ...(corps ? { 'Content-Type': 'application/json' } : {}) }, body: corps ? JSON.stringify(corps) : undefined, signal: AbortSignal.timeout(ms) }); }
  catch (e) { throw new Err(e.name === 'TimeoutError' ? 'timeout' : 'unreachable', 502, e.message); }
  const d = await r.json().catch(() => ({}));
  if (r.ok) return d;
  const x = (d && d.error) || {};
  throw new Err(causeGoogle(r.status, x), 502, `${x.message || 'Sans détail'} (HTTP ${r.status})`.slice(0, 300));
}
async function modelesIA(p, cle) {
  if (p === 'claude') { const c = await claude(cle, c => c.models.list({ limit: 100 })); return c.data.map(m => ({ id: m.id, nom: m.display_name })); }
  const o = []; let suite = '';
  for (let i = 0; i < 5; i++) {
    const d = await google('models?pageSize=200' + (suite ? '&pageToken=' + encodeURIComponent(suite) : ''), cle, null, 20000);
    (d.models || []).forEach(m => { const n = (m.name || '').replace(/^models\//, ''); if (n.startsWith('gemini-') && (m.supportedGenerationMethods || []).includes('generateContent') && !/tts|image|audio|live|embedding|robotics|computer/.test(n)) o.push({ id: n, nom: m.displayName || n }); });
    suite = d.nextPageToken; if (!suite) break;
  }
  return o;
}
async function demanderGoogle(prompt, images) {
  const contents = [{ role: 'user', parts: [...images.map(data => ({ inlineData: { mimeType: 'image/jpeg', data } })), { text: prompt }] }];
  const fin = Date.now() + 85000, reste = () => Math.max(5000, fin - Date.now());
  const reponse = async m => {
    for (const generationConfig of [{ responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'LOW' } }, null])
      try { return await google(`models/${m}:generateContent`, cleIA('google'), { contents, ...(generationConfig ? { generationConfig } : {}) }, reste()); }
      catch (e) { if (e.code !== 'bad_request_ai' || !generationConfig) throw e; }
  };
  let premiere = null;
  for (const m of new Set([modeleIA('google'), ...SECOURS])) for (let essai = 0; essai < 2; essai++) {
    let d;
    try { d = await reponse(m); }
    catch (e) {
      premiere ||= e;
      if (e.code === 'overloaded' && !essai && Date.now() < fin - 20000) { await new Promise(r => setTimeout(r, 1500)); continue; }
      if (['overloaded', 'rate_limited', 'no_quota', 'bad_model'].includes(e.code) && Date.now() < fin - 10000) break;
      throw premiere;
    }
    const c = (d.candidates || [{}])[0], text = (c.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join(''), truncated = c.finishReason === 'MAX_TOKENS';
    if (!text && !truncated) throw new Err('refused', 502, c.finishReason || d.promptFeedback?.blockReason || '');
    return { text, truncated, modele: m };
  }
  throw premiere;
}
async function claude(cle, appel) {
  const A = N.Anthropic;
  try { return await appel(new A({ apiKey: cle, dangerouslyAllowBrowser: true, timeout: 85000, maxRetries: 1 })); } // la clé est celle de la personne, sur son téléphone
  catch (e) {
    const s = e.status, code = e instanceof A.APIConnectionTimeoutError ? 'timeout' : e instanceof A.APIConnectionError ? 'unreachable' : s === 401 || s === 403 ? 'not_granted' : s === 429 ? 'rate_limited' : s === 404 ? 'bad_model' : s >= 500 ? 'overloaded' : 'fail';
    throw new Err(code, 502, String(e.message || '').slice(0, 300));
  }
}
async function demanderClaude(prompt, images) {
  const model = modeleIA('claude'), content = [...images.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text: prompt }];
  const plus = model.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
  const r = await claude(cleIA('claude'), c => c.beta.messages.create({ model, max_tokens: 16000, output_config: { effort: 'low' }, messages: [{ role: 'user', content }], ...plus }));
  if (r.stop_reason === 'refusal') throw new Err('refused', 502);
  return { text: r.content.filter(b => b.type === 'text').map(b => b.text).join(''), truncated: r.stop_reason === 'max_tokens', modele: model };
}
async function demander(prompt, images = []) { const p = actif(); if (!p) throw new Err('no_sample', 503); return p === 'google' ? demanderGoogle(prompt, images) : demanderClaude(prompt, images); }
async function testerIA() { try { return { ok: true, modele: (await demander('Réponds uniquement par ce JSON : {"ok": true}')).modele }; } catch (e) { return { ok: false, error: e.code || 'fail', message: e.detail || '' }; } }
async function reglerIA(b) {
  const p = b.fournisseur; let { modele } = b;
  if (!MODELE[p]) throw new Err('bad_request', 400, 'Fournisseur inconnu.');
  if (b.cle !== undefined) {
    const cle = String(b.cle).replace(/[\s\u200b-\u200d\u2060\ufeff"'«»]/g, '');
    if (!/^[\x21-\x7e]{10,400}$/.test(cle)) throw new Err('bad_key', 400, "Cette clé n'a pas le bon format.");
    const l = (await modelesIA(p, cle)).map(m => m.id);
    if (!l.length) throw new Err('bad_key', 400, 'Cette clé ne donne accès à aucun modèle utilisable.');
    if (!modele && !l.includes(modeleIA(p))) modele = l.find(x => x.includes('flash')) || l[0];
    (ia().cles ||= {})[p] = cle;
  } else if (!cleIA(p)) throw new Err('no_sample', 503, "Ajoute d'abord une clé.");
  ia().fournisseur = p; if (modele) (ia().modeles ||= {})[p] = modele;
  await garder('config'); return { ...etatIA(), test: await testerIA() };
}

/* ── Sauvegarde et export ─────────────────────────────────── */
const sauvegarde = () => ({ ...D.nutrition, entrainement: { exercises: D.exercises, programs: D.programs, logs: D.logs } });
async function restaurer(b) {
  const n = D.nutrition, K = ['jours', 'poids', 'hebdo', 'sante'], T = ['exercises', 'programs', 'logs'], e = b && b.entrainement;
  if (!objet(b) || ![...K, 'profil', 'semaine', 'menus', 'entrainement'].some(k => b[k])) throw new Err('bad_request', 400, "Ce fichier n'est pas une sauvegarde FitTracker.");
  for (const k of ['profil', 'semaine', 'menus', ...K, 'entrainement']) if (b[k] != null && !objet(b[k])) throw new Err('bad_request', 400, `Section « ${k} » invalide.`);
  for (const k of K) if (Object.entries(b[k] || {}).some(([d, v]) => !DATE.test(d) || !objet(v))) throw new Err('bad_request', 400, `Section « ${k} » invalide.`);
  if (e && T.some(k => e[k] && !(Array.isArray(e[k]) && e[k].every(x => objet(x) && typeof x.id === 'string')))) throw new Err('bad_request', 400, 'Section « entrainement » invalide.');
  ['profil', 'semaine', 'menus'].forEach(k => { if (b[k]) n[k] = b[k]; }); K.forEach(k => Object.assign(n[k], b[k] || {}));
  if (e) for (const k of T) if (e[k]) { D[k] = Object.values({ ...parId(D[k]), ...parId(e[k]) }); await garder(k); }
  await garder('nutrition');
}
function csv() {
  const c = v => { v = String(v ?? ''); if (/^[=+@-]/.test(v) && isNaN(v)) v = "'" + v; return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }, n = D.nutrition;
  const L = [['Date', 'Programme', 'Séance', 'Exercice', 'Série', 'Répétitions', 'Poids (kg)']];
  enrichir(D.logs).sort((a, b) => a.log_date < b.log_date ? 1 : -1).forEach(l => l.sets.forEach(s => L.push([l.log_date.slice(0, 10), l.program_name, l.session_name, s.exercise_name, s.set_number, s.reps, String(s.weight ?? '').replace('.', ',')])));
  L.push([], ['Date', 'Calories', 'Protéines (g)', 'Glucides (g)', 'Lipides (g)', 'Pas', 'Poids (kg)']);
  [...new Set([...Object.keys(n.jours), ...Object.keys(n.poids), ...Object.keys(n.sante)])].sort().reverse().forEach(k => {
    const r = n.jours[k]?.repas || [], t = f => r.length ? Math.round(r.reduce((a, x) => a + (+x[f] || 0), 0)) : '';
    L.push([k, t('kcal'), t('proteines'), t('glucides'), t('lipides'), n.jours[k]?.pas || n.sante[k]?.pas || '', String(n.poids[k]?.kg ?? '').replace('.', ',')]);
  });
  return '\ufeff' + L.map(l => l.map(c).join(';')).join('\r\n');
}
async function donnerFichier(nom, texte, type) {
  if (N.partager) return N.partager(nom, texte);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texte], { type })); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
window.FT_FICHIERS = {
  tableau: async () => { await pret; return donnerFichier('fittracker.csv', csv(), 'text/csv'); },
  sauvegarde: async () => { await pret; return donnerFichier(`fittracker-${jourLocal()}.json`, JSON.stringify(sauvegarde()), 'application/json'); } };

/* ── Adresses /api/… ──────────────────────────────────────── */
const ok = { ok: true }, S1 = ['profil', 'semaine', 'menus'], SD = ['jours', 'poids', 'hebdo'];
async function route(m, u, b) {
  const p = u.pathname.replace(/^\/api\//, '').split('/').map(decodeURIComponent), [a, id, sub] = p, cle = `${m} ${a}`;
  if (a === 'exercises') {
    if (m === 'GET') return D.exercises;
    if (m === 'POST') { const e = { id: nid(), name: b.name, muscle_group: b.muscle_group || '', category: b.category || 'free_weight', description: b.description || '', is_custom: true }; D.exercises.push(e); await garder(a); return e; }
    D.exercises = D.exercises.filter(e => e.id !== id); await garder(a); return ok;
  }
  if (cle === 'GET programs') { const ex = parId(D.exercises); return copie(D.programs).map(x => { x.sessions.forEach(s => s.exercises.forEach(e => { const y = ex[e.exercise_id] || {}; e.exercise_name = y.name || '?'; e.muscle_group = y.muscle_group || ''; e.category = y.category || ''; })); return x; }); }
  if (cle === 'POST programs' && sub === 'sessions') { const x = D.programs.find(y => y.id === id); if (!x) throw new Err('not_found', 404); const s = { id: nid(), name: b.name, day_of_week: b.day_of_week || '', exercises: [] }; x.sessions.push(s); await garder(a); return s; }
  if (cle === 'POST programs') { const x = { id: nid(), name: b.name, description: b.description || '', sessions_per_week: b.sessions_per_week || 3, is_custom: true, created_at: jourLocal(), sessions: [] }; D.programs.push(x); await garder(a); return x; }
  if (cle === 'DELETE programs') { D.programs = D.programs.filter(x => x.id !== id); await garder(a); return ok; }
  if (cle === 'DELETE sessions') { D.programs.forEach(x => x.sessions = x.sessions.filter(s => s.id !== id)); await garder('programs'); return ok; }
  if (cle === 'POST sessions') { const s = seances().find(x => x.id === id); if (!s) throw new Err('not_found', 404); const e = { id: nid(), exercise_id: b.exercise_id, sets: b.sets || 3, target_reps: b.target_reps || '8-12' }; s.exercises.push(e); await garder('programs'); return e; }
  if (cle === 'DELETE session_exercises') { seances().forEach(s => s.exercises = s.exercises.filter(e => e.id !== id)); await garder('programs'); return ok; }
  if (a === 'suggestions') { const s = seances().find(x => x.id === id), ex = parId(D.exercises), o = {}; if (!s) throw new Err('not_found', 404); s.exercises.forEach(e => { const x = ex[e.exercise_id], c = x && conseil(x, e.target_reps); if (c) o[x.id] = c; }); return o; }
  if (cle === 'GET logs') return enrichir([...D.logs].sort((x, y) => x.log_date < y.log_date ? 1 : x.log_date > y.log_date ? -1 : 0).slice(0, +(u.searchParams.get('limit') || 200)));
  if (cle === 'POST logs') { const l = { id: nid(), session_id: b.session_id, program_id: b.program_id, log_date: b.log_date || jourLocal(), notes: b.notes || '', created_at: new Date().toISOString(), sets: b.sets || [] }; if (b.duration_min >= 1 && b.duration_min <= 600) l.duration_min = Math.round(b.duration_min); D.logs.push(l); await garder(a); return l; }
  if (cle === 'DELETE logs') { D.logs = D.logs.filter(l => l.id !== id); await garder(a); return ok; }
  if (a === 'stats' && id === 'personal_records') return records();
  if (a === 'stats') { const t = jourLocal(), w = semaineIso(t); return { month_sessions: D.logs.filter(l => l.log_date.slice(0, 7) === t.slice(0, 7)).length, week_sessions: D.logs.filter(l => semaineIso(l.log_date) === w).length, total_volume: Math.round(D.logs.reduce((s, l) => s + volume(l), 0)), pr_count: records().length, total_sessions: D.logs.length }; }
  if (a === 'charts' && GRAPH[id]) return GRAPH[id](sub);
  if (a === 'ai') {
    if (!id) { if (typeof b?.prompt !== 'string' || !b.prompt.trim() || b.prompt.length > 40000 || (b.images || []).length > 2) throw new Err('bad_request', 400); return demander(b.prompt, b.images || []); }
    if (id === 'test') return testerIA();
    if (id === 'models') { if (!cleIA(sub)) throw new Err('no_sample', 503); return modelesIA(sub, cleIA(sub)); }
    if (m === 'PUT') return reglerIA(b || {});
    if (m === 'DELETE') { ['cles', 'modeles'].forEach(k => { if (ia()[k]) delete ia()[k][sub]; }); await garder('config'); }
    return etatIA();
  }
  if (a === 'health' && id === 'sync') { fusionnerSante(b || {}); await garder('nutrition'); return { ok: true, jours: Object.keys(b || {}).sort() }; }
  if (a === 'nutrition') {
    const n = D.nutrition;
    if (id === 'state') return { ...n, entrainements: parJour(), config: { ia: !!actif(), mail: false } };
    if (id === 'backup') return sauvegarde();
    if (id === 'restore') { await restaurer(b); return ok; }
    if (S1.includes(id) && !sub || SD.includes(id) && DATE.test(sub || '')) {
      if (m === 'PUT' && !objet(b)) throw new Err('bad_request', 400, 'Un objet JSON est attendu.');
      if (S1.includes(id)) n[id] = m === 'PUT' ? b : null; else if (m === 'PUT') n[id][sub] = b; else delete n[id][sub];
      poidsProfil(); await garder('nutrition'); return ok;
    }
  }
  throw new Err('not_found', 404);
}
window.fetch = async (url, o = {}) => {
  const u = typeof url === 'string' && url.startsWith('/api/') ? new URL(url, 'http://x') : null;
  if (!u) return reseau(url, o);
  let d, s = 200;
  try { await pret; d = await route(o.method || 'GET', u, o.body ? JSON.parse(o.body) : null); }
  catch (e) { if (!(e instanceof Err)) console.error(e); d = { error: e.code || 'fail', message: e.detail || '' }; s = e.statut || 500; }
  return new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json' } });
};
})();
