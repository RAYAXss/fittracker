/* Questionnaire du premier lancement : il règle le profil, le programme, les goûts et compose la première semaine. */
(() => {
'use strict';
const A = window.Atlas, B = window.MENUS_BASE, $ = s => document.querySelector(s), boite = $('#accueil'), form = $('#acForm');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const VIDE = { but: null, sexe: null, age: '', taille: '', poids: '', bouge: null, lieu: null, rythme: null, regimes: [], autres: '', aimes: [], cuisines: [], budget: 60, personnes: 1, repas: ['Petit-déjeuner', 'Déjeuner', 'Dîner'], rappels: true, heure: '18:00' };
let R = { ...VIDE }, n = 0, fini = null;
const CUISINES = ['française', 'italienne', 'mexicaine', 'indienne', 'japonaise', 'chinoise', 'coréenne', 'thaïe', 'libanaise', 'marocaine', 'grecque', 'américaine'];

/* Choix : une carte par réponse. Boutons radio ou cases à cocher natifs, donc utilisables au clavier et au lecteur d'écran. */
const choix = (nom, l, multi) => `<div class="ac-choix${l.some(x => x[2]) ? '' : ' court'}">${l.map(([v, t, s]) => `<label class="ac-carte"><input type="${multi ? 'checkbox' : 'radio'}" name="${nom}" value="${esc(v)}"${(multi ? R[nom].includes(v) : R[nom] === v) ? ' checked' : ''}><span><b>${esc(t)}</b>${s ? `<small>${esc(s)}</small>` : ''}</span></label>`).join('')}</div>`;
const groupe = (t, h) => `<fieldset><legend>${esc(t)}</legend>${h}</fieldset>`;
const nombre = (nom, t, u, min, max, pas = 1) => `<div><label class="f" for="ac-${nom}">${t}</label><div class="ac-unite"><input id="ac-${nom}" name="${nom}" type="number" inputmode="${pas < 1 ? 'decimal' : 'numeric'}" min="${min}" max="${max}" step="${pas}" value="${esc(R[nom])}"><span>${u}</span></div></div>`;
const exclus = () => [...R.regimes, ...R.autres.split(/[,;\n]/).map(x => x.trim()).filter(Boolean)];
const entre = (v, a, b) => v !== '' && +v >= a && +v <= b;

const ETAPES = [
  { t: 'Quel est ton but ?', p: 'Six questions, deux minutes. Ensuite, ta semaine est prête : séances, repas et courses.',
    h: () => choix('but', [['-500', 'Perdre du poids', 'Environ 0,5 kg par semaine'], ['-300', 'Perdre en douceur', 'Environ 0,3 kg par semaine'], ['0', 'Garder mon poids', 'Être en forme et bien manger'], ['300', 'Prendre du muscle', 'Environ 0,3 kg par semaine']]),
    ok: () => R.but !== null || 'Choisis ton but.' },
  { t: 'Parle-moi de ton corps', p: 'Ces mesures servent à calculer tes calories et tes charges de départ.',
    h: () => groupe('Sexe, pour la formule de calcul', choix('sexe', [['f', 'Femme'], ['h', 'Homme']])) + `<div class="ac-grille">${nombre('age', 'Âge', 'ans', 14, 100)}${nombre('taille', 'Taille', 'cm', 120, 230)}${nombre('poids', 'Poids', 'kg', 30, 250, .1)}</div>`,
    ok: () => !R.sexe ? 'Choisis femme ou homme.' : !entre(R.age, 14, 100) ? 'Indique ton âge, entre 14 et 100 ans.' : !entre(R.taille, 120, 230) ? 'Indique ta taille en centimètres, entre 120 et 230.' : entre(R.poids, 30, 250) || 'Indique ton poids en kilos, entre 30 et 250.' },
  { t: 'Où et quand veux\u2011tu t’entraîner ?', p: 'Ton programme est réparti sur la semaine. Tu pourras changer chaque jour.',
    h: () => groupe('Lieu', choix('lieu', [['salle', 'En salle', 'Machines et charges'], ['maison', 'À la maison', 'Sans matériel']])) + groupe('Rythme', choix('rythme', [['tous', 'Une séance par jour', '4 de musculation, 2 de cardio, 1 de mobilité'], ['quatre', '4 séances par semaine', 'Musculation, et du repos les autres jours']])) + groupe('Tes journées', choix('bouge', [['4000', 'Plutôt assises'], ['8000', 'Souvent debout'], ['12000', 'Très actives']])),
    ok: () => !R.lieu ? 'Choisis un lieu.' : !R.rythme ? 'Choisis un rythme.' : !!R.bouge || 'Choisis à quoi ressemblent tes journées.' },
  { t: 'Que ne manges-tu pas ?', p: 'Ces aliments n’apparaîtront dans aucun menu. Rien à signaler ? Continue.',
    h: () => choix('regimes', [['végétarien', 'Végétarien'], ['vegan', 'Vegan'], ['porc', 'Sans porc'], ['gluten', 'Sans gluten'], ['lactose', 'Sans lactose'], ['arachide', 'Sans arachide'], ['fruits à coque', 'Sans fruits à coque'], ['poisson', 'Sans poisson']], true) + `<label class="f" for="ac-autres">Autres aliments, séparés par des virgules</label><input type="text" id="ac-autres" name="autres" maxlength="200" value="${esc(R.autres)}" placeholder="Ex. : champignons, crevettes"><p class="soft small">En cas d’allergie, vérifie toujours les étiquettes.</p>`,
    ok: () => true },
  { t: 'Qu’est-ce qui te fait envie ?', p: 'Touche les plats que tu aimes : ils reviendront plus souvent.',
    h: () => { const l = B.PLATS.filter(p => p.moment === 'repas' && B.autorise(p, exclus(), [])); R.aimes = R.aimes.filter(x => l.some(p => p.nom === x)); return (l.length ? choix('aimes', l.map(p => [p.nom, p.nom]), true) : '<p class="soft">Tes exclusions écartent tous les plats de base. Il te faudra une clé d’IA pour des menus sur mesure.</p>') + groupe('Tes cuisines préférées', choix('cuisines', CUISINES.map(c => [c, c[0].toUpperCase() + c.slice(1)]), true)); },
    ok: () => true },
  { t: 'Et pour les courses ?', p: 'La liste est calculée pour ce budget, par paquets entiers.',
    h: () => `<div class="ac-grille deux">${nombre('budget', 'Budget par semaine', '€', 10, 1000)}${nombre('personnes', 'Personnes à table', 'pers.', 1, 12)}</div>` + groupe('Repas à préparer chaque jour', choix('repas', ['Petit-déjeuner', 'Déjeuner', 'Collation', 'Dîner'].map(x => [x, x]), true)) + (window.Natif?.rappels ? groupe('Rappels sur ton téléphone', `<label class="toggle"><input type="checkbox" name="rappels"${R.rappels ? ' checked' : ''}><span>Me rappeler ma séance, mes repas et mes courses</span></label><label class="f" for="ac-heure">Heure de ta séance</label><input type="time" id="ac-heure" name="heure" value="${esc(R.heure)}">`) : ''),
    ok: () => !entre(R.budget, 10, 1000) ? 'Indique un budget entre 10 et 1 000 €.' : !entre(R.personnes, 1, 12) ? 'Indique entre 1 et 12 personnes.' : R.repas.length > 0 || 'Garde au moins un repas.' },
];

function lire() {
  const d = new FormData(form);
  form.querySelectorAll('[name]').forEach(i => {
    if (i.name === 'rappels') R.rappels = i.checked;
    else if (i.type === 'checkbox') R[i.name] = d.getAll(i.name);
    else if (i.type === 'radio') R[i.name] = d.get(i.name);
    else R[i.name] = i.type === 'number' ? i.value.replace(',', '.') : i.value;
  });
  try { sessionStorage.setItem('accueil', JSON.stringify({ R, n })); } catch (e) { /* stockage plein */ }
}
function dessiner(focus = true) {
  const e = ETAPES[n], pc = Math.round((n + 1) / ETAPES.length * 100);
  $('#acBar i').style.width = pc + '%'; $('#acBar').setAttribute('aria-valuenow', pc); $('#acNum').textContent = `${n + 1} sur ${ETAPES.length}`;
  form.innerHTML = `<div class="ac-page"><h1 id="acTitre" tabindex="-1">${esc(e.t)}</h1><p class="soft">${esc(e.p)}</p>${e.h()}<div class="err" id="acErr" role="alert"></div></div><div class="ac-pied">${n || A.dejaRegle() ? `<button type="button" class="btn" id="acRetour">${n ? 'Retour' : 'Annuler'}</button>` : ''}<button class="btn main">${n === ETAPES.length - 1 ? 'Créer ma semaine' : 'Continuer'}</button></div>`;
  form.scrollTop = 0; if (focus) $('#acTitre').focus({ preventScroll: true });
  const r = $('#acRetour'); if (r) r.onclick = () => { lire(); if (n) { n--; dessiner(); } else fermer(); };
}
function resume() {
  const s = A.resume(), l = (ico, t, x) => `<li><svg class="ico"><use href="#${ico}"/></svg><div><b>${esc(t)}</b><small>${esc(x)}</small></div></li>`;
  fini = true; $('#acBar i').style.width = '100%'; $('#acNum').textContent = '';
  form.innerHTML = `<div class="ac-page"><h1 id="acTitre" tabindex="-1">Ta semaine est prête</h1><p class="soft">Voici ce que l’app a réglé pour toi.</p><div class="ac-kcal"><b class="num">${esc(s.kcal)}</b><span>kcal par jour, dont ${esc(s.proteines)} g de protéines</span></div>
    <ul class="auj-liste">${l('i-dumb', s.programme, s.seances)}${s.articles ? l('i-bowl', s.repas, 'Dîner de ce soir : ' + s.diner) + l('i-cart', s.articles, s.prix) : ''}${s.rappels ? l('i-clock', 'Rappels activés', s.rappels) : ''}</ul>${s.note ? `<p class="astuce small">${esc(s.note)}</p>` : ''}
    <p class="soft small">Ces chiffres sont des estimations, pas un avis médical. En cas de grossesse, de maladie ou de trouble alimentaire, demande conseil à un professionnel de santé.</p></div><div class="ac-pied"><button type="button" class="btn" id="acCourses">Voir mes courses</button><button class="btn main">Voir ma journée</button></div>`;
  form.scrollTop = 0; $('#acTitre').focus({ preventScroll: true }); $('#acCourses').onclick = () => { fermer(); window.showPage('repas'); };
}
form.addEventListener('change', e => {
  if (e.target.value === 'vegan' && e.target.checked) form.querySelector('[value="végétarien"]').checked = false;
  if (e.target.value === 'végétarien' && e.target.checked) form.querySelector('[value="vegan"]').checked = false;
  lire(); $('#acErr') && ($('#acErr').textContent = '');
});
form.addEventListener('submit', async e => {
  e.preventDefault();
  if (fini) { fermer(); window.showPage('jour'); return; }
  lire(); const v = ETAPES[n].ok();
  if (v !== true) { $('#acErr').textContent = v; return; }
  if (n < ETAPES.length - 1) { n++; dessiner(); return; }
  const b = form.querySelector('.ac-pied .main'); b.disabled = true; b.innerHTML = '<span class="spin"></span> Je prépare ta semaine…';
  await A.regler({ ...R, exclus: exclus() }); sessionStorage.removeItem('accueil'); resume();
});
function fermer() { boite.classList.add('hide'); document.body.classList.remove('en-accueil'); }
/* p : profil déjà connu, pour refaire le questionnaire sans tout ressaisir. */
function ouvrir(p) {
  R = { ...VIDE, ...(p || {}) }; n = 0; fini = null;
  if (!p) try { const s = JSON.parse(sessionStorage.getItem('accueil')); if (s) { R = { ...VIDE, ...s.R }; n = Math.min(s.n, ETAPES.length - 1); } } catch (e) { /* rien à reprendre */ }
  boite.classList.remove('hide'); document.body.classList.add('en-accueil'); dessiner();
}
window.Accueil = { ouvrir, retour() { if (boite.classList.contains('hide')) return false; if (!fini && n) { lire(); n--; dessiner(); } else if (fini || A.dejaRegle()) fermer(); else return false; return true; } };
if (A.aRegler) ouvrir();
})();
