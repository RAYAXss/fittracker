/* Nutrition, courses, suivi, profil et santé (issu d'Atlas).
   Isolé dans une fonction : seul window.Atlas est exposé au reste de l'app. */
(()=>{
'use strict';
/* ========== Outils ========== */
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const MOMENTS=['Petit-déjeuner','Déjeuner','Collation','Dîner'];
const MHEX={'Petit-déjeuner':'#ffab5e','Déjeuner':'#f0404a','Collation':'#f3d9c4','Dîner':'#d0709a'};
const RES={'Petit-déjeuner':.22,'Déjeuner':.33,'Collation':.10,'Dîner':.33};
const JOURS=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];
const ORDER=[1,2,3,4,5,6,0];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Math.round(+n||0).toLocaleString('fr-FR');
const fmtE=n=>(+n||0).toLocaleString('fr-FR',{style:'currency',currency:'EUR',minimumFractionDigits:0,maximumFractionDigits:2});
const cap=s=>s?s.charAt(0).toUpperCase()+s.slice(1):s;
const pad=n=>String(n).padStart(2,'0');
const dkey=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const pkey=k=>{const [y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d)};
const addD=(k,n)=>{const d=pkey(k);d.setDate(d.getDate()+n);return dkey(d)};
const today=()=>dkey(new Date());
const dow=k=>pkey(k).getDay();
const clampN=(v,a,b)=>Math.min(b,Math.max(a,v));
const int=v=>Math.max(0,Math.round(+v||0));
const str=(v,n=200)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n);
const arr=(v,n,m=200)=>(Array.isArray(v)?v:[]).map(x=>str(x,m)).filter(Boolean).slice(0,n);
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
const nowHM=()=>{const d=new Date();return pad(d.getHours())+':'+pad(d.getMinutes())};
const momentByHour=h=>h<11?'Petit-déjeuner':h<15?'Déjeuner':h<18?'Collation':'Dîner';
const longDate=k=>pkey(k).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
const shortDate=k=>pkey(k).toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
const copyJ=o=>o==null?o:JSON.parse(JSON.stringify(o));
const setVal=(el,v)=>{if(el&&document.activeElement!==el)el.value=v??''};
const pressSeg=(seg,v)=>$$(seg+' button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===String(v))));
const momentOpts=sel=>MOMENTS.map(m=>`<option${m===sel?' selected':''}>${m}</option>`).join('');

/* ========== État ========== */
function defProfil(){const plan={},rp={};for(let i=0;i<7;i++){plan[i]={sport:'aucun',duree:60,intens:'modere'};rp[i]={'Petit-déjeuner':'cuisine','Déjeuner':'cuisine','Collation':'non','Dîner':'cuisine'}}
  return{sexe:'f',age:null,taille:null,poids:null,obj:0,prefs:'',aimes:[],cuisines:[],pasDefaut:4000,rappels:{seance:false,heure:'18:00',repas:false,courses:false,pesee:false},exclus:[],refuses:[],planning:plan,repasPlan:rp}}
function defSemaine(){return{budget:null,personnes:1,kcalMode:'profil',kcal:2000,start:'auj',email:'',jour:0,auto:false,dernierEnvoi:''}}
function mergeProfil(p){const d=defProfil();p=p||{};const o=Object.assign(d,copyJ(p));
  for(let i=0;i<7;i++){o.planning[i]=Object.assign({sport:'aucun',duree:60,intens:'modere'},(p.planning||{})[i]||{});
    o.repasPlan[i]=Object.assign({'Petit-déjeuner':'cuisine','Déjeuner':'cuisine','Collation':'non','Dîner':'cuisine'},(p.repasPlan||{})[i]||{})}
  ['exclus','aimes','cuisines'].forEach(k=>{if(!Array.isArray(o[k]))o[k]=[]});o.rappels=Object.assign(d.rappels,(p.rappels||{}));o.refuses=Array.isArray(o.refuses)?o.refuses:[];return o}
let S={profil:defProfil(),jours:{},poids:{},hebdo:null,menus:null,semaine:defSemaine(),sante:{},entrainements:{}};
try{const raw=JSON.parse(localStorage.getItem('assiette')||'null');if(raw){S.profil=mergeProfil(raw.profil);S.jours=raw.jours||{};S.poids=raw.poids||{};S.hebdo=raw.hebdo||null;S.menus=raw.menus||null;S.semaine=Object.assign(defSemaine(),raw.semaine||{});S.sante=raw.sante||{};S.entrainements=raw.entrainements||{}}}catch(e){}
let RECETTES={};try{RECETTES=JSON.parse(localStorage.getItem('recettes')||'{}')||{}}catch(e){}
function saveLocal(){try{localStorage.setItem('assiette',JSON.stringify(S))}catch(e){}}
function saveRecettes(){const ks=Object.keys(RECETTES);if(ks.length>60){ks.sort((a,b)=>(RECETTES[a].t||0)-(RECETTES[b].t||0)).slice(0,ks.length-60).forEach(k=>delete RECETTES[k])}try{localStorage.setItem('recettes',JSON.stringify(RECETTES))}catch(e){}}
function jour(k,create){if(!S.jours[k]&&create)S.jours[k]={date:k,pas:0,sport:'aucun',duree:60,intens:'modere',repas:[]};return S.jours[k]}
const hasProfil=()=>!!(S.profil.age&&S.profil.taille&&S.profil.poids);

/* ========== Synchronisation avec le serveur ========== */
/* Chaque document modifié est noté « à envoyer » (et gardé hors ligne) jusqu'à ce que le serveur confirme. */
let dirty=new Set();try{dirty=new Set(JSON.parse(localStorage.getItem('aEnvoyer')||'[]'))}catch(e){}
function saveDirty(){try{localStorage.setItem('aEnvoyer',JSON.stringify([...dirty]))}catch(e){}}
function setSync(ok){$('#syncStatus').textContent=window.FT_LOCAL?'Tes données restent sur cet appareil. Pense à les sauvegarder avant d\'en changer.':ok?'Tes données sont enregistrées sur ton serveur FitTracker.':"Serveur injoignable : tes changements restent sur cet appareil et partiront dès qu'il répondra."}
function docOf(path){const [kind,k]=path.split('/');return kind==='hebdo'?(S.hebdo&&S.hebdo.semaine===k?S.hebdo:null):k?S[kind][k]:S[kind]}
let flushing=null;
function flush(){return flushing||(flushing=envoyer().finally(()=>{flushing=null}))}
async function envoyer(){
  while(dirty.size){const path=[...dirty][0],d=docOf(path);dirty.delete(path);
    let r;try{r=await fetch('/api/nutrition/'+path,d?{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)}:{method:'DELETE'})}
    catch(e){dirty.add(path);saveDirty();setSync(false);return false}
    if(r.status>=500||r.status===401){dirty.add(path);saveDirty();setSync(false);return false}
    saveDirty()}
  setSync(true);return true}
function put(path){dirty.add(path);saveDirty();saveLocal();flush()}
const pushProfil=()=>put('profil');
const pushSemaine=()=>put('semaine');
const pushMenus=()=>put('menus');
const pushJour=k=>put('jours/'+k);
const pushPoids=k=>put('poids/'+k);
const pushHebdo=()=>{if(S.hebdo)put('hebdo/'+S.hebdo.semaine)};
let CFG={ia:false,mail:false};
async function refresh(){
  if(busy||enCours)return false;
  if(!await flush())return false;
  let d;try{const r=await fetch('/api/nutrition/state');if(!r.ok)throw 0;d=await r.json()}catch(e){setSync(false);return false}
  if(dirty.size||flushing)return refresh(); // modifié pendant la lecture : on renvoie d'abord
  S.profil=mergeProfil(d.profil);S.semaine=Object.assign(defSemaine(),d.semaine||{});S.menus=d.menus;S.jours=d.jours;S.poids=d.poids;S.sante=d.sante;S.entrainements=d.entrainements;
  const h=Object.keys(d.hebdo).sort().pop();S.hebdo=h?d.hebdo[h]:null;
  CFG=d.config;sample=CFG.ia?callAI:null;imgOK=CFG.ia;mcp=CFG.mail;
  ['#bPhoto','#bLabel','#aPhoto','#aLabel'].forEach(s=>$(s).classList.toggle('hide',!imgOK));
  saveLocal();renderAll();return true}

/* ========== IA ========== */
let sample=null,imgOK=false,dict=null,mcp=null;
const b64=blob=>new Promise((res,rej)=>{const f=new FileReader();f.onload=()=>res(f.result.split(',')[1]);f.onerror=()=>rej(AErr('img'));f.readAsDataURL(blob)});
async function callAI(prompt,{signal,images}={}){
  const r=await fetch('/api/ai',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt,images:await Promise.all((images||[]).map(b64))})});
  const d=await r.json().catch(()=>({}));if(!r.ok)throw AErr(d.error||'fail',d.message);return d}
const AErr=(c,detail)=>{const e=new Error(c);e.code=c;e.detail=detail||'';return e};
let enCours=0; // demandes IA en attente : on ne recharge pas l'état sous leurs pieds
async function ask(prompt,{images,timeout=90000}={}){
  if(!sample)throw AErr('no_sample');
  enCours++;
  const ctl=new AbortController();let timedOut=false;const t=setTimeout(()=>{timedOut=true;ctl.abort()},timeout);
  try{const opts={signal:ctl.signal};if(images&&images.length&&imgOK)opts.images=images;
    const r=await sample(prompt,opts);
    const txt=(r&&r.text)||'',a=txt.indexOf('{'),b=txt.lastIndexOf('}');
    if(a<0||b<=a)throw AErr(r&&r.truncated?'truncated':'bad_json');
    try{return JSON.parse(txt.slice(a,b+1))}catch(e){throw AErr(r&&r.truncated?'truncated':'bad_json')}
  }catch(e){if(timedOut)throw AErr('timeout');if(e&&typeof e.code==='string')throw e;throw AErr('fail',e&&e.message)}
  finally{clearTimeout(t);setTimeout(()=>enCours--,500)}}
const IA_CAUSES={
  rate_limited:"La limite de ta clé d'IA est atteinte. Réessaie dans une minute, ou demain si c'est la limite du jour.",
  no_quota:"Ta clé n'a pas de quota gratuit pour ce modèle. Choisis un modèle Flash, ou active la facturation chez Google.",
  not_granted:"Ta clé d'IA est refusée. Copie-la de nouveau en entier, puis colle-la dans Profil.",
  key_leaked:"Google a bloqué cette clé, car elle a été vue en public. Crée-en une nouvelle sur Google AI Studio.",
  key_restricted:"Cette clé est limitée à d'autres sites ou à d'autres services. Dans Google AI Studio, crée une clé sans restriction de site.",
  api_disabled:"L'API Gemini n'est pas activée pour cette clé. Le plus simple : crée une clé depuis Google AI Studio.",
  region:"Google ne propose pas l'accès gratuit dans ton pays avec cette clé. Active la facturation du projet dans Google AI Studio.",
  bad_model:"Ce modèle d'IA n'est plus disponible. Choisis-en un autre dans Profil.",
  overloaded:"Le service d'IA est saturé en ce moment. Réessaie dans quelques minutes.",
  unreachable:"Le service d'IA est injoignable. Vérifie la connexion Internet.",
  refused:"L'IA n'a pas voulu répondre à cette demande. Reformule-la."};
function aiMsg(e,ctx){const c=e&&e.code;
  if(IA_CAUSES[c])return IA_CAUSES[c];
  if(c==='no_sample')return ctx==='estim'?"L'estimation a besoin d'une clé d'IA : ajoute-la dans Profil. En attendant, saisis les calories à la main.":"Cette fonction a besoin d'une clé d'IA : ajoute-la dans Profil.";
  if(c==='timeout')return "L'IA met trop de temps à répondre. Réessaie dans un instant.";
  if(c==='truncated')return "La réponse de l'IA est arrivée incomplète. Réessaie.";
  if(e&&e.detail)return "L'IA n'a pas répondu : "+str(e.detail,220);
  if(ctx==='estim')return 'Estimation impossible. Reformule ton repas et réessaie.';
  if(c==='bad_json')return "La réponse de l'IA est arrivée incomplète. Réessaie.";
  return 'Une erreur est survenue. Réessaie.'}

/* --- Réglages de l'IA (Profil) --- */
const IAS={google:{nom:'Google Gemini',lien:'https://aistudio.google.com/apikey',ou:'Google AI Studio'},claude:{nom:'Claude',lien:'https://platform.claude.com/settings/keys',ou:'Claude Console'}};
let iaCfg=null,iaVue=null,iaModeles={};
async function iaAppel(url,method,body){let r;try{r=await fetch(url,{method:method||'GET',...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})}catch(e){throw AErr('serveur')}
  const d=await r.json().catch(()=>({}));if(!r.ok){const e=AErr(d.error||'fail');e.detail=d.message;throw e}return d}
const iaErreur=e=>e.code==='serveur'?'Serveur FitTracker injoignable. Réessaie quand il répond.':e.code==='bad_key'?e.detail:(e.code==='not_granted'?`${IAS[iaVue].nom} refuse cette clé. Vérifie que tu l'as copiée en entier.`:aiMsg(e))+(IA_CAUSES[e.code]&&e.detail?` Réponse exacte : ${e.detail}`:'');
async function chargerIA(){try{iaCfg=await iaAppel('/api/ai/config');iaVue=iaVue||iaCfg.actif||'google';renderIA()}catch(e){}}
function montrerTest(t){if(!t)return;$('#iaOk').textContent=t.ok?`La clé fonctionne. ${IAS[iaVue].nom} a bien répondu, avec le modèle ${t.modele}.`:'';$('#iaErr').textContent=t.ok?'':'Clé enregistrée, mais l\'essai a échoué. '+aiMsg({code:t.error,detail:t.message})+(IA_CAUSES[t.error]&&t.message?` Réponse exacte : ${t.message}`:'')}
function renderIA(){if(!iaCfg)return;const f=iaCfg.fournisseurs[iaVue],n=IAS[iaVue],actif=iaCfg.actif===iaVue;pressSeg('#iaSeg',iaVue);
  $('#iaEtat').textContent=f.pret?`${actif?`${n.nom} est utilisé par l'app.`:`${n.nom} est prêt, mais l'app utilise ${IAS[iaCfg.actif].nom}.`} ${f.source==='app'?`Clé enregistrée, finissant par ${f.fin}.`:'Clé lue sur le serveur (fichier .env).'}`:`Aucune clé ${n.nom} pour l'instant.`;
  $('#iaLien').href=n.lien;$('#iaLien').textContent=`Créer une clé sur ${n.ou}`;$('#iaCleLbl').textContent=f.pret?'Remplacer la clé':`Clé API ${n.nom}`;
  $('#iaUtiliser').classList.toggle('hide',!f.pret||actif);$('#iaUtiliser').textContent=`Utiliser ${n.nom}`;$('#iaRetirer').classList.toggle('hide',f.source!=='app');$('#iaTester').classList.toggle('hide',!f.pret||!actif);
  $('#iaModBox').classList.toggle('hide',!f.pret);if(!f.pret)return;
  const l=iaModeles[iaVue]||[],tous=l.some(m=>m.id===f.modele)?l:[{id:f.modele,nom:f.modele},...l];
  $('#iaModele').innerHTML=tous.map(m=>`<option value="${esc(m.id)}"${m.id===f.modele?' selected':''}>${esc(m.nom)}</option>`).join('');
  if(!iaModeles[iaVue]&&curTab==='profil'){const v=iaVue;iaModeles[v]=[];iaAppel('/api/ai/models/'+v).then(d=>{iaModeles[v]=d;if(iaVue===v)renderIA()}).catch(e=>{if(iaVue===v)$('#iaErr').textContent=iaErreur(e)})}}
async function iaEnregistrer(body,msg,btn){$('#iaErr').textContent='';$('#iaOk').textContent='';const txt=btn&&btn.textContent;if(btn){btn.disabled=true;btn.innerHTML='<span class="spin"></span> Je vérifie la clé…'}
  try{iaCfg=await iaAppel('/api/ai/config','PUT',{fournisseur:iaVue,...body});if(body.cle){$('#iaCle').value='';delete iaModeles[iaVue]}renderIA();toast(msg);montrerTest(iaCfg.test);refresh()}
  catch(e){$('#iaErr').textContent=iaErreur(e);renderIA()}finally{if(btn){btn.disabled=false;btn.textContent=txt}}}
$('#iaSeg').onclick=e=>{const b=e.target.closest('button');if(b){iaVue=b.dataset.v;$('#iaErr').textContent='';$('#iaOk').textContent='';$('#iaCle').value='';renderIA()}};
$('#iaTester').onclick=async e=>{const b=e.target;b.disabled=true;b.innerHTML='<span class="spin"></span> Essai…';$('#iaErr').textContent='';$('#iaOk').textContent='';try{montrerTest(await iaAppel('/api/ai/test','POST'))}catch(x){$('#iaErr').textContent=iaErreur(x)}finally{b.disabled=false;b.textContent='Tester la clé'}};
$('#iaForm').onsubmit=e=>{e.preventDefault();const cle=$('#iaCle').value.trim();if(!cle){$('#iaErr').textContent='Colle ta clé dans le champ.';return}iaEnregistrer({cle},`Clé ${IAS[iaVue].nom} enregistrée`,$('#iaSave'))};
$('#iaUtiliser').onclick=()=>iaEnregistrer({},`${IAS[iaVue].nom} est maintenant utilisé`);
$('#iaModele').onchange=e=>iaEnregistrer({modele:e.target.value},'Modèle changé');
$('#iaRetirer').onclick=async()=>{if(!confirm(`Retirer la clé ${IAS[iaVue].nom} de FitTracker ?`))return;try{iaCfg=await iaAppel('/api/ai/config/'+iaVue,'DELETE');delete iaModeles[iaVue];renderIA();toast('Clé retirée');refresh()}catch(e){$('#iaErr').textContent=iaErreur(e)}};

/* ========== Créateurs d'inspiration ========== */
const INSPI=[
['Moribyan','https://moribyan.com/','Creamy Coconut Gochujang Shrimp, Gigi Hadid Pasta, Greek Chicken and Potato Sheet Pan Bake, Thai Red Curry with Chicken, Chicken Au Poivre Skewers, Spicy Caesar Salad, White Chicken Chili, Oreo Cheesecake protéiné'],
['Feel Good Foodie','https://feelgoodfoodie.net/','baked feta pasta, baked oats, yogurt toast, cloud eggs, crispy fried feta and eggs, zucchini enchiladas, poivrons farcis au couscous épicé, recettes libanaises et méditerranéennes healthy'],
['Half Baked Harvest','https://www.halfbakedharvest.com/','bowls, currys, pâtes crémeuses, plats one-pot et sheet-pan très gourmands'],
['Basics with Bails','https://basicswithbails.com/','Greek chicken smash tacos, salade de carottes crues virale, recettes TikTok healthy et high protein'],
['Simple Home Edit','https://simplehomeedit.com/','dîners rapides et économiques : one-pot, plats en 20 minutes, slow cooker, meal prep, poulet, bœuf, agneau, nouilles, pâtes'],
['SWISS FIT COOK','https://swissfitcook.com/blogs/recettes','recettes healthy protéinées à 300-400 kcal : poulet Cocochujang crémeux, Merguez Bites, pâte à crêpes allégée, plats asiatiques'],
['The Spicy Juju','https://thespicyjuju.com/','comfort food asiatique épicée et croustillante, air fryer : tofu croustillant sel et poivre, Crab Rangoon Rocket Shrimp, Korean Army Stew, udon sautées'],
['Cooking with Ayeh','https://cookingwithayeh.com/','cuisine libanaise et levantine maison, mezzés, plats familiaux du Moyen-Orient'],
['Sauced Up Foods','https://saucedupfoods.com/','comfort food créative, sandwichs, pâtes, plats très gourmands'],
['Liz Moody','https://lizmoody.com/','recettes healthy, bowls, smoothies, plats riches en légumes'],
['Kalejunkie','https://kalejunkie.com/','recettes healthy et protéinées, salades virales, bowls, desserts allégés'],
['Joshua Weissman','https://www.joshuaweissman.com/','versions maison du fast-food, burgers, pains, pâtes, plats de chef'],
['Nick DiGiovanni','https://nickdigiovanni.com/','plats de chef spectaculaires, steaks, pâtes, desserts'],
['Eitan Bernath','https://eitanbernath.com/','recettes faciles et ludiques du monde entier, plats viraux'],
['Mr. Make It Happen','https://mrmakeithappen.com/','comfort food américaine, poulet, fruits de mer, pâtes, grillades'],
['Chef Billy Parisi','https://www.billyparisi.com/','cuisine maison de chef, sauces, pâtes, plats classiques revisités'],
["Natasha's Kitchen",'https://natashaskitchen.com/',"plats familiaux simples, poulet, salades, soupes, cuisine d'Europe de l'Est"],
['Pinch of Yum','https://pinchofyum.com/','plats du quotidien rapides, bowls, soupes, currys, plats végétariens'],
["Sally's Baking Addiction",'https://sallysbakingaddiction.com/','pâtisserie et desserts maison, cookies, gâteaux, pains'],
['Taming Twins','https://www.tamingtwins.com/','repas familiaux faciles, plats légers, air fryer, slow cooker'],
['RecipeTin Eats','https://www.recipetineats.com/','dîners rapides du monde entier, currys, nouilles sautées, plats australiens et asiatiques'],
['Pinch of Nom','https://pinchofnom.com/','versions allégées de plats réconfortants, fakeaways, recettes à calories réduites'],
['Bosh!','https://www.bosh.tv/','cuisine végane gourmande, burgers, currys, plats réconfortants sans viande'],
['Fitgreenmind','https://fitgreenmind.com/','cuisine végane du monde : indienne, thaïe, vietnamienne, africaine, turque'],
['The Woks of Life','https://thewoksoflife.com/','cuisine chinoise familiale, sautés, raviolis, nouilles, riz'],
['Made With Lau','https://www.madewithlau.com/','cuisine cantonaise traditionnelle, sautés, soupes, plats vapeur'],
["Omnivore's Cookbook",'https://omnivorescookbook.com/','cuisine chinoise maison facile, nouilles, sautés, dumplings'],
["L'Atelier de Roxane",'https://www.latelierderoxane.com/','recettes françaises gourmandes, pâtisseries, plats du quotidien'],
['Il était une fois la pâtisserie','https://iletaitunefoislapatisserie.com/','pâtisserie maison expliquée pas à pas, desserts, gâteaux'],
['Hervé Cuisine','https://www.hervecuisine.com/','recettes françaises et du monde faciles, plats rapides, desserts'],
['Le Riz Jaune','https://lerizjaune.com/','cuisine asiatique maison : vietnamienne, chinoise, thaïe, nems, phở, sautés'],
['Chef Michel Dumas','https://www.chefmicheldumas.com/','cuisine française de chef rendue accessible, sauces, plats et desserts'],
['Jujufitcats','https://www.jujufitcats.com/','recettes healthy et gourmandes, desserts allégés, plats rapides'],
["Croq'Kilos",'https://www.croqkilos.com/','recettes légères à calories maîtrisées, plats complets allégés'],
['Fourchette et Bikini','https://www.fourchette-et-bikini.fr/','recettes minceur et légères, plats équilibrés'],
['Tendance TikTok','','salmon rice bowl (Emily Mariko), tortilla pliée, protein bowls, salade de concombre virale, cottage cheese bowls, pasta chips, smash tacos, yogurt tiramisu']];
const INSPI_TXT=`Privilégie les recettes populaires et virales sur TikTok, en t'inspirant en priorité de ces créateurs et de leurs plats phares :
${INSPI.map(i=>`- ${i[0]} : ${i[2]}`).join('\n')}
Adapte chaque recette à ses besoins (portion pour 1, calories, protéines) et à ses aliments interdits : remplace un ingrédient interdit plutôt que d'abandonner le plat (ex. chorizo de porc → chorizo de bœuf ou poulet). Garde le nom connu du plat quand c'est possible. Indique dans "inspi" le créateur de la liste dont le plat s'inspire, ou "Tendance TikTok", ou "" si ce n'est ni l'un ni l'autre. Mélange ces recettes virales avec des plats du monde pour garder la variété.`;
const inspiOK=v=>{v=str(v,60);return INSPI.some(i=>i[0]===v)?v:''};
const inspiLink=n=>{const i=INSPI.find(x=>x[0]===n);if(!i)return'';return i[1]?`<a href="${esc(i[1])}" target="_blank" rel="noopener">Inspiré de ${esc(n)} ↗</a>`:`<span class="soft small">✦ ${esc(n)}</span>`};
const REGIMES={vegetarien:'végétarien, sans viande ni poisson',vegetarienne:'végétarien, sans viande ni poisson',vegan:'vegan, sans aucun produit animal',vegane:'vegan, sans aucun produit animal'};
function CONTRAINTES(){const p=S.profil,l=[];
  const reg=p.exclus.filter(x=>REGIMES[norm(x)]),al=p.exclus.filter(x=>!REGIMES[norm(x)]);
  if(reg.length)l.push(`RÉGIME À RESPECTER STRICTEMENT : ${reg.map(x=>REGIMES[norm(x)]).join(' ; ')}.`);
  if(al.length)l.push(`ALIMENTS INTERDITS (la personne ne les mange pas, aucun plat ne doit en contenir, même en petite quantité ou en sauce) : ${al.join(', ')}.`);
  if(p.aimes.length)l.push(`PLATS QUE LA PERSONNE AIME (inspire-t'en souvent, sans les répéter à l'identique chaque jour) : ${p.aimes.slice(0,25).join(', ')}.`);
  if(p.cuisines.length)l.push(`CUISINES PRÉFÉRÉES, à privilégier : ${p.cuisines.join(', ')}.`);
  if(p.refuses.length)l.push(`PLATS QUE LA PERSONNE N'AIME PAS (ne jamais les reproposer, ni des variantes très proches) : ${p.refuses.join(', ')}.`);
  if(str(p.prefs))l.push(`Autres préférences à respecter : ${str(p.prefs,300)}.`);return l.join('\n')}
const FLAGS={mexicaine:'🇲🇽',japonaise:'🇯🇵',coréenne:'🇰🇷',coreenne:'🇰🇷',thaïe:'🇹🇭',thaie:'🇹🇭',vietnamienne:'🇻🇳',indienne:'🇮🇳',libanaise:'🇱🇧',marocaine:'🇲🇦',algérienne:'🇩🇿',algerienne:'🇩🇿',tunisienne:'🇹🇳','nord-africaine':'🌍',italienne:'🇮🇹',espagnole:'🇪🇸',grecque:'🇬🇷',française:'🇫🇷',francaise:'🇫🇷',péruvienne:'🇵🇪',peruvienne:'🇵🇪',éthiopienne:'🇪🇹',ethiopienne:'🇪🇹',chinoise:'🇨🇳',cantonaise:'🇨🇳',américaine:'🇺🇸',americaine:'🇺🇸',turque:'🇹🇷',méditerranéenne:'🌊',mediterraneenne:'🌊',hawaïenne:'🌺',brésilienne:'🇧🇷',portugaise:'🇵🇹',levantine:'🇱🇧',indonésienne:'🇮🇩',philippine:'🇵🇭',australienne:'🇦🇺',anglaise:'🇬🇧',britannique:'🇬🇧',allemande:'🇩🇪',russe:'🇷🇺',ukrainienne:'🇺🇦',israélienne:'🇮🇱',iranienne:'🇮🇷',caribéenne:'🌴',antillaise:'🌴',africaine:'🌍',sénégalaise:'🇸🇳',fusion:'✨',asiatique:'🥢'};
const flag=c=>{const n=String(c||'').toLowerCase();for(const k in FLAGS)if(n.includes(k))return FLAGS[k];return'🍽️'};

/* ========== Calculs ========== */
const MET={muscu:{leger:3.5,modere:5,intense:6},pilates:{leger:3,modere:3.5,intense:4.5},cardio:{leger:4.5,modere:7,intense:9.5},mobilite:{leger:2.3,modere:2.5,intense:3}};
const SPORTN={aucun:'Repos',muscu:'Musculation',pilates:'Pilates reformer',cardio:'Cardio',mobilite:'Mobilité'};
/* Pas de déficit avant 18 ans ni sous un IMC de 18,5. */
function butEff(){const p=S.profil,o=+p.obj||0;return o<0&&(p.age<18||p.poids/(p.taille/100)**2<18.5)?0:o}
function bmr(){const p=S.profil;if(!hasProfil())return null;return 10*p.poids+6.25*p.taille-5*p.age+(p.sexe==='h'?5:-161)}
/* Séances réellement faites : enregistrées dans FitTracker, sinon reçues du téléphone. */
function faites(k){const f=S.entrainements[k]||[],h=(S.sante[k]||{}).seances||[];
  return f.concat(f.length?h.filter(w=>w.sport!=='muscu'):h)} // la montre enregistre souvent la même séance de muscu
function pasDe(k){const j=S.jours[k],h=(S.sante[k]||{}).pas||0;return j&&j.pas>0&&(j.pasManuel||!h)?j.pas:h}
/* Priorité : saisie manuelle du jour, puis séances faites, puis planning. */
function seanceEff(k){const j=S.jours[k],pl=S.profil.planning[dow(k)]||{sport:'aucun'};
  if(j&&(j.sportSet||(j.sport&&j.sport!=='aucun')))return{sport:j.sport||'aucun',duree:j.duree||60,intens:j.intens||'modere',prevue:false};
  const f=faites(k);if(f.length){const top=f.reduce((a,b)=>b.duree>a.duree?b:a);return{sport:top.sport,duree:f.reduce((a,x)=>a+x.duree,0),intens:top.intens||'modere',prevue:false,liste:f}}
  if(pl.sport&&pl.sport!=='aucun')return{sport:pl.sport,duree:pl.duree||60,intens:pl.intens||'modere',prevue:true};
  return{sport:'aucun',duree:j&&j.duree||60,intens:j&&j.intens||'modere',prevue:false}}
function pasMoyen7(){const t=today(),v=[];for(let i=0;i<=7;i++){const p=pasDe(addD(t,-i));if(p>0)v.push(p)}return v.length?Math.round(v.reduce((a,b)=>a+b,0)/v.length):S.profil.pasDefaut||4000}
function pasEff(k){const p=pasDe(k);if(p>0)return p;const ks=[...new Set([...Object.keys(S.jours),...Object.keys(S.sante)])].filter(x=>x<k&&pasDe(x)>0).sort().slice(-7);return ks.length?Math.round(ks.reduce((a,x)=>a+pasDe(x),0)/ks.length):S.profil.pasDefaut||4000}
function calc(k,futur){const B=bmr();if(B==null)return null;const p=S.profil,w=p.poids;
  const pas=futur?pasMoyen7():pasEff(k);
  const se=futur?(()=>{const pl=S.profil.planning[dow(k)]||{};return pl.sport&&pl.sport!=='aucun'?{sport:pl.sport,duree:pl.duree||60,intens:pl.intens||'modere',prevue:true}:{sport:'aucun',prevue:false}})():seanceEff(k);
  const base=1.2*B,kcalDe=(s,d,i)=>(MET[s][i]-1)*w*(d/60),liste=se.sport==='aucun'?[]:(se.liste||[se]);
  let pasK=Math.max(0,pas-2000)*0.00055*w;
  const cardioK=liste.filter(x=>x.sport==='cardio').reduce((a,x)=>a+kcalDe('cardio',x.duree,x.intens||se.intens),0);
  const sportK=liste.reduce((a,x)=>a+kcalDe(x.sport,x.duree,x.intens||se.intens),0);
  pasK=Math.max(0,pasK-cardioK); // une course est déjà dans les pas : on garde le plus élevé des deux
  const act=!futur&&k<today()?(S.sante[k]||{}).kcal_actives:0; // journée finie et mesurée par la montre
  const D=act?Math.max(base,1.1*B+act):base+pasK+sportK;const but=butEff();let obj=Math.round(D+but);const floor=Math.max(p.sexe==='h'?1500:1200,Math.round(1.15*B));let releve=false;if(obj<floor){obj=floor;releve=true}
  const P=Math.round((but?1.8:1.6)*w),L=Math.round(.3*obj/9),G=Math.max(0,Math.round((obj-P*4-L*9)/4));
  return{B,mesure:act||0,base:Math.round(base),pasK:Math.round(pasK),sportK:Math.round(sportK),D:Math.round(D),obj,releve,P,G,L,se,pas}}
function cibleMenu(k){const s=S.semaine;const c=calc(k,true);
  if(s.kcalMode==='fixe'&&+s.kcal>=800){const kc=Math.round(+s.kcal);return{kcal:kc,P:c?c.P:Math.round(kc*.2/4),se:c?c.se:{sport:'aucun'}}}
  return c?{kcal:c.obj,P:c.P,se:c.se}:{kcal:1800,P:100,se:{sport:'aucun'}}}
function totals(k){const j=S.jours[k],t={kcal:0,P:0,G:0,L:0};(j&&j.repas||[]).forEach(r=>{t.kcal+=+r.kcal||0;t.P+=+r.proteines||0;t.G+=+r.glucides||0;t.L+=+r.lipides||0});return t}

/* ========== Toast, feuilles ========== */
let toastT=0;
function toast(msg,undo){const t=$('#toast');clearTimeout(toastT);t.className='toast';t.innerHTML=`<span>${esc(msg)}</span>`+(undo?'<button type="button">Annuler</button>':'');
  if(undo)t.querySelector('button').onclick=()=>{t.classList.add('hidden');undo()};toastT=setTimeout(()=>t.classList.add('hidden'),undo?6000:2400)}
let openSh=null,lastFocus=null;
function openSheet(id){closeSheet(true);lastFocus=document.activeElement;openSh=$('#'+id);openSh.classList.remove('hide');$('#scrim').classList.remove('hide');
  if(id==='sh-add')$('#navPlus').classList.add('open');setTimeout(()=>{const f=openSh.querySelector('input,textarea,button');if(f&&id!=='sh-dict')f.focus({preventScroll:true})},50)}
function closeSheet(silent){if(!openSh)return;const id=openSh.id;openSh.classList.add('hide');$('#scrim').classList.add('hide');$('#navPlus').classList.remove('open');openSh=null;
  if(id==='sh-dict')stopDict();if(!silent&&lastFocus&&lastFocus.focus)lastFocus.focus({preventScroll:true})}
$('#scrim').onclick=()=>closeSheet();
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&openSh)closeSheet()});

/* ========== Images ========== */
function resizeImg(file,max,q){return new Promise((res,rej)=>{const url=URL.createObjectURL(file),img=new Image();
  img.onload=()=>{let w=img.naturalWidth,h=img.naturalHeight;const s=Math.min(1,max/Math.max(w,h));w=Math.round(w*s);h=Math.round(h*s);
    const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);URL.revokeObjectURL(url);
    c.toBlob(b=>b?res(b):rej(AErr('img')),'image/jpeg',q)};img.onerror=()=>{URL.revokeObjectURL(url);rej(AErr('img'))};img.src=url})}

/* ========== Onglet Jour ========== */
let cur=today(),photoBlob=null,est=null,ideas=[],labelData=null;

function renderRing(k,c,t){
  const R=96,C=2*Math.PI*R,obj=c?c.obj:0,j=S.jours[k],repas=j&&j.repas||[];
  const tot=t.kcal,denom=c?Math.max(obj,tot):Math.max(tot,1);
  let s=`<defs><filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter><linearGradient id="creux" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f0a0b"/><stop offset=".55" stop-color="#1a1315"/><stop offset="1" stop-color="#382b2e"/></linearGradient></defs>`;
  const pas=c?c.pas:pasEff(k),lit=Math.round(Math.min(1,pasDe(k)/10000)*72);
  for(let i=0;i<72;i++){const a=i/72*2*Math.PI-Math.PI/2,long=i%6===0,r1=long?108:111,r2=117;
    s+=`<line x1="${(120+r1*Math.cos(a)).toFixed(1)}" y1="${(120+r1*Math.sin(a)).toFixed(1)}" x2="${(120+r2*Math.cos(a)).toFixed(1)}" y2="${(120+r2*Math.sin(a)).toFixed(1)}" stroke="${i<lit?'#ff9a8f':'#4a3a3e'}" stroke-width="${long?2:1.4}" stroke-linecap="round"/>`}
  s+=`<circle cx="120" cy="120" r="${R}" fill="none" stroke="url(#creux)" stroke-width="18"/>`;
  const over=c&&tot>obj;
  s+=`<circle cx="120" cy="120" r="84" fill="none" stroke="${over?'#f0404a':'none'}" stroke-width="2"/>`;
  let acc=0;s+='<g transform="rotate(-90 120 120)" filter="url(#glow)">';
  repas.forEach(r=>{const frac=(+r.kcal||0)/denom;const len=Math.max(0.01,frac*C-18);if(frac>0){
    s+=`<circle class="arc" cx="120" cy="120" r="${R}" fill="none" stroke="${MHEX[r.moment]||'#d0709a'}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${len.toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-(acc*C+9)).toFixed(2)}"/>`}acc+=frac});
  s+='</g>';$('#ring').innerHTML=s;
  $('#ring').setAttribute('aria-label',c?`${fmt(tot)} kcal mangées sur ${fmt(obj)}`:`${fmt(tot)} kcal mangées`);
  if(c){const rest=obj-tot;$('#rNum').textContent=fmt(Math.abs(rest));$('#rLbl').textContent=rest>=0?'kcal restantes':'kcal au-dessus'}
  else{$('#rNum').textContent=fmt(tot);$('#rLbl').textContent='kcal mangées'}
  $('#rPasTxt').textContent=fmt(pasDe(k))+' pas'}

function renderJour(){
  const k=cur,t=today(),isT=k===t,c=calc(k),tt=totals(k),j=S.jours[k];
  $('#dTitle').textContent=isT?"Aujourd'hui":cap(pkey(k).toLocaleDateString('fr-FR',{weekday:'long'}));
  $('#dDate').textContent=cap(longDate(k));$('#dNext').disabled=isT;
  renderRing(k,c,tt);$('#noProfil').hidden=!!c;
  $('#tObj').textContent=c?fmt(c.obj):'–';$('#tEat').textContent=fmt(tt.kcal);$('#tBurn').textContent=c?fmt(c.D):'–';
  const mc=[['Protéines',tt.P,c&&c.P,'#f0404a'],['Glucides',tt.G,c&&c.G,'#ffab5e'],['Lipides',tt.L,c&&c.L,'#f3d9c4']];
  $('#macros').innerHTML=mc.map(m=>`<div class="macro"><div class="row"><span>${m[0]}</span><span class="soft">${fmt(m[1])}${m[2]?' / '+fmt(m[2]):''} g</span></div><div class="bar"><i style="width:${m[2]?Math.min(100,m[1]/m[2]*100):0}%;background:${m[3]}"></i></div></div>`).join('');
  // Activité
  setVal($('#pasIn'),pasDe(k)||'');const se=seanceEff(k);pressSeg('#sportSeg',se.sport);
  $('#sportOpts').classList.toggle('hide',se.sport==='aucun');setVal($('#dureeIn'),se.duree||60);pressSeg('#intSeg',se.intens||'modere');
  $('#doneList').innerHTML=faites(k).map(x=>`<div class="done-item"><b>${esc(x.nom)}</b><span class="soft">${fmt(x.duree)} min${x.volume?' · '+fmt(x.volume)+' kg soulevés':''}</span></div>`).join('');
  $('#depTxt').textContent=c&&c.mesure?`Dépense mesurée par ton appareil : ${fmt(c.mesure)} kcal actives, soit ${fmt(c.D)} kcal sur la journée.`:c?(se.prevue?'Séance prévue dans ton planning. ':'')+`Dépense estimée : base ${fmt(c.base)} + pas ${fmt(c.pasK)} + séance ${fmt(c.sportK)} = ${fmt(c.D)} kcal.`+(c.releve?' Objectif relevé au minimum conseillé.':''):'';
  // Repas
  const repas=j&&j.repas||[];
  if(!repas.length)$('#mealList').innerHTML=`<p class="soft">${isT?'Ton assiette est encore vide. Touche le bouton + pour noter ton premier repas.':'Aucun repas noté ce jour-là. Tu peux en ajouter un oubli.'}</p>`;
  else $('#mealList').innerHTML=MOMENTS.filter(m=>repas.some(r=>r.moment===m)).map(m=>{const g=repas.map((r,i)=>[r,i]).filter(x=>x[0].moment===m);
    return `<div class="mgroup"><h3><i style="background:${MHEX[m]}"></i>${m}<span>${fmt(g.reduce((a,x)=>a+(+x[0].kcal||0),0))} kcal</span></h3>`+g.map(([r,i])=>`<div class="meal" data-i="${i}" role="button" tabindex="0" aria-label="Modifier ${esc(r.desc)}"><span class="cb" style="background:${MHEX[m]}"></span><div class="d"><small>${esc(r.heure||'')}</small><p>${esc(r.desc)}</p></div><span class="k">${fmt(r.kcal)}</span><button class="ibtn" data-del="${i}" aria-label="Supprimer ${esc(r.desc)}"><svg><use href="#i-trash"/></svg></button></div>`).join('')+'</div>'}).join('');
  // Bilan
  $('#bBilan').textContent=j&&j.bilan?'Refaire mon bilan':'Faire mon bilan';
  const b=j&&j.bilan;$('#bilanBox').innerHTML=b?`<p style="margin:12px 0 0;font-weight:600">${esc(b.titre)}</p>`+(b.bien&&b.bien.length?`<h3 style="color:var(--pist)">Ce qui va bien</h3><ul>${b.bien.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'')+(b.ajuster&&b.ajuster.length?`<h3 style="color:var(--apri)">À ajuster</h3><ul>${b.ajuster.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'')+(b.demain?`<div class="demain"><b style="color:var(--cyan)">Demain :</b> ${esc(b.demain)}</div>`:''):'';
  renderRecents();$$('.exclN').forEach(e=>e.textContent=S.profil.exclus.length+S.profil.refuses.length);
  if(document.activeElement!==$('#ideaMoment')&&!$('#ideaMoment').dataset.touched)$('#ideaMoment').value=(h=>h<10?'Petit-déjeuner':h<14?'Déjeuner':h<17?'Collation':'Dîner')(new Date().getHours());
  renderIdeas()}

$('#dPrev').onclick=()=>{cur=addD(cur,-1);est=null;renderEst();renderJour()};
$('#dNext').onclick=()=>{if(cur<today()){cur=addD(cur,1);est=null;renderEst();renderJour()}};
$('#rPas').onclick=()=>{showTab('suivi');setTimeout(()=>$('#cardPas').scrollIntoView({behavior:'smooth'}),60)};
$('#addMealBig').onclick=()=>openSheet('sh-add');
$('#mealList').addEventListener('click',e=>{const d=e.target.closest('[data-del]');if(d){e.stopPropagation();delMeal(cur,+d.dataset.del);return}const m=e.target.closest('.meal');if(m)openEdit(+m.dataset.i)});
$('#mealList').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.classList.contains('meal'))openEdit(+e.target.dataset.i)});

function addMeal(k,meal,msg){const j=jour(k,true);meal.heure=meal.heure||(k===today()?nowHM():'ajouté après coup');j.repas.push(meal);pushJour(k);renderAll();
  toast(msg||'Repas ajouté',()=>{const i=j.repas.indexOf(meal);if(i>=0){j.repas.splice(i,1);pushJour(k);renderAll()}})}
function delMeal(k,i){const j=S.jours[k];if(!j)return;const [m]=j.repas.splice(i,1);pushJour(k);renderAll();
  toast('Repas supprimé : '+str(m.desc,40),()=>{j.repas.splice(i,0,m);pushJour(k);renderAll()})}

/* --- Estimation --- */
function cleanEst(r,desc){const al=(Array.isArray(r.aliments)?r.aliments:[]).slice(0,12).map(a=>({nom:str(a.nom,60),portion:str(a.portion,30),kcal:int(a.kcal)})).filter(a=>a.nom);
  return{titre:str(r.titre,80)||str(desc,80)||'Repas',aliments:al,kcal:int(r.kcal)||al.reduce((s,a)=>s+a.kcal,0),proteines:int(r.proteines),glucides:int(r.glucides),lipides:int(r.lipides),remarque:str(r.remarque,200)}}
async function estimer(desc,blob){
  const p=`Tu es diététicien·ne. Estime les calories et les macronutriments de ce repas${blob?' (une photo est jointe)':''}. Suppose des portions courantes en France quand la quantité n'est pas précisée.${desc?`\nDescription : """${desc}"""`:''}
Réponds UNIQUEMENT par un objet JSON, sans texte autour :
{"titre":"nom court du repas","aliments":[{"nom":"riz basmati cuit","portion":"150 g","kcal":195}],"kcal":0,"proteines":0,"glucides":0,"lipides":0,"remarque":"une phrase sur l'hypothèse la plus incertaine"}
kcal entier, macros en grammes entiers.`;
  const r=await ask(p,{images:blob?[blob]:null});const e=cleanEst(r,desc);if(desc&&!blob)e.desc=str(desc,200);return e}
$('#bEstim').onclick=async()=>{const desc=str($('#mealTxt').value,500);$('#eatErr').textContent='';
  if(!desc&&!photoBlob){$('#eatErr').textContent='Décris ton repas ou ajoute une photo.';return}
  const b=$('#bEstim');b.disabled=true;b.innerHTML='<span class="spin"></span> Estimation…';
  try{est=await estimer(desc,photoBlob);est.desc=desc||est.titre;labelData=null;renderEst()}catch(e){$('#eatErr').textContent=aiMsg(e,'estim')}
  finally{b.disabled=false;b.textContent='Estimer les calories'}};
function ouvrir(s){const d=$(s);d.open=true;d.scrollIntoView({behavior:'smooth',block:'start'})}
function defMoment(){return cur===today()?momentByHour(new Date().getHours()):'Dîner'}
function renderEst(){const box=$('#estBox');
  if(labelData){const L=labelData;$('#cardEat').open=true;box.classList.remove('hide');
    box.innerHTML=`<b>${esc(L.produit)}</b><p class="soft small">Pour 100 g : ${fmt(L.pour100.kcal)} kcal · P ${fmt(L.pour100.proteines)} g · G ${fmt(L.pour100.glucides)} g · L ${fmt(L.pour100.lipides)} g</p>
    <div class="grid2"><div><label class="f" for="lbQ">Quantité mangée (g)</label><input type="number" inputmode="numeric" id="lbQ" value="${L.portion_g||100}"></div><div><label class="f" for="lbM">Moment</label><select id="lbM">${momentOpts(defMoment())}</select></div></div>
    <div class="pills" id="lbRes"></div><div class="row"><button class="btn main" id="lbAdd" style="flex:1">Ajouter à ma journée</button><button class="btn" id="lbCancel">Annuler</button></div>`;
    const upd=()=>{const q=+$('#lbQ').value||0,f=q/100;$('#lbRes').innerHTML=`<span class="pill">${fmt(L.pour100.kcal*f)} kcal</span><span class="pill" style="color:var(--tom)">P ${fmt(L.pour100.proteines*f)} g</span><span class="pill" style="color:var(--apri)">G ${fmt(L.pour100.glucides*f)} g</span><span class="pill" style="color:var(--lil)">L ${fmt(L.pour100.lipides*f)} g</span>`};
    upd();$('#lbQ').oninput=upd;
    $('#lbAdd').onclick=()=>{const q=+$('#lbQ').value||0,f=q/100;addMeal(cur,{desc:`${L.produit} (${fmt(q)} g)`,kcal:Math.round(L.pour100.kcal*f),moment:$('#lbM').value,proteines:Math.round(L.pour100.proteines*f),glucides:Math.round(L.pour100.glucides*f),lipides:Math.round(L.pour100.lipides*f),aliments:[]},'Produit ajouté');labelData=null;renderEst()};
    $('#lbCancel').onclick=()=>{labelData=null;renderEst()};return}
  if(!est){box.classList.add('hide');box.innerHTML='';return}
  $('#cardEat').open=true;box.classList.remove('hide');
  box.innerHTML=`<b>${esc(est.titre)}</b>`+est.aliments.map(a=>`<div class="food"><span>${esc(a.nom)} <span class="soft">· ${esc(a.portion)}</span></span><span>${fmt(a.kcal)} kcal</span></div>`).join('')+
  `<div class="pills"><span class="pill" style="color:var(--tom)">P ${fmt(est.proteines)} g</span><span class="pill" style="color:var(--apri)">G ${fmt(est.glucides)} g</span><span class="pill" style="color:var(--lil)">L ${fmt(est.lipides)} g</span></div>`+
  (est.remarque?`<p class="soft small">${esc(est.remarque)}</p>`:'')+
  `<div class="grid2"><div><label class="f" for="esK">Total retenu (kcal)</label><input type="number" inputmode="numeric" id="esK" value="${est.kcal}"></div><div><label class="f" for="esM">Moment</label><select id="esM">${momentOpts(defMoment())}</select></div></div>
  <div class="row" style="margin-top:12px"><button class="btn main" id="esAdd" style="flex:1">Ajouter à ma journée</button><button class="btn" id="esCancel">Annuler</button></div>`;
  $('#esAdd').onclick=()=>{const k=int($('#esK').value),f=est.kcal?k/est.kcal:1;
    addMeal(cur,{desc:str(est.desc||est.titre,200),kcal:k,moment:$('#esM').value,proteines:Math.round(est.proteines*f),glucides:Math.round(est.glucides*f),lipides:Math.round(est.lipides*f),aliments:est.aliments},'Ajouté : '+fmt(k)+' kcal');
    est=null;photoBlob=null;$('#mealTxt').value='';renderThumb();renderEst()};
  $('#esCancel').onclick=()=>{est=null;renderEst()}}
function renderThumb(){const t=$('#thumb');if(photoBlob){t.classList.remove('hide');const u=URL.createObjectURL(photoBlob);$('#thumbImg').src=u}else t.classList.add('hide')}
$('#rmPhoto').onclick=()=>{photoBlob=null;renderThumb()};
let photoAuto=false;
$('#bPhoto').onclick=()=>{photoAuto=false;$('#fPhoto').click()};
$('#fPhoto').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;$('#eatErr').textContent='';
  try{photoBlob=await resizeImg(f,1024,.82);renderThumb();if(photoAuto){photoAuto=false;$('#bEstim').click()}}catch(er){$('#eatErr').textContent='Impossible de lire cette photo. Essaie une autre image.'}};
$('#bLabel').onclick=()=>$('#fLabel').click();
$('#fLabel').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;$('#eatErr').textContent='';showTab('jour');$('#cardEat').scrollIntoView({behavior:'smooth'});
  const b=$('#bEstim');b.disabled=true;b.innerHTML='<span class="spin"></span> Lecture de l\'étiquette…';
  try{const blob=await resizeImg(f,1280,.85);
    const r=await ask(`Voici la photo d'une étiquette nutritionnelle (ou d'un emballage). Lis les valeurs pour 100 g (ou 100 ml).
Réponds UNIQUEMENT par un objet JSON : {"produit":"nom du produit","portion_g":0,"pour100":{"kcal":0,"proteines":0,"glucides":0,"lipides":0},"lisible":true}
portion_g = portion indiquée sur l'emballage, sinon une portion courante. lisible=false si tu ne peux pas lire les valeurs.`,{images:[blob]});
    const p=r.pour100||{};const L={produit:str(r.produit,60)||'Produit',portion_g:int(r.portion_g)||100,pour100:{kcal:+p.kcal||0,proteines:+p.proteines||0,glucides:+p.glucides||0,lipides:+p.lipides||0}};
    if(r.lisible===false||!L.pour100.kcal){$('#eatErr').textContent="Je n'arrive pas à lire l'étiquette. Reprends la photo bien à plat, avec le tableau nutritionnel net.";return}
    labelData=L;est=null;renderEst()}
  catch(er){$('#eatErr').textContent=er.code==='img'?'Impossible de lire cette photo. Essaie une autre image.':aiMsg(er,'estim')}
  finally{b.disabled=false;b.textContent='Estimer les calories'}};

/* --- Saisie sans IA --- */
$('#mnAdd').onclick=()=>{const k=int($('#mnK').value),d=str($('#mealTxt').value,200);$('#eatErr').textContent='';
  if(!d||!k){$('#eatErr').textContent='Décris ton repas et indique ses calories.';return}
  addMeal(cur,{desc:d,kcal:k,moment:defMoment(),proteines:int($('#mnP').value),glucides:int($('#mnG').value),lipides:int($('#mnL').value),aliments:[]});
  ['#mnK','#mnP','#mnG','#mnL','#mealTxt'].forEach(s=>$(s).value='');$('#manDet').open=false};

/* --- Récents --- */
function renderRecents(){const seen=new Set(),out=[];
  Object.keys(S.jours).sort().reverse().some(k=>{(S.jours[k].repas||[]).slice().reverse().forEach(r=>{const n=norm(r.desc);if(n&&!seen.has(n)&&out.length<8){seen.add(n);out.push(r)}});return out.length>=8});
  $('#recentBox').classList.toggle('hide',!out.length);
  $('#recent').innerHTML=out.map((r,i)=>`<button class="chip" data-r="${i}">${esc(r.desc.length>28?r.desc.slice(0,27)+'…':r.desc)} · ${fmt(r.kcal)}</button>`).join('');
  $('#recent').onclick=e=>{const b=e.target.closest('[data-r]');if(!b)return;const r=out[+b.dataset.r];
    const m=(est&&$('#esM'))?$('#esM').value:defMoment();
    addMeal(cur,{desc:r.desc,kcal:r.kcal,moment:m,proteines:r.proteines||0,glucides:r.glucides||0,lipides:r.lipides||0,aliments:copyJ(r.aliments||[])},'Ajouté : '+fmt(r.kcal)+' kcal')}}

/* --- Idées --- */
$('#ideaMoment').innerHTML=momentOpts('Déjeuner');$('#ideaMoment').onchange=()=>{$('#ideaMoment').dataset.touched=1};
function recentNames(days,n){const t=today(),o=[];for(let i=0;i<days;i++){const j=S.jours[addD(t,-i)];(j&&j.repas||[]).forEach(r=>o.push(str(r.desc,60)))}return [...new Set(o)].slice(-n)}
$('#bIdeas').onclick=findIdeas;
async function findIdeas(){const m=$('#ideaMoment').value,c=calc(cur),tt=totals(cur);$('#ideaErr').textContent='';
  const budget=c?Math.max(250,c.obj-tt.kcal):600,prot=c?Math.max(15,c.P-tt.P):30,rec=recentNames(5,15);
  const b=$('#bIdeas');b.disabled=true;b.innerHTML='<span class="spin"></span> Je cherche…';
  try{const r=await ask(`Tu es un·e chef·fe et diététicien·ne. Propose 3 idées de repas pour le moment « ${m} ».
Budget : environ ${fmt(budget)} kcal maximum pour ce repas${m==='Collation'?' (une collation reste légère, 150 à 300 kcal)':''}, et viser environ ${fmt(prot)} g de protéines restantes sur la journée.
${INSPI_TXT}
La personne aime la cuisine du monde et veut de la variété, pas des plats basiques : par exemple mexicaine, japonaise, coréenne, thaïe, vietnamienne, indienne, libanaise, nord-africaine (marocaine, algérienne, tunisienne), italienne, espagnole, grecque, française, péruvienne, éthiopienne… Les 3 idées doivent venir de 3 cuisines différentes. Plats faisables à la maison en moins de 40 min ou faciles à trouver.
${CONTRAINTES()}
À éviter car mangé récemment : ${rec.length?rec.join(' ; '):'rien'}.
Réponds UNIQUEMENT par un objet JSON : {"idees":[{"nom":"","cuisine":"","kcal":0,"proteines":0,"glucides":0,"lipides":0,"inspi":"","temps":"20 min","description":"une phrase appétissante","ingredients":["…"]}]}`);
    ideas=(Array.isArray(r.idees)?r.idees:[]).slice(0,3).map(x=>({nom:str(x.nom,80),cuisine:str(x.cuisine,40),kcal:int(x.kcal),proteines:int(x.proteines),glucides:int(x.glucides),lipides:int(x.lipides),inspi:inspiOK(x.inspi),temps:str(x.temps,20),description:str(x.description,200),moment:m})).filter(x=>x.nom);
    renderIdeas()}catch(e){$('#ideaErr').textContent=aiMsg(e)}finally{b.disabled=false;b.textContent=ideas.length?"D'autres idées":'Trouver des idées'}}
function renderIdeas(){$('#ideas').innerHTML=ideas.map((x,i)=>`<div class="idea"><div class="row" style="justify-content:space-between"><span class="small">${flag(x.cuisine)} ${esc(x.cuisine)}</span><span class="soft small">${esc(x.temps)}</span></div>
  <button class="nm" data-rec="${i}">${esc(x.nom)}</button><div>${inspiLink(x.inspi)}</div><p class="small" style="margin:6px 0">${esc(x.description)}</p>
  <button class="lnk" data-rec="${i}" style="background:none;border:0;color:var(--cyan);cursor:pointer;padding:0;min-height:36px;font-weight:600">Recette et liste de courses ›</button>
  <div class="pills"><span class="pill">${fmt(x.kcal)} kcal</span><span class="pill" style="color:var(--tom)">P ${fmt(x.proteines)}</span><span class="pill" style="color:var(--apri)">G ${fmt(x.glucides)}</span><span class="pill" style="color:var(--lil)">L ${fmt(x.lipides)}</span></div>
  <div class="row"><button class="btn sm main" data-ate="${i}">Je l'ai mangé</button><button class="btn sm" data-no="${i}"><svg><use href="#i-down"/></svg>Pas pour moi</button></div></div>`).join('')}
$('#ideas').addEventListener('click',e=>{let b;
  if(b=e.target.closest('[data-rec]')){const x=ideas[+b.dataset.rec];openRecette(x,{src:'idea'})}
  else if(b=e.target.closest('[data-ate]')){const x=ideas[+b.dataset.ate];addMeal(cur,{desc:x.nom,kcal:x.kcal,moment:x.moment,proteines:x.proteines,glucides:x.glucides,lipides:x.lipides,aliments:[]},'Ajouté : '+fmt(x.kcal)+' kcal')}
  else if(b=e.target.closest('[data-no]')){const i=+b.dataset.no,x=ideas[i];refuse(x.nom,()=>{ideas.splice(i,0,x);renderIdeas()});ideas.splice(i,1);renderIdeas()}});
function refuse(nom,undoExtra){const p=S.profil;if(!p.refuses.includes(nom)){p.refuses.push(nom);if(p.refuses.length>150)p.refuses.shift()}pushProfil();renderAll();
  toast('Plus jamais proposé : '+str(nom,40),()=>{const i=p.refuses.indexOf(nom);if(i>=0)p.refuses.splice(i,1);pushProfil();if(undoExtra)undoExtra();renderAll()})}
$('#bExclIdeas').onclick=()=>openExcl();

/* --- Activité --- */
let pasT=0;
$('#pasIn').oninput=()=>{clearTimeout(pasT);pasT=setTimeout(()=>{const j=jour(cur,true);j.pas=int($('#pasIn').value);j.pasManuel=j.pas>0;pushJour(cur);renderAll()},700)};
function touchSport(fn){const j=jour(cur,true);if(!j.sportSet){const se=seanceEff(cur);j.sport=se.sport;j.duree=se.duree||60;j.intens=se.intens||'modere'}j.sportSet=true;fn(j);pushJour(cur);renderAll()}
$('#sportSeg').onclick=e=>{const b=e.target.closest('button');if(b)touchSport(j=>{j.sport=b.dataset.v})};
$('#intSeg').onclick=e=>{const b=e.target.closest('button');if(b)touchSport(j=>{j.intens=b.dataset.v})};
$('#dureeIn').onchange=()=>touchSport(j=>{j.duree=clampN(int($('#dureeIn').value)||60,5,300)});

/* --- Modifier --- */
let edI=-1;
function openEdit(i){const j=S.jours[cur],r=j&&j.repas[i];if(!r)return;edI=i;
  $('#edDesc').value=r.desc;$('#edKcal').value=r.kcal;$('#edMoment').innerHTML=momentOpts(r.moment);
  $('#edFoods').innerHTML=(r.aliments||[]).map(a=>`<div class="food"><span>${esc(a.nom)} <span class="soft">· ${esc(a.portion)}</span></span><span>${fmt(a.kcal)} kcal</span></div>`).join('');
  $('#edRedo').classList.toggle('hide',cur===today());openSheet('sh-edit')}
$('#edSave').onclick=()=>{const j=S.jours[cur],r=j&&j.repas[edI];if(!r)return;const nk=int($('#edKcal').value),f=r.kcal?nk/r.kcal:1;
  r.desc=str($('#edDesc').value,200)||r.desc;r.moment=$('#edMoment').value;if(nk!==r.kcal){r.proteines=Math.round((r.proteines||0)*f);r.glucides=Math.round((r.glucides||0)*f);r.lipides=Math.round((r.lipides||0)*f);r.kcal=nk}
  pushJour(cur);closeSheet();renderAll();toast('Repas modifié')};
$('#edRedo').onclick=()=>{const r=S.jours[cur].repas[edI];closeSheet();const m=copyJ(r);delete m.heure;addMeal(today(),m,'Ajouté à aujourd\'hui')};
$('#edDel').onclick=()=>{closeSheet();delMeal(cur,edI)};
$('#edClose').onclick=()=>closeSheet();

/* --- Bilan du soir --- */
const OBJN={'-500':'perdre du poids','-300':'perdre du poids en douceur','0':'maintenir son poids','300':'prendre du muscle'};
$('#bBilan').onclick=async()=>{const j=S.jours[cur];$('#bilanErr').textContent='';if(!j||!j.repas||!j.repas.length){$('#bilanErr').textContent='Ajoute au moins un repas pour avoir un bilan.';return}
  const c=calc(cur),t=totals(cur),se=seanceEff(cur);const b=$('#bBilan');b.disabled=true;b.innerHTML='<span class="spin"></span> Je fais le point…';
  const data={date:cur,objectif:c?c.obj:null,mange:t.kcal,proteines:t.P,glucides:t.G,lipides:t.L,pas:pasDe(cur),sport:se.sport!=='aucun'?`${SPORTN[se.sport]} ${se.duree} min`:'repos',repas:j.repas.map(r=>`${r.moment} : ${r.desc} (${r.kcal} kcal)`)};
  try{const r=await ask(`Tu es une coach nutrition bienveillante et concrète. Fais le bilan de cette journée, en français, en tutoyant.
Objectif de la personne : ${hasProfil()?OBJN[String(S.profil.obj)]:'non renseigné'}. Repères du jour : protéines ${c?c.P:'?'} g, glucides ${c?c.G:'?'} g, lipides ${c?c.L:'?'} g.
Journée : ${JSON.stringify(data)}
Pas de jugement, pas de culpabilisation. Ne recommande jamais de sauter un repas ni de descendre sous l'objectif.
Réponds UNIQUEMENT par un objet JSON : {"titre":"une phrase de synthèse","bien":["1 à 3 points courts"],"ajuster":["0 à 2 points courts"],"demain":"un conseil concret pour demain"}`);
    j.bilan={titre:str(r.titre,200),bien:arr(r.bien,3),ajuster:arr(r.ajuster,2),demain:str(r.demain,240)};pushJour(cur);renderAll()}
  catch(e){$('#bilanErr').textContent=aiMsg(e)}finally{b.disabled=false;b.textContent=S.jours[cur]&&S.jours[cur].bilan?'Refaire mon bilan':'Faire mon bilan'}};

/* --- Menu + et dictée express --- */
$('#navPlus').onclick=()=>{if(openSh&&openSh.id==='sh-add')closeSheet();else openSheet('sh-add')};
$('#aWrite').onclick=()=>{closeSheet(true);showTab('jour');ouvrir('#cardEat');setTimeout(()=>$('#mealTxt').focus(),300)};
$('#aPhoto').onclick=()=>{closeSheet(true);showTab('jour');if(cur!==today()){cur=today();renderAll()}photoAuto=true;ouvrir('#cardEat');$('#fPhoto').click()};
$('#aLabel').onclick=()=>{closeSheet(true);$('#fLabel').click()};
$('#aExcl').onclick=()=>{closeSheet(true);openExcl()};
$('#aIdea').onclick=()=>{closeSheet(true);showTab('jour');ouvrir('#cardIdeas');if(!ideas.length)findIdeas()};
let dictOn=false,dictTxt='',dictBusy=false;
$('#aDict').onclick=()=>{openSheet('sh-dict');dictTxt='';$('#dictBig').value='';$('#dictPartial').textContent='';$('#dictErr').textContent='';
  $('#dictKbd').classList.toggle('hide',!!dict);if(dict)startDict();else setTimeout(()=>$('#dictBig').focus(),80)};
$('#bDict').onclick=$('#aDict').onclick;
function startDict(){if(!dict)return;try{const p=dict.start();dictOn=true;$('#orb').classList.add('on');if(p&&p.catch)p.catch(e=>{dictOn=false;$('#orb').classList.remove('on');$('#dictKbd').classList.remove('hide');if(e&&e.code==='not_granted')dict=null;setupDictUI()})}catch(e){}}
function stopDict(){if(dict&&dictOn){try{dict.stop()}catch(e){}}dictOn=false;$('#orb').classList.remove('on')}
function wireDict(){if(!dict)return;
  dict.onPartial(({text})=>{if(openSh&&openSh.id==='sh-dict')$('#dictPartial').textContent=text?`« ${text} »`:''});
  dict.onFinal(({text})=>{if(!(openSh&&openSh.id==='sh-dict'))return;dictTxt=(dictTxt+' '+text).trim();$('#dictBig').value=dictTxt;$('#dictPartial').textContent=''});
  dict.onState(({state})=>{if(state==='listening'){dictOn=true;$('#orb').classList.add('on')}else if(state==='idle'){const was=dictOn;dictOn=false;$('#orb').classList.remove('on');
    if(was&&openSh&&openSh.id==='sh-dict'&&str($('#dictBig').value))dictAdd()}})}
$('#dictAdd').onclick=()=>{if(dictOn){stopDict()}dictAdd()};
$('#dictClose').onclick=()=>closeSheet();
async function dictAdd(){if(dictBusy)return;const txt=str($('#dictBig').value,500);$('#dictErr').textContent='';
  if(!txt){$('#dictErr').textContent='Je n\'ai rien entendu. Dicte ton repas puis touche « Ajouter ».';return}
  dictBusy=true;const b=$('#dictAdd');b.disabled=true;b.innerHTML='<span class="spin"></span> J\'estime…';
  try{const e=await estimer(txt,null);const k=cur===today()?cur:cur;closeSheet(true);
    addMeal(k,{desc:txt,kcal:e.kcal,moment:k===today()?momentByHour(new Date().getHours()):'Dîner',proteines:e.proteines,glucides:e.glucides,lipides:e.lipides,aliments:e.aliments},`${fmt(e.kcal)} kcal ajoutées · ${e.titre}`)}
  catch(er){$('#dictErr').textContent=aiMsg(er,'estim')}finally{dictBusy=false;b.disabled=false;b.textContent='Ajouter'}}
function setupDictUI(){$('#bDict').classList.toggle('hide',!dict);$('#dictNote').classList.toggle('hide',!!dict)}

/* ========== Onglet Repas : module hebdo ========== */
const MSHORT={'Petit-déjeuner':'Petit-déj.','Déjeuner':'Déjeuner','Collation':'Collation','Dîner':'Dîner'};
const PRIO=['Dîner','Déjeuner','Petit-déjeuner','Collation'];
$('#wJour').innerHTML=ORDER.map(d=>`<option value="${d}">${cap(JOURS[d])}</option>`).join('');
const countMenu=()=>{let n=0;for(let d=0;d<7;d++)MOMENTS.forEach(m=>{if(S.profil.repasPlan[d][m]==='cuisine')n++});return n};
const validMail=e=>/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e||'');
function periodStart(){const t=today(),diff=(dow(t)-(+S.semaine.jour||0)+7)%7;return addD(t,-diff)}
function renderWeekSet(){const s=S.semaine;
  setVal($('#wBudget'),s.budget??'');$('#wPers').textContent=s.personnes;$('#wRepas').textContent=countMenu();
  pressSeg('#wKcalSeg',s.kcalMode);$('#wKcalBox').classList.toggle('hide',s.kcalMode!=='fixe');setVal($('#wKcal'),s.kcal||'');
  pressSeg('#wStartSeg',s.start);setVal($('#wEmail'),s.email);if(document.activeElement!==$('#wJour'))$('#wJour').value=String(s.jour);$('#wAuto').checked=!!s.auto;
  $('#wMailStatus').textContent=(s.dernierEnvoiLe?`Dernier envoi : ${new Date(s.dernierEnvoiLe).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'})}.`:'Aucune liste envoyée pour l\'instant.')+(s.auto&&s.email?` Prochain envoi : ${JOURS[+s.jour]} (à l'ouverture de FitTracker).`:'')}
const setW=(fn,rescale)=>{fn(S.semaine);pushSemaine();if(rescale&&S.menus){S.menus.jours.forEach(rescaleDay);pushMenus()}renderAll()};
$('#wBudget').onchange=()=>setW(s=>{const v=+String($('#wBudget').value).replace(',','.');s.budget=v>0?Math.round(v*100)/100:null});
$('#wPmin').onclick=()=>setW(s=>{s.personnes=Math.max(1,s.personnes-1)});
$('#wPplus').onclick=()=>setW(s=>{s.personnes=Math.min(12,s.personnes+1)});
$('#wKcalSeg').onclick=e=>{const b=e.target.closest('button');if(b)setW(s=>{s.kcalMode=b.dataset.v},true)};
$('#wKcal').onchange=()=>setW(s=>{s.kcal=clampN(int($('#wKcal').value)||2000,1000,5000)},true);
$('#wStartSeg').onclick=e=>{const b=e.target.closest('button');if(b)setW(s=>{s.start=b.dataset.v})};
$('#wEmail').onchange=()=>setW(s=>{s.email=str($('#wEmail').value,120)});
$('#wJour').onchange=()=>setW(s=>{s.jour=+$('#wJour').value});
$('#wAuto').onchange=()=>{const on=$('#wAuto').checked;if(on&&!validMail(S.semaine.email)){$('#weekErr').textContent='Ajoute ton adresse e-mail pour recevoir la liste.';$('#wAuto').checked=false;return}$('#weekErr').textContent='';setW(s=>{s.auto=on});toast(on?'Envoi hebdo activé':'Envoi hebdo désactivé')};
function stepRepas(delta){const rp=S.profil.repasPlan;
  if(delta>0){for(const m of PRIO)for(const d of ORDER)if(rp[d][m]==='non'){rp[d][m]='cuisine';return planChanged()}}
  else{for(const m of [...PRIO].reverse())for(const d of [...ORDER].reverse())if(rp[d][m]==='cuisine'){rp[d][m]='non';return planChanged()}}}
$('#wRplus').onclick=()=>stepRepas(1);$('#wRmin').onclick=()=>stepRepas(-1);

/* --- Grille des repas --- */
function renderGrid(){const rp=S.profil.repasPlan,td=dow(today());
  let h='<div></div>'+MOMENTS.map(m=>`<button class="mh" data-col="${m}" style="text-align:center;color:${MHEX[m]}">${MSHORT[m]}</button>`).join('');
  ORDER.forEach(d=>{h+=`<div class="hd${d===td?' today':''}" style="text-align:left;align-self:center">${cap(JOURS[d].slice(0,3))}.</div>`;
    MOMENTS.forEach(m=>{const v=rp[d][m];h+=`<button class="wcell ${v}" data-d="${d}" data-m="${m}" aria-label="${cap(JOURS[d])} ${m} : ${v==='cuisine'?'menu':v==='travail'?'travail':'pas de repas'}">${v==='cuisine'?`<span class="dot" style="background:${MHEX[m]}"></span>`:v==='travail'?'<svg><use href="#i-work"/></svg>':'—'}</button>`})});
  $('#wgrid').style.gridTemplateColumns='52px repeat(4,1fr)';$('#wgrid').innerHTML=h}
$('#wgrid').onclick=e=>{const rp=S.profil.repasPlan;let b;
  if(b=e.target.closest('[data-col]')){const m=b.dataset.col,allOff=ORDER.every(d=>rp[d][m]==='non');ORDER.forEach(d=>{if(allOff)rp[d][m]='cuisine';else if(rp[d][m]!=='non')rp[d][m]='non'});planChanged();toast(allOff?`« ${m} » remis toute la semaine`:`« ${m} » retiré toute la semaine`)}
  else if(b=e.target.closest('.wcell')){const d=+b.dataset.d,m=b.dataset.m,v=rp[d][m];rp[d][m]=v==='cuisine'?'travail':v==='travail'?'non':'cuisine';planChanged()}};
function planChanged(){if(S.menus){S.menus.jours.forEach(rescaleDay);pushMenus()}pushProfil();renderAll();toast('Planning mis à jour')}

/* --- Menus --- */
let menuDay=0,busy=false;
function rescaleDay(day){const k=day.date,plan=S.profil.repasPlan[dow(k)],c=cibleMenu(k),skip=day.skip||[];
  const trav=MOMENTS.filter(m=>plan[m]==='travail'),reserve=trav.reduce((s,m)=>s+RES[m]*c.kcal,0);
  const act=(day.repas||[]).filter(r=>plan[r.moment]==='cuisine'&&!skip.includes(r.moment));
  const sum=act.reduce((s,r)=>s+((r.base&&r.base.kcal)||r.kcal||0),0),f=sum?clampN((c.kcal-reserve)/sum,.7,1.6):1;
  (day.repas||[]).forEach(r=>{const b=r.base||(r.base={kcal:r.kcal,proteines:r.proteines,glucides:r.glucides,lipides:r.lipides});
    r.kcal=Math.round(b.kcal*f);r.proteines=Math.round(b.proteines*f);r.glucides=Math.round(b.glucides*f);r.lipides=Math.round(b.lipides*f);r.portion=Math.abs(f-1)>.05?Math.round(f*10)/10:null});
  day.cible=c.kcal;day.P=c.P;day.reserve=Math.round(reserve)}
function weekNames(exceptDay){const o=[];(S.menus&&S.menus.jours||[]).forEach(d=>{if(d!==exceptDay)(d.repas||[]).forEach(r=>o.push(r.nom))});return o}
function budgetLine(){const s=S.semaine,n=countMenu();if(!s.budget)return`Courses pour ${s.personnes} personne(s).`;
  return`Budget courses : environ ${fmt(s.budget)} € pour la semaine, pour ${s.personnes} personne(s) et ${n} repas cuisinés, soit ≈ ${(s.budget/Math.max(1,n)).toLocaleString('fr-FR',{maximumFractionDigits:2})} € par repas pour tout le foyer. Choisis des plats et des ingrédients compatibles avec ce budget (produits de saison, féculents, légumineuses, protéines abordables), en réutilisant des ingrédients d'un jour à l'autre pour limiter le gaspillage.`}
async function genDay(day,redo){const k=day.date,d=dow(k),plan=S.profil.repasPlan[d],c=cibleMenu(k),skip=day.skip||[];
  const aC=MOMENTS.filter(m=>plan[m]==='cuisine'&&!skip.includes(m)),trav=MOMENTS.filter(m=>plan[m]==='travail');
  if(!aC.length){day.repas=[];rescaleDay(day);return}
  const reserve=Math.round(trav.reduce((s,m)=>s+RES[m],0)*c.kcal);
  const spec=`${cap(JOURS[d])} ${shortDate(k)} : objectif ${c.kcal} kcal et ${c.P} g de protéines, ${c.se&&c.se.sport!=='aucun'?SPORTN[c.se.sport]+' prévu':'repos'}. Repas à composer : ${aC.join(', ')}.`+(trav.length?` Pris au travail avec menu imposé (ne rien proposer, compter environ ${reserve} kcal) : ${trav.join(', ')}.`:'');
  const avoid=[...new Set([...recentNames(4,10),...weekNames(day),...(redo?(day.repas||[]).map(r=>r.nom):[])])];
  const r=await ask(`Tu es chef·fe et diététicien·ne. Compose le menu de cette journée :
${spec}
Ne compose QUE les repas listés « à composer », et répartis entre eux les calories et protéines du jour (après avoir retiré ce qui est compté pour les repas pris au travail). Les calories et protéines sont par personne.
${budgetLine()}
${INSPI_TXT}
Varie les cuisines du monde (mexicaine, japonaise, coréenne, thaïe, vietnamienne, indienne, libanaise, nord-africaine, italienne, espagnole, grecque, française, péruvienne…). Déjeuner et dîner de cuisines différentes. Plats faisables en moins de 40 min.
${CONTRAINTES()}
Déjà prévus les autres jours ou mangés récemment, à ne pas répéter : ${avoid.length?avoid.join(' ; '):'rien'}.
Réponds UNIQUEMENT par un objet JSON court : {"repas":[{"moment":"Déjeuner","nom":"","cuisine":"","inspi":"","kcal":0,"proteines":0,"glucides":0,"lipides":0}]}
moment écrit exactement : Petit-déjeuner, Déjeuner, Collation ou Dîner.`,{timeout:90000});
  const seen=new Set();
  const rep=(Array.isArray(r.repas)?r.repas:[]).map(x=>({moment:MOMENTS.includes(x.moment)?x.moment:'',nom:str(x.nom,80),cuisine:str(x.cuisine,40),inspi:inspiOK(x.inspi),kcal:int(x.kcal),proteines:int(x.proteines),glucides:int(x.glucides),lipides:int(x.lipides)}))
    .filter(x=>x.nom&&aC.includes(x.moment)&&!seen.has(x.moment)&&seen.add(x.moment)).slice(0,5);
  if(!rep.length)throw AErr('bad_json');
  rep.forEach(x=>{x.base={kcal:x.kcal,proteines:x.proteines,glucides:x.glucides,lipides:x.lipides};x.vus=[x.nom];x.cuisinesVues=[x.cuisine]});
  day.repas=rep;rescaleDay(day)}
function nextMonday(){const t=today(),d=dow(t);return addD(t,((8-d)%7)||7)}
async function composeWeek(base){$('#menuErr').textContent='';
  if(!hasProfil()&&S.semaine.kcalMode!=='fixe'){$('#menuErr').textContent='Remplis d\'abord ton profil : l\'app calcule alors tes besoins.';return false}
  if(busy)return false;
  if(base||!sample)return composeBase();
  busy=true;$$('[data-compose]').forEach(x=>x.disabled=true);const b=$('#bCompose');showRepas('menus');
  const start=S.semaine.start==='lundi'?nextMonday():today();
  const old=S.menus;S.menus={debut:start,maj:today(),jours:[...Array(7)].map((_,i)=>({date:addD(start,i),skip:[],repas:[]})),courses:[],coches:{},personnes:S.semaine.personnes,budget:S.semaine.budget};
  let fails=0;
  for(let i=0;i<7;i++){b.innerHTML=`<span class="spin"></span> Je cuisine… ${i}/7`;let ok=false;
    for(let t=0;t<2&&!ok;t++){try{await genDay(S.menus.jours[i]);ok=true}catch(e){if(e.code==='rate_limited'||e.code==='not_granted'||e.code==='no_sample'){$('#menuErr').textContent=aiMsg(e);t=2}}}
    if(!ok)fails++;menuDay=0;renderMenus()}
  if(fails===7){S.menus=old;busy=false;$$('[data-compose]').forEach(x=>x.disabled=false);b.textContent='Composer ma semaine';if(!$('#menuErr').textContent)$('#menuErr').textContent="La réponse de l'IA est arrivée incomplète. Réessaie.";renderAll();return false}
  if(fails)$('#menuErr').textContent=`${fails} jour${fails>1?'s n\'ont':' n\'a'} pas pu être composé${fails>1?'s':''}. Ouvre-le et touche « Refaire ce jour ».`;
  b.innerHTML='<span class="spin"></span> Je fais la liste de courses…';pushMenus();
  let okC=true;try{await genCourses()}catch(e){okC=false;$('#menuErr').textContent+=(($('#menuErr').textContent?' ':'')+'Liste de courses : '+aiMsg(e))}
  busy=false;$$('[data-compose]').forEach(x=>x.disabled=false);renderAll();if(okC)showRepas('courses');toast('Ta semaine est prête');return okC}
$$('[data-compose]').forEach(b=>b.onclick=()=>composeWeek(b.dataset.compose==='base'));

/* --- Menus et courses sans IA (plats de menus-base.js) --- */
const MB=window.MENUS_BASE,estBase=()=>!!(S.menus&&S.menus.source==='base');
const possibles=m=>MB.PLATS.filter(p=>p.moment===(m==='Déjeuner'||m==='Dîner'?'repas':m)&&MB.autorise(p,S.profil.exclus,S.profil.refuses));
function repasBase(m,p){const v=MB.valeurs(p);return{moment:m,plat:p.id,nom:p.nom,cuisine:p.cuisine,inspi:'',...v,base:{...v}}}
function aCuisiner(day){const plan=S.profil.repasPlan[dow(day.date)],skip=day.skip||[];return MOMENTS.filter(m=>plan[m]==='cuisine'&&!skip.includes(m))}
function portionsBase(jours){const n=S.semaine.personnes||1,o=[];
  jours.forEach(d=>{const ms=aCuisiner(d);(d.repas||[]).forEach(r=>{const plat=r.plat&&MB.plat(r.plat);if(plat&&ms.includes(r.moment))o.push({plat,f:n*r.kcal/((r.base&&r.base.kcal)||r.kcal)})})});return o}
/* Part d'une semaine au hasard puis change un plat à la fois, en gardant ce qui améliore budget, protéines et variété. */
function semaineBase(dates){const choix={};MOMENTS.forEach(m=>choix[m]=possibles(m));
  const aimes=new Set(S.profil.aimes),cuis=new Set(S.profil.cuisines),gout=r=>(aimes.has(r.nom)?4:0)+(cuis.has(r.cuisine)?1.5:0);
  const b=S.semaine.budget,au=l=>l[Math.floor(Math.random()*l.length)],noter=jours=>{
    const cout=MB.courses(portionsBase(jours)).total,vus={};let doublons=0,manque=0;
    jours.forEach(d=>{const ids=d.repas.map(r=>r.plat);ids.forEach(x=>vus[x]=(vus[x]||0)+1);doublons+=ids.length-new Set(ids).size;manque+=Math.max(0,d.P-d.repas.reduce((a,r)=>a+r.proteines,0))});
    return cout*.3+(b?Math.max(0,cout-b)*20:0)+manque*.25+doublons*40+Object.values(vus).reduce((s,n)=>s+(n-1)*(n-1)*1.5,0)-jours.reduce((s,d)=>s+d.repas.reduce((x,r)=>x+gout(r),0),0)};
  let best=null;
  for(let essai=0;essai<3;essai++){const jours=dates.map(date=>{const d={date,skip:[],repas:[]};d.repas=aCuisiner(d).filter(m=>choix[m].length).map(m=>repasBase(m,au(choix[m])));rescaleDay(d);return d});
    let note=noter(jours);
    for(let t=0;t<500;t++){const d=au(jours);if(!d.repas.length)continue;const avant=d.repas,k=Math.floor(Math.random()*avant.length),m=avant[k].moment;
      d.repas=avant.map((r,x)=>repasBase(r.moment,x===k?au(choix[m]):MB.plat(r.plat)));rescaleDay(d);
      const n=noter(jours);if(n<=note)note=n;else d.repas=avant}
    if(!best||note<best.note)best={note,jours}}
  return best.jours}
function coursesBase(){const M=S.menus,c=MB.courses(portionsBase(M.jours));
  M.courses=c.courses;M.placard=c.placard;M.total=c.total;M.personnes=S.semaine.personnes;M.budget=S.semaine.budget;M.astuce='';M.coursesStale=false}
function composeBase(){
  const manquants=MOMENTS.filter(m=>ORDER.some(d=>S.profil.repasPlan[d][m]==='cuisine')&&!possibles(m).length);
  if(!countMenu()){$('#menuErr').textContent='Aucun repas à cuisiner. Choisis-en dans Réglages.';return false}
  if(manquants.includes('Déjeuner')||manquants.includes('Dîner')){$('#menuErr').textContent="Tes aliments exclus écartent tous les plats de base. Retires-en, ou active l'IA pour des menus sur mesure.";return false}
  const debut=S.semaine.start==='lundi'?nextMonday():today();
  S.menus={debut,maj:today(),source:'base',jours:semaineBase([...Array(7)].map((_,i)=>addD(debut,i))),courses:[],coches:{}};
  coursesBase();menuDay=0;pushMenus();renderAll();showRepas('courses');
  if(manquants.length)$('#menuErr').textContent=`Aucun plat de base ne convient pour : ${manquants.join(', ').toLowerCase()}.`;
  toast('Ta semaine est prête');return true}
function remplacerBase(day,m){const old=day.repas.find(x=>x.moment===m),L=possibles(m),vus=old?[...(old.vus||[]),old.plat]:[],prevus=S.menus.jours.flatMap(d=>d.repas.map(r=>r.plat));
  const l=[L.filter(p=>!vus.includes(p.id)&&!prevus.includes(p.id)),L.filter(p=>!vus.includes(p.id)),L.filter(p=>!old||p.id!==old.plat)].find(x=>x.length);
  if(!l){$('#menuErr').textContent='Aucun autre plat de base ne convient à tes exclusions.';return}
  const p=l[Math.floor(Math.random()*l.length)],n=repasBase(m,p);n.vus=l.length>1||L.length>vus.length?vus:[];
  const avant=day.repas.slice();day.repas=day.repas.filter(x=>x!==old).concat(n);rescaleDay(day);pushMenus();renderAll();
  toast('Remplacé par : '+n.nom,()=>{day.repas=avant;rescaleDay(day);pushMenus();renderAll()})}

/* --- Rubriques de la page Courses --- */
function showRepas(t){pressSeg('#repasSeg',t);$$('[data-rt]').forEach(e=>e.classList.toggle('hide',e.dataset.rt!==t))}
$('#budgetBox').onclick=e=>{if(e.target.closest('#cRecalc'))composeBase()};
$('#repasSeg').onclick=e=>{const b=e.target.closest('button');if(b)showRepas(b.dataset.v)};
$('#bExclCourses').onclick=()=>openExcl();
$('#vBudget').onchange=e=>setW(s=>{const v=+String(e.target.value).replace(',','.');s.budget=v>0?Math.round(v*100)/100:null});
$('#vPers').onchange=e=>setW(s=>{s.personnes=clampN(int(e.target.value)||1,1,12)});
function renderMenus(){const M=S.menus,box=$('#menuBox');if(!busy)$('#bCompose').textContent=M?'Composer une nouvelle semaine':'Composer ma semaine';
  $$('[data-compose=base]').forEach(b=>b.classList.toggle('hide',!sample));
  if(!M){box.innerHTML='<p class="soft small">Compose ta semaine : 7 jours de repas à tes calories, avec la liste de courses.</p>';return}
  menuDay=clampN(menuDay,0,M.jours.length-1);const day=M.jours[menuDay],plan=S.profil.repasPlan[dow(day.date)],skip=day.skip||[];
  let h=`<div class="daychips" role="tablist">`+M.jours.map((d,i)=>`<button class="chip" role="tab" aria-pressed="${i===menuDay}" data-day="${i}"><span class="small">${pkey(d.date).toLocaleDateString('fr-FR',{weekday:'short'})}</span><b>${pkey(d.date).getDate()}</b></button>`).join('')+'</div>';
  const vis=(day.repas||[]).filter(r=>plan[r.moment]==='cuisine'&&!skip.includes(r.moment));
  const tk=vis.reduce((s,r)=>s+r.kcal,0)+(day.reserve||0),tp=vis.reduce((s,r)=>s+r.proteines,0);
  h+=`<p class="small" style="margin:10px 0 0"><b class="num" style="font-size:16px">${fmt(tk)}</b> <span class="soft">/ ${fmt(day.cible||0)} kcal · ${fmt(tp)} g de protéines${S.semaine.personnes>1?' · par personne':''}</span></p>`;
  MOMENTS.forEach(m=>{const v=plan[m];if(v==='non')return;
    if(v==='travail'){h+=`<div class="mm"><div class="top"><i style="background:${MHEX[m]}"></i>${m}<svg class="ico" style="margin-left:auto;color:var(--cyan)"><use href="#i-work"/></svg></div><p class="small" style="margin:8px 0">Menu imposé · ≈ ${fmt(RES[m]*(day.cible||0))} kcal réservées</p><button class="btn sm" data-work="${m}"><svg><use href="#i-cam"/></svg>Photo</button></div>`;return}
    if(skip.includes(m)){h+=`<div class="mm row" style="justify-content:space-between"><span class="soft small">${m} retiré</span><button class="btn sm" data-unskip="${m}">Remettre</button></div>`;return}
    const r=(day.repas||[]).find(x=>x.moment===m);
    if(!r){h+=`<div class="mm row" style="justify-content:space-between"><span class="soft small">${m} : pas encore de plat</span><button class="btn sm" data-new="${m}"><svg><use href="#i-redo"/></svg>Proposer</button></div>`;return}
    h+=`<div class="mm" data-m="${m}"><div class="top"><i style="background:${MHEX[m]}"></i>${m}<span style="margin-left:auto">${flag(r.cuisine)} ${esc(r.cuisine)}</span></div>
      <div class="nm">${esc(r.nom)}</div><div class="small soft">${fmt(r.kcal)} kcal · ${fmt(r.proteines)} g protéines${r.portion?` · portion ×${String(r.portion).replace('.',',')}`:''}${r.inspi?` · ✦ ${esc(r.inspi)}`:''}</div>
      <button class="lnk" data-recm="${m}">Recette ›</button>
      <div class="acts"><button class="ibtn" data-skip="${m}" aria-label="Je ne prends pas ce repas"><svg><use href="#i-x"/></svg></button><button class="ibtn" data-repl="${m}" aria-label="Autre plat"><svg><use href="#i-redo"/></svg></button><button class="ibtn" data-dis="${m}" aria-label="Je n'aime pas"><svg><use href="#i-down"/></svg></button><button class="ibtn" data-today="${m}" aria-label="Ajouter à aujourd'hui"><svg><use href="#i-plus"/></svg></button></div></div>`});
  h+=`<div class="row" style="margin-top:12px"><button class="btn sm" id="bRedoDay"><svg><use href="#i-redo"/></svg>Refaire ce jour</button>${estBase()?'':'<button class="btn sm" id="bRedoCourses"><svg><use href="#i-cart"/></svg>Refaire la liste</button>'}</div>`;
  box.innerHTML=h}
$('#menuBox').addEventListener('click',async e=>{const M=S.menus;if(!M)return;const day=M.jours[menuDay];let b;
  if(b=e.target.closest('[data-day]')){menuDay=+b.dataset.day;renderMenus();return}
  if(b=e.target.closest('[data-skip]')){const m=b.dataset.skip;day.skip=day.skip||[];day.skip.push(m);rescaleDay(day);pushMenus();renderAll();
    toast(`« ${m} » retiré, calories réparties sur tes autres repas`,()=>{day.skip=day.skip.filter(x=>x!==m);rescaleDay(day);pushMenus();renderAll()});return}
  if(b=e.target.closest('[data-unskip]')){const m=b.dataset.unskip;day.skip=(day.skip||[]).filter(x=>x!==m);rescaleDay(day);pushMenus();renderAll();return}
  if(b=e.target.closest('[data-repl]')){replaceMeal(day,b.dataset.repl,b);return}
  if(b=e.target.closest('[data-new]')){replaceMeal(day,b.dataset.new,b);return}
  if(b=e.target.closest('[data-dis]')){const r=day.repas.find(x=>x.moment===b.dataset.dis);if(r){refuse(r.nom);replaceMeal(day,r.moment,b)}return}
  if(b=e.target.closest('[data-today]')){const r=day.repas.find(x=>x.moment===b.dataset.today);if(r)addMeal(today(),{desc:r.nom,kcal:r.kcal,moment:r.moment,proteines:r.proteines,glucides:r.glucides,lipides:r.lipides,aliments:[]},'Ajouté à aujourd\'hui');return}
  if(b=e.target.closest('[data-recm]')){const r=day.repas.find(x=>x.moment===b.dataset.recm);if(r)openRecette(r,{src:'menu',day,pers:S.semaine.personnes});return}
  if(b=e.target.closest('[data-work]')){workMoment=b.dataset.work;$('#fWork').click();return}
  if(e.target.closest('#bRedoDay')&&estBase()){const avant=copyJ(day.repas);const n=semaineBase([day.date])[0];day.repas=n.repas;rescaleDay(day);pushMenus();renderAll();toast('Menu du jour mis à jour',()=>{day.repas=avant;pushMenus();renderAll()});return}
  if(e.target.closest('#bRedoDay')){const bt=e.target.closest('#bRedoDay');bt.disabled=true;bt.innerHTML='<span class="spin"></span> Je cuisine…';$('#menuErr').textContent='';
    try{const prev=copyJ(day.repas);try{await genDay(day,true)}catch(er){await genDay(day,true)}M.maj=today();pushMenus();toast('Menu du jour mis à jour')}catch(er){$('#menuErr').textContent=aiMsg(er)}renderAll();return}
  if(e.target.closest('#bRedoCourses')){const bt=e.target.closest('#bRedoCourses');bt.disabled=true;bt.innerHTML='<span class="spin"></span> Je fais la liste…';$('#menuErr').textContent='';
    try{await genCourses();toast('Liste de courses mise à jour')}catch(er){$('#menuErr').textContent=aiMsg(er)}renderAll()}});
async function replaceMeal(day,m,btn){if(estBase()){$('#menuErr').textContent='';return remplacerBase(day,m)}
  const old=day.repas.find(x=>x.moment===m),c=cibleMenu(day.date);$('#menuErr').textContent='';
  if(btn){btn.disabled=true}
  const vus=old?(old.vus||[old.nom]):[],cv=old?(old.cuisinesVues||[old.cuisine]):[];
  const share=old&&old.base?old.base:{kcal:Math.round(c.kcal*(RES[m]||.3)),proteines:Math.round(c.P*(RES[m]||.3))};
  const forbid=[...new Set([...weekNames(),...vus])];let prevDup=false,res=null;
  try{for(let t=0;t<3&&!res;t++){
    const r=await ask(`Tu es chef·fe et diététicien·ne. Propose UN NOUVEAU plat pour remplacer ce ${m.toLowerCase()} : « ${old?old.nom:'aucun'} »${old?` (${old.cuisine})`:''}. Le nouveau plat doit être complètement différent, d'une autre cuisine du monde que ${cv.filter(Boolean).join(', ')||'celles déjà prévues'}, avec environ ${share.kcal} kcal et ${share.proteines} g de protéines.
${budgetLine()}
${CONTRAINTES()}
INTERDIT de proposer l'un de ces plats (ni une variante proche) : ${forbid.join(' ; ')||'aucun'}.${prevDup?' Ta réponse précédente était un plat déjà proposé : choisis autre chose.':''}
${INSPI_TXT}
Réponds UNIQUEMENT par un objet JSON : {"nom":"","cuisine":"","inspi":"","kcal":0,"proteines":0,"glucides":0,"lipides":0}`);
    const nom=str(r.nom,80);if(nom&&!forbid.some(f=>norm(f)===norm(nom)))res=r;else prevDup=true}
    if(!res){$('#menuErr').textContent="Je n'ai pas trouvé de nouveau plat, réessaie.";return}
    const n={moment:m,nom:str(res.nom,80),cuisine:str(res.cuisine,40),inspi:inspiOK(res.inspi),kcal:int(res.kcal),proteines:int(res.proteines),glucides:int(res.glucides),lipides:int(res.lipides)};
    n.base={kcal:n.kcal,proteines:n.proteines,glucides:n.glucides,lipides:n.lipides};n.vus=[...vus,n.nom].slice(-20);n.cuisinesVues=[...cv,n.cuisine].slice(-8);
    const i=day.repas.indexOf(old);if(i>=0)day.repas[i]=n;else day.repas.push(n);rescaleDay(day);S.menus.coursesStale=true;pushMenus();renderAll();
    toast('Remplacé par : '+n.nom,old?()=>{const j=day.repas.indexOf(n);if(j>=0)day.repas[j]=old;rescaleDay(day);pushMenus();renderAll()}:null)}
  catch(e){$('#menuErr').textContent=aiMsg(e)}finally{if(btn)btn.disabled=false}}
let workMoment='Déjeuner';
$('#fWork').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;$('#menuErr').textContent='';toast('J\'estime ton plateau…');
  try{const blob=await resizeImg(f,1024,.82),r=await estimer('',blob);addMeal(today(),{desc:r.titre,kcal:r.kcal,moment:workMoment,proteines:r.proteines,glucides:r.glucides,lipides:r.lipides,aliments:r.aliments},'Ajouté : '+fmt(r.kcal)+' kcal')}
  catch(er){$('#menuErr').textContent=er.code==='img'?'Impossible de lire cette photo. Essaie une autre image.':aiMsg(er,'estim')}};

/* --- Liste de courses --- */
async function genCourses(){const M=S.menus;if(!M)return;const s=S.semaine;
  const plats=[];M.jours.forEach(d=>{const plan=S.profil.repasPlan[dow(d.date)],skip=d.skip||[];(d.repas||[]).forEach(r=>{if(plan[r.moment]==='cuisine'&&!skip.includes(r.moment))plats.push(`${r.nom}${r.cuisine?` (${r.cuisine})`:''}, ≈ ${r.kcal} kcal par personne`)})});
  if(!plats.length)throw AErr('bad_json');
  const r=await ask(`Fais la liste de courses pour ${s.personnes} personne${s.personnes>1?'s':''} qui ${s.personnes>1?'vont':'va'} cuisiner ces plats cette semaine : ${plats.join(' ; ')}.
Les quantités doivent nourrir ${s.personnes} personne${s.personnes>1?'s':''} pour chaque plat (portions adaptées aux calories indiquées).
${CONTRAINTES()}
${s.budget?`Budget visé : ${fmt(s.budget)} € pour toute la liste. Estime le prix de chaque article en euros (prix moyens d'un supermarché en France). Si le total dépasse le budget, remplace directement certains articles par des alternatives moins chères (marque distributeur, surgelés, légumineuses, morceaux moins nobles) et explique en une phrase dans "astuce".`:`Estime le prix de chaque article en euros (prix moyens d'un supermarché en France) et donne une astuce pour économiser dans "astuce".`}
Regroupe par rayon, additionne les quantités d'un même ingrédient, quantités approximatives. Pas de sel, poivre ni huile de base.
Réponds UNIQUEMENT par un objet JSON : {"courses":[{"rayon":"Fruits et légumes","articles":[{"nom":"3 bananes","prix":1.2}]}],"astuce":"une phrase"}`,{timeout:90000});
  const C=(Array.isArray(r.courses)?r.courses:[]).slice(0,12).map(x=>{const a=(Array.isArray(x.articles)?x.articles:[]).slice(0,40).map(y=>typeof y==='string'?{nom:str(y,80),prix:0}:{nom:str(y&&y.nom,80),prix:Math.max(0,Math.round((+(y&&y.prix)||0)*100)/100)}).filter(y=>y.nom);
    return{rayon:str(x.rayon,40)||'Divers',articles:a.map(y=>y.nom),prix:a.map(y=>y.prix)}}).filter(x=>x.articles.length);
  if(!C.length)throw AErr('bad_json');
  M.courses=C;M.coches={};M.astuce=str(r.astuce,240);M.total=Math.round(C.reduce((s,x)=>s+x.prix.reduce((a,b)=>a+b,0),0)*100)/100;M.personnes=s.personnes;M.budget=s.budget;M.coursesStale=false;M.maj=today();pushMenus()}
function renderCourses(){if(estBase())coursesBase();
  const M=S.menus,C=M&&M.courses||[];$('#cardCourses').classList.toggle('hide',!C.length);$('#coursesVide').classList.toggle('hide',!!C.length);
  setVal($('#vBudget'),S.semaine.budget??'');setVal($('#vPers'),S.semaine.personnes);if(!C.length)return;
  let tot=0,done=0,paye=0;C.forEach(x=>x.articles.forEach((a,i)=>{tot++;if(M.coches[x.rayon+'|'+a]){done++;paye+=x.prix&&x.prix[i]||0}}));
  const b=M.budget,t=M.total||0,reste=tot-done;
  $('#cReste').textContent=reste;$('#cResteLbl').textContent=reste?`article${reste>1?'s':''} à acheter`:'Tout est acheté';$('#cPrix').textContent=t?fmtE(Math.max(0,t-paye)):'–';
  $('#cProg').style.width=(tot?done/tot*100:0)+'%';
  $('#budgetBox').innerHTML=(b&&t?`<p style="margin:0;color:${t<=b?'var(--pist)':'var(--tom)'}">${t<=b?`Total ${fmtE(t)}, dans ton budget de ${fmtE(b)}.`:`Total ${fmtE(t)}, soit ${fmtE(t-b)} de plus que ton budget de ${fmtE(b)}.`}</p>`+(t>b&&estBase()?'<button class="btn sm" id="cRecalc" style="margin:10px 0 4px">Chercher des menus moins chers</button>':''):'')+
    `<p class="soft small" style="margin:6px 0 0">Du ${esc(shortDate(M.debut))} au ${esc(shortDate(addD(M.debut,6)))}, pour ${M.personnes||1} personne${(M.personnes||1)>1?'s':''}. Prix indicatifs${estBase()?', par paquet entier':''}.${M.coursesStale?' <span style="color:var(--apri)">Des plats ont changé : touche « Refaire la liste » dans Menus.</span>':''}</p>`+(M.astuce?`<div class="astuce small">💡 ${esc(M.astuce)}</div>`:'');
  $('#coursesBox').innerHTML=C.map((x,ri)=>{const l=x.articles.map((a,ai)=>({a,ai,on:!!M.coches[x.rayon+'|'+a]})),n=l.filter(y=>!y.on).length;
    return`<div class="rayon"><h3>${esc(x.rayon)}<span>${n||'✓'}</span></h3>`+l.map(({a,ai,on})=>{const [nom,q]=a.split(' : '),pr=x.pour&&x.pour[ai];return`<label class="ck${on?' done':''}"><input type="checkbox" data-r="${ri}" data-a="${ai}"${on?' checked':''}><span>${q?`<b>${esc(nom)}</b> ${esc(q).replace(/(\d) (?=(k?g|m?L|ml)\b)/g,'$1\u00a0')}`:esc(a)}${pr?`<small>Pour : ${esc(pr.slice(0,3).join(', '))}${pr.length>3?` et ${pr.length-3} autre${pr.length>4?'s':''}`:''}</small>`:''}</span>${x.prix&&x.prix[ai]?`<em>${fmtE(x.prix[ai])}</em>`:''}</label>`}).join('')+'</div>'}).join('');
  $('#cPlacard').textContent=estBase()?`À avoir dans le placard : sel, poivre, épices (curry, cumin, paprika, curcuma)${M.placard&&M.placard.length?', '+M.placard.join(', '):''}.`:''}
$('#coursesBox').addEventListener('change',e=>{const i=e.target;if(!i.dataset.r)return;const x=S.menus.courses[+i.dataset.r],key=x.rayon+'|'+x.articles[+i.dataset.a];if(i.checked)S.menus.coches[key]=true;else delete S.menus.coches[key];pushMenus();renderCourses()});
async function copyText(t,msg){try{await navigator.clipboard.writeText(t);toast(msg||'Liste copiée')}catch(e){toast('Copie impossible ici')}}
$('#cCopy').onclick=()=>{const M=S.menus;const t=M.courses.map(x=>{const l=x.articles.filter(a=>!M.coches[x.rayon+'|'+a]);return l.length?`${x.rayon}\n${l.map(a=>'- '+a).join('\n')}`:''}).filter(Boolean).join('\n\n');copyText(t||'Tout est acheté !')};
$('#cUncheck').onclick=()=>{S.menus.coches={};pushMenus();renderCourses()};

/* --- Envoi par mail --- */
function mailParts(){const M=S.menus,s=S.semaine,per=`${shortDate(M.debut)} au ${shortDate(addD(M.debut,6))}`;
  const subj=`FitTracker · Tes courses de la semaine du ${per}`;
  const days=M.jours.map(d=>{const plan=S.profil.repasPlan[dow(d.date)],skip=d.skip||[];const l=MOMENTS.map(m=>{if(plan[m]==='travail')return[m,'Menu imposé au travail'];if(plan[m]!=='cuisine'||skip.includes(m))return null;const r=(d.repas||[]).find(x=>x.moment===m);return r?[m,`${r.nom} (${r.cuisine}) · ${fmt(r.kcal)} kcal`]:null}).filter(Boolean);return{d,l}});
  const head=`${s.personnes} personne${s.personnes>1?'s':''} · ${countMenu()} repas cuisinés`+(M.total?` · estimation ${fmtE(M.total)}`:'')+(M.budget?` pour un budget de ${fmtE(M.budget)}`:'');
  let html=`<div style="font-family:Arial,sans-serif;color:#2a1a1c;max-width:600px"><h1 style="font-size:20px;color:#b81f2e;margin:0 0 4px">FitTracker · Le tour du monde dans ton assiette</h1><p style="margin:0 0 16px;color:#555">${esc(head)}</p>`;
  html+=`<h2 style="font-size:16px;border-bottom:2px solid #d93240;padding-bottom:4px">🛒 Liste de courses</h2>`+M.courses.map(x=>`<h3 style="font-size:13px;text-transform:uppercase;color:#777;margin:14px 0 4px">${esc(x.rayon)}</h3><ul style="margin:0;padding-left:18px">${x.articles.map((a,i)=>`<li style="margin:3px 0">${esc(a)}${x.prix&&x.prix[i]?` <span style="color:#888">· ${esc(fmtE(x.prix[i]))}</span>`:''}</li>`).join('')}</ul>`).join('');
  if(M.astuce)html+=`<p style="background:#fdeeee;border-radius:10px;padding:10px;margin-top:14px">💡 ${esc(M.astuce)}</p>`;
  html+=`<h2 style="font-size:16px;border-bottom:2px solid #d93240;padding-bottom:4px;margin-top:22px">🍽️ Menus de la semaine</h2>`+days.map(({d,l})=>`<p style="margin:10px 0 2px;font-weight:bold">${esc(cap(pkey(d.date).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'})))}</p><ul style="margin:0;padding-left:18px">${l.map(([m,t])=>`<li><b>${esc(m)}</b> : ${esc(t)}</li>`).join('')||'<li>—</li>'}</ul>`).join('')+'<p style="color:#999;font-size:12px;margin-top:20px">Envoyé par FitTracker. Calories par personne, estimées ; prix indicatifs.</p></div>';
  let txt=`FitTracker · Courses de la semaine du ${per}\n${head}\n\nLISTE DE COURSES\n`+M.courses.map(x=>`\n${x.rayon.toUpperCase()}\n`+x.articles.map((a,i)=>`- ${a}${x.prix&&x.prix[i]?' · '+fmtE(x.prix[i]):''}`).join('\n')).join('\n')+(M.astuce?`\n\nAstuce : ${M.astuce}`:'')+'\n\nMENUS\n'+days.map(({d,l})=>`\n${cap(pkey(d.date).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric'}))}\n`+l.map(([m,t])=>`- ${m} : ${t}`).join('\n')).join('\n');
  return{subj,html,txt}}
let mailBusy=false;
async function sendMail(auto){const s=S.semaine,err=$('#mailErr');err.textContent='';
  if(!validMail(s.email)){err.textContent='Ajoute ton adresse e-mail dans « Recevoir la liste par mail ».';$('#mailDet').open=true;showTab('repas');showRepas('reglages');$('#wEmail').focus();return false}
  if(!S.menus||!S.menus.courses||!S.menus.courses.length){err.textContent="Compose d'abord ta semaine pour avoir une liste.";return false}
  if(!mcp){err.textContent="L'envoi par mail n'est pas configuré : renseigne SMTP_HOST, SMTP_USER et SMTP_PASSWORD dans le fichier .env du serveur.";return false}
  if(mailBusy)return false;mailBusy=true;const b=$('#cMail');b.disabled=true;b.innerHTML='<span class="spin"></span> Envoi…';
  try{const p=mailParts();await flush();const r=await fetch('/api/nutrition/mail',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subject:p.subj,html:p.html,text:p.txt})});
    if(!r.ok)throw AErr((await r.json().catch(()=>({}))).error);
    s.dernierEnvoi=periodStart();s.dernierEnvoiLe=new Date().toISOString();pushSemaine();$('#weekBanner').classList.add('hide');renderWeekSet();toast((auto?'Liste de la semaine envoyée à ':'Liste envoyée à ')+s.email);return true}
  catch(e){const c=e&&e.code;
    err.textContent=c==='mail_auth'?'Identifiants e-mail refusés. Vérifie SMTP_USER et SMTP_PASSWORD (avec Gmail, il faut un mot de passe d\'application).':
      c==='bad_address'?'Vérifie ton adresse e-mail.':
      "Le serveur d'e-mail n'a pas répondu. Vérifie ta boîte avant de réessayer : le message est peut-être parti.";
    if(auto)showBanner('L\'envoi automatique n\'a pas marché : '+err.textContent);return false}
  finally{mailBusy=false;b.disabled=false;b.innerHTML='<svg><use href="#i-mail"/></svg>Envoyer par mail'}}
$('#cMail').onclick=()=>sendMail(false);
let autoTried=false,bannerLater=false;
function showBanner(t){$('#weekBannerTxt').textContent=t;$('#weekBanner').classList.remove('hide')}
function weeklyCheck(){const s=S.semaine;if(!(s.auto&&validMail(s.email))||bannerLater||(s.dernierEnvoi||'')>=periodStart()){$('#weekBanner').classList.add('hide');return}
  const M=S.menus;if(M&&M.courses&&M.courses.length&&(M.maj||'')>=periodStart()&&!M.coursesStale){if(!autoTried){autoTried=true;sendMail(true)}return}
  showBanner(`Compose ta semaine (${s.personnes} pers.${s.budget?', '+fmtE(s.budget):''}) et reçois la liste de courses à ${s.email}.`)}
$('#weekBannerGo').onclick=async()=>{$('#weekBanner').classList.add('hide');showTab('repas');const ok=await composeWeek();if(ok)await sendMail(true);else weeklyCheck()};
$('#weekBannerLater').onclick=()=>{bannerLater=true;$('#weekBanner').classList.add('hide')};

/* --- Fiche recette --- */
let recCtx=null;
async function openRecette(x,ctx){recCtx={x,ctx};const pers=ctx.pers||1;
  $('#recT').textContent=x.nom;$('#recLink').innerHTML=inspiLink(x.inspi);$('#recMeta').textContent=`${x.cuisine||'Cuisine du monde'} · ${fmt(x.kcal)} kcal · ${fmt(x.proteines)} g P`+(pers>1?` · par personne, recette pour ${pers}`:'');
  $('#recErr').textContent='';$('#recBody').innerHTML='<p class="soft"><span class="spin"></span> Je prépare la recette…</p>';openSheet('sh-recette');
  const key=[norm(x.nom),norm(x.cuisine),Math.round((x.kcal||0)/25)*25,pers].join('|');
  let R=RECETTES[key]&&RECETTES[key].r;
  const pb=x.plat&&MB.plat(x.plat);if(pb){const f=pers*x.kcal/((x.base&&x.base.kcal)||x.kcal);R={temps:pb.temps,ingredients:Object.keys(pb.ing).map(k=>({nom:MB.ING[k].nom,quantite:MB.quantite(k,pb.ing[k]*f)})),etapes:pb.etapes,astuce:''}}
  if(!R){try{const r=await ask(`Tu es chef·fe. Donne la recette de « ${x.nom} »${x.cuisine?` (cuisine ${x.cuisine})`:''}${x.inspi&&x.inspi!=='Tendance TikTok'?`, dans l'esprit de la version populaire de ${x.inspi}`:''} pour ${pers} personne${pers>1?'s':''}, autour de ${x.kcal||500} kcal et ${x.proteines||30} g de protéines par personne, réalisable à la maison.
${CONTRAINTES()}
Si un ingrédient classique de ce plat est interdit, remplace-le par une alternative et signale-le dans "astuce".
Réponds UNIQUEMENT par un objet JSON : {"temps":"25 min","ingredients":[{"nom":"blanc de poulet","quantite":"150 g","rayon":"Boucherie"}],"etapes":["étape courte et claire"],"astuce":"un conseil de chef"}`);
      R={temps:str(r.temps,20),ingredients:(Array.isArray(r.ingredients)?r.ingredients:[]).slice(0,25).map(i=>({nom:str(i&&i.nom,60),quantite:str(i&&i.quantite,30),rayon:str(i&&i.rayon,30)})).filter(i=>i.nom),etapes:arr(r.etapes,15,300),astuce:str(r.astuce,300)};
      RECETTES[key]={r:R,t:Date.now()};saveRecettes()}catch(e){if(recCtx&&recCtx.x===x){$('#recBody').innerHTML='';$('#recErr').textContent=aiMsg(e)}return}}
  if(!recCtx||recCtx.x!==x)return;recCtx.R=R;
  $('#recBody').innerHTML=(R.temps?`<p class="small">⏱ ${esc(R.temps)}</p>`:'')+`<h3 style="font-size:15px;margin:14px 0 4px">Ingrédients</h3>`+R.ingredients.map(i=>`<label class="ck"><input type="checkbox"><span>${esc(i.nom)}</span><em>${esc(i.quantite)}</em></label>`).join('')+
    `<h3 style="font-size:15px;margin:16px 0 4px">Préparation</h3><ol class="steps">${R.etapes.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`+(R.astuce?`<div class="astuce"><b style="color:var(--cyan)">Astuce</b><br>${esc(R.astuce)}</div>`:'')}
$('#recBody').addEventListener('change',e=>{const l=e.target.closest('.ck');if(l)l.classList.toggle('done',e.target.checked)});
$('#recAte').onclick=()=>{if(!recCtx)return;const x=recCtx.x;closeSheet(true);addMeal(cur,{desc:x.nom,kcal:x.kcal,moment:x.moment||defMoment(),proteines:x.proteines,glucides:x.glucides,lipides:x.lipides,aliments:[]},'Ajouté : '+fmt(x.kcal)+' kcal')};
$('#recCopy').onclick=()=>{const R=recCtx&&recCtx.R;if(!R)return;copyText(`${recCtx.x.nom}\n`+R.ingredients.map(i=>`- ${i.nom} : ${i.quantite}`).join('\n'))};
$('#recNo').onclick=()=>{if(!recCtx)return;const {x,ctx}=recCtx;closeSheet(true);
  if(ctx.src==='menu'&&ctx.day){refuse(x.nom);replaceMeal(ctx.day,x.moment,null)}
  else{const i=ideas.indexOf(x);if(i>=0){ideas.splice(i,1);renderIdeas()}refuse(x.nom,()=>{if(i>=0){ideas.splice(i,0,x);renderIdeas()}})}};
$('#recClose').onclick=()=>closeSheet();

/* --- Ce que je ne mange pas --- */
function openExcl(){renderExcl();openSheet('sh-excl')}
function renderExcl(){const p=S.profil;
  $('#exTags').innerHTML=p.exclus.map((a,i)=>`<span class="tag">${esc(a)}<button data-ex="${i}" aria-label="Retirer ${esc(a)}"><svg><use href="#i-x"/></svg></button></span>`).join('')||'<span class="soft small">Aucun aliment exclu.</span>';
  $('#exRef').innerHTML=p.refuses.map((a,i)=>`<span class="tag">${esc(a)}<button data-rf="${i}" aria-label="Retirer ${esc(a)}"><svg><use href="#i-x"/></svg></button></span>`).join('')||'<span class="soft small">Touche « Pas pour moi » sur un plat pour ne plus le voir.</span>'}
$('#exAdd').onclick=()=>{const p=S.profil;const items=$('#exIn').value.split(/[,;\n]/).map(x=>str(x,40)).filter(Boolean);
  items.forEach(a=>{if(!p.exclus.some(e=>norm(e)===norm(a))&&p.exclus.length<80)p.exclus.push(a)});$('#exIn').value='';pushProfil();renderExcl();renderAll()};
$('#exIn').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#exAdd').click()}};
$('#exTags').onclick=e=>{const b=e.target.closest('[data-ex]');if(!b)return;S.profil.exclus.splice(+b.dataset.ex,1);pushProfil();renderExcl();renderAll()};
$('#exRef').onclick=e=>{const b=e.target.closest('[data-rf]');if(!b)return;S.profil.refuses.splice(+b.dataset.rf,1);pushProfil();renderExcl();renderAll()};
$('#exClose').onclick=()=>closeSheet();

/* ========== Onglet Suivi ========== */
let per=7,curTab='jour';
const svgW=el=>Math.max(260,Math.round(el.clientWidth||300));
function periodKeys(){const t=today(),o=[];for(let i=per-1;i>=0;i--)o.push(addD(t,-i));return o}
function dayLabels(keys,W){const step=Math.ceil(keys.length/7),wide=W>480;return keys.map((k,i)=>i%step===0?(cap(pkey(k).toLocaleDateString('fr-FR',{weekday:'short'}).charAt(0))+(wide||per===30?' '+pkey(k).getDate():'')):'')}
function renderSuivi(){const keys=periodKeys();
  const withM=keys.filter(k=>S.jours[k]&&S.jours[k].repas&&S.jours[k].repas.length);
  const eat=withM.map(k=>totals(k));
  $('#kAvg').textContent=withM.length?fmt(eat.reduce((a,t)=>a+t.kcal,0)/withM.length):'–';
  const inObj=withM.filter(k=>{const c=calc(k);return c&&totals(k).kcal<=c.obj}).length;
  $('#kIn').textContent=withM.length?`${inObj} / ${withM.length}`:'–';
  $('#kProt').textContent=withM.length?fmt(eat.reduce((a,t)=>a+t.P,0)/withM.length)+' g':'–';
  // Calories
  const el=$('#chKcal'),W=svgW(el),H=180,pl=6,pb=22,pt=10,n=keys.length,bw=(W-pl*2)/n;
  const data=keys.map(k=>({k,e:totals(k).kcal,o:(calc(k)||{}).obj||0}));const mx=Math.max(1000,...data.map(d=>Math.max(d.e,d.o)))*1.1;
  const y=v=>pt+(H-pt-pb)*(1-v/mx),labs=dayLabels(keys,W);
  let s=`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Calories mangées et objectif sur ${per} jours">`;
  data.forEach((d,i)=>{const x=pl+i*bw,w=Math.max(2,bw*.62),cx=x+(bw-w)/2;
    if(d.e)s+=`<rect x="${cx.toFixed(1)}" y="${y(d.e).toFixed(1)}" width="${w.toFixed(1)}" height="${(H-pb-y(d.e)).toFixed(1)}" rx="${Math.min(6,w/2).toFixed(1)}" fill="${d.o&&d.e>d.o?'#f0404a':'#86c79a'}" opacity=".9"/>`;
    if(d.o)s+=`<line x1="${(x+2).toFixed(1)}" x2="${(x+bw-2).toFixed(1)}" y1="${y(d.o).toFixed(1)}" y2="${y(d.o).toFixed(1)}" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`;
    if(labs[i])s+=`<text x="${(x+bw/2).toFixed(1)}" y="${H-6}" fill="#b9a5a7" font-size="11" text-anchor="middle" font-family="Manrope">${esc(labs[i])}</text>`});
  el.innerHTML=s+'</svg>';
  // Pas
  const pas=keys.map(pasDe),nz=pas.filter(p=>p>0);
  $('#pAvg').textContent=nz.length?fmt(nz.reduce((a,b)=>a+b,0)/nz.length):'–';
  const ri=pas.indexOf(Math.max(...pas));$('#pRec').textContent=nz.length?fmt(pas[ri]):'–';$('#pRecDay').textContent=nz.length?'record · '+shortDate(keys[ri]):'record';
  $('#pSes').textContent=keys.filter(k=>seanceEff(k).sport!=='aucun').length;
  const e2=$('#chPas'),W2=svgW(e2),mx2=Math.max(12000,...pas)*1.08,y2=v=>pt+(H-pt-pb)*(1-v/mx2),bw2=(W2-pl*2)/n;
  let s2=`<svg class="chart" viewBox="0 0 ${W2} ${H}" role="img" aria-label="Pas par jour sur ${per} jours">`;
  pas.forEach((p,i)=>{const x=pl+i*bw2,w=Math.max(2,bw2*.62);if(p)s2+=`<rect x="${(x+(bw2-w)/2).toFixed(1)}" y="${y2(p).toFixed(1)}" width="${w.toFixed(1)}" height="${(H-pb-y2(p)).toFixed(1)}" rx="${Math.min(6,w/2).toFixed(1)}" fill="#ff9a8f" opacity="${p>=10000?1:.5}"/>`;
    const lb=dayLabels(keys,W2)[i];if(lb)s2+=`<text x="${(x+bw2/2).toFixed(1)}" y="${H-6}" fill="#b9a5a7" font-size="11" text-anchor="middle" font-family="Manrope">${esc(lb)}</text>`});
  s2+=`<line x1="0" x2="${W2}" y1="${y2(10000).toFixed(1)}" y2="${y2(10000).toFixed(1)}" stroke="#ff9a8f" stroke-dasharray="4 5" opacity=".7"/><text x="${W2-4}" y="${(y2(10000)-5).toFixed(1)}" fill="#ff9a8f" font-size="11" text-anchor="end" font-family="Manrope">10 000 pas</text>`;
  e2.innerHTML=s2+'</svg>';
  $('#pasDetail').innerHTML=keys.slice().reverse().map(k=>{const c=calc(k),se=seanceEff(k);return`<div class="food"><span>${cap(pkey(k).toLocaleDateString('fr-FR',{weekday:'short',day:'numeric',month:'short'}))}</span><span>${fmt(pasDe(k))} pas · ${se.sport!=='aucun'?SPORTN[se.sport]+' '+se.duree+' min':'repos'}${c?' · '+fmt(c.D)+' kcal':''}</span></div>`}).join('');
  // Santé
  const sa=keys.map(k=>S.sante[k]||{}),moy=f=>{const v=sa.map(x=>x[f]).filter(Boolean);return v.length?v.reduce((a,b)=>a+b,0)/v.length:0},fc=moy('fc_repos'),som=moy('sommeil_h'),ac=moy('kcal_actives');
  $('#cardSante').classList.toggle('hide',!(fc||som||ac));$('#hFc').textContent=fc?fmt(fc):'–';$('#hSom').textContent=som?`${Math.floor(som)} h ${pad(Math.floor(som%1*60))}`:'–';$('#hAct').textContent=ac?fmt(ac):'–';
  // Poids
  const pk=Object.keys(S.poids).sort().slice(-60),e3=$('#chPoids');
  if(pk.length>=2){const W3=svgW(e3),H3=170,v=pk.map(k=>+S.poids[k].kg),mn=Math.min(...v)-1,mx3=Math.max(...v)+1,x3=i=>14+(W3-28)*i/(pk.length-1),y3=val=>12+(H3-40)*(1-(val-mn)/(mx3-mn));
    const pts=v.map((val,i)=>`${x3(i).toFixed(1)},${y3(val).toFixed(1)}`).join(' ');
    e3.innerHTML=`<svg class="chart" viewBox="0 0 ${W3} ${H3}" role="img" aria-label="Courbe de poids"><defs><linearGradient id="pg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9a8f" stop-opacity=".35"/><stop offset="1" stop-color="#ff9a8f" stop-opacity="0"/></linearGradient><filter id="pgl"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <polygon points="${x3(0).toFixed(1)},${H3-28} ${pts} ${x3(pk.length-1).toFixed(1)},${H3-28}" fill="url(#pg)"/><polyline points="${pts}" fill="none" stroke="#ff9a8f" stroke-width="2.5" filter="url(#pgl)" stroke-linejoin="round"/>
      ${v.map((val,i)=>`<circle cx="${x3(i).toFixed(1)}" cy="${y3(val).toFixed(1)}" r="3.5" fill="#f0404a"/>`).join('')}
      <text x="${x3(pk.length-1).toFixed(1)}" y="${(y3(v[v.length-1])-10).toFixed(1)}" fill="#f5eaea" font-size="13" font-weight="700" text-anchor="end" font-family="Unbounded">${esc(v[v.length-1].toLocaleString('fr-FR'))} kg</text>
      <text x="14" y="${H3-8}" fill="#b9a5a7" font-size="11" font-family="Manrope">${esc(shortDate(pk[0]))}</text><text x="${W3-14}" y="${H3-8}" fill="#b9a5a7" font-size="11" text-anchor="end" font-family="Manrope">${esc(shortDate(pk[pk.length-1]))}</text></svg>`;
    const d=v[v.length-1]-v[0];$('#poidsNote').textContent=`${d>=0?'+':'−'}${Math.abs(d).toLocaleString('fr-FR',{minimumFractionDigits:1,maximumFractionDigits:1})} kg depuis le ${longDate(pk[0]).replace(/^\w+ /,'')}.`}
  else{e3.innerHTML='';$('#poidsNote').textContent='Pèse-toi le matin à jeun, une à deux fois par semaine, pour suivre ta tendance.'}
  setVal($('#poidsIn'),S.poids[today()]?S.poids[today()].kg:'');
  // Bilan hebdo
  const H5=S.hebdo;$('#hebdoBox').innerHTML=H5?`<p class="soft small" style="margin:12px 0 4px">${esc(H5.periode)}</p><p style="margin:0">${esc(H5.resume)}</p>`+(H5.forces&&H5.forces.length?`<h3 style="color:var(--pist)">Tes points forts</h3><ul>${H5.forces.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'')+(H5.ajuster&&H5.ajuster.length?`<h3 style="color:var(--apri)">À travailler</h3><ul>${H5.ajuster.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'')+(H5.objectif?`<div class="demain"><b style="color:var(--cyan)">Ta mission de la semaine :</b> ${esc(H5.objectif)}</div>`:''):'';}
$('#perSeg').onclick=e=>{const b=e.target.closest('button');if(!b)return;per=+b.dataset.v;pressSeg('#perSeg',per);renderSuivi()};
$('#bPoids').onclick=()=>{const v=+String($('#poidsIn').value).replace(',','.');$('#poidsErr').textContent='';if(!(v>=30&&v<=250)){$('#poidsErr').textContent='Entre un poids entre 30 et 250 kg.';return}
  const k=today(),kg=Math.round(v*10)/10;S.poids[k]={date:k,kg};S.profil.poids=kg;pushPoids(k);pushProfil();renderAll();toast('Pesée enregistrée')};
$('#bHebdo').onclick=async()=>{$('#hebdoErr').textContent='';const t=today(),keys=[];for(let i=6;i>=0;i--)keys.push(addD(t,-i));
  const ks=keys.filter(k=>S.jours[k]&&S.jours[k].repas&&S.jours[k].repas.length);if(ks.length<2){$('#hebdoErr').textContent='Il me faut au moins 2 jours avec des repas notés.';return}
  const days=ks.map(k=>{const c=calc(k),tt=totals(k),se=seanceEff(k);return{date:k,objectif:c?c.obj:null,mange:tt.kcal,proteines:tt.P,glucides:tt.G,lipides:tt.L,pas:pasDe(k),sport:se.sport!=='aucun'?`${SPORTN[se.sport]} ${se.duree} min`:'repos'}});
  const pw=keys.filter(k=>S.poids[k]).map(k=>`${k} ${S.poids[k].kg} kg`);
  const b=$('#bHebdo');b.disabled=true;b.innerHTML='<span class="spin"></span> Je fais le point…';
  try{const r=await ask(`Tu es une coach nutrition et sport bienveillante. Fais le bilan de la semaine, en français, en tutoyant, concret et motivant, sans culpabiliser.
Objectif : ${hasProfil()?OBJN[String(S.profil.obj)]:'non renseigné'}. Sports pratiqués : musculation, pilates reformer, cardio.
Jours (${ks.length} jours renseignés) : ${JSON.stringify(days)}
Pesées de la semaine : ${pw.length?pw.join(', '):'aucune'}.
Réponds UNIQUEMENT par un objet JSON : {"resume":"2 phrases de synthèse avec 1 ou 2 chiffres clés","forces":["2 à 3 points"],"ajuster":["1 à 2 points"],"objectif":"une mission simple et mesurable pour la semaine qui vient"}`);
    S.hebdo={semaine:addD(t,-((dow(t)+6)%7)),periode:`Du ${shortDate(keys[0])} au ${shortDate(t)}`,resume:str(r.resume,400),forces:arr(r.forces,3),ajuster:arr(r.ajuster,2),objectif:str(r.objectif,240)};pushHebdo();renderSuivi()}
  catch(e){$('#hebdoErr').textContent=aiMsg(e)}finally{b.disabled=false;b.textContent='Faire le bilan de la semaine'}};

/* ========== Profil ========== */
function renderProfil(){const p=S.profil;pressSeg('#sexSeg',p.sexe);setVal($('#pAge'),p.age);setVal($('#pTaille'),p.taille);setVal($('#pPoids'),p.poids);if(document.activeElement!==$('#pObj'))$('#pObj').value=String(p.obj||0);setVal($('#pPrefs'),p.prefs);
  $('#goutsTxt').textContent=(p.aimes.length?`Tu aimes : ${p.aimes.slice(0,5).join(', ')}${p.aimes.length>5?'…':''}. `:'')+`${p.exclus.length} aliment${p.exclus.length>1?'s':''} exclu${p.exclus.length>1?'s':''}${p.exclus.length?' ('+p.exclus.slice(0,6).join(', ')+(p.exclus.length>6?'…':'')+')':''} · ${p.refuses.length} plat${p.refuses.length>1?'s':''} refusé${p.refuses.length>1?'s':''}.`;
  renderReperes();renderConnect();renderRappels()}
$('#sexSeg').onclick=e=>{const b=e.target.closest('button');if(b){S.profil.sexe=b.dataset.v;pressSeg('#sexSeg',b.dataset.v)}};
$('#bProfil').onclick=()=>{const a=int($('#pAge').value),t=int($('#pTaille').value),w=+String($('#pPoids').value).replace(',','.');$('#profilErr').textContent='';
  if(!(a>=14&&a<=100&&t>=120&&t<=230&&w>=30&&w<=250)){$('#profilErr').textContent='Renseigne ton âge, ta taille et ton poids.';return}
  const kg=Math.round(w*10)/10;if(kg!==S.profil.poids){S.poids[today()]={date:today(),kg};pushPoids(today())}
  Object.assign(S.profil,{age:a,taille:t,poids:Math.round(w*10)/10,obj:+$('#pObj').value,prefs:str($('#pPrefs').value,300)});pushProfil();renderAll();toast('Profil enregistré');$('#profilErr').textContent=noteBut()};
$('#bAccueil').onclick=()=>window.Accueil.ouvrir(reponses());
$('#bBackup').onclick=e=>{if(window.FT_FICHIERS){e.preventDefault();window.FT_FICHIERS.sauvegarde()}};
$('#bExclProfil').onclick=()=>openExcl();

/* --- Repères calculés à partir du corps --- */
function renderReperes(){const p=S.profil,c=calc(today()),box=$('#reperes');
  if(!c){box.innerHTML='<p class="soft small" style="margin:0">Renseigne ton âge, ta taille et ton poids pour voir tes repères.</p>';return}
  const m=p.taille/100,imc=p.poids/(m*m),fcm=Math.round(208-.7*p.age),n1=v=>v.toLocaleString('fr-FR',{maximumFractionDigits:1}),adulte=p.age>=18;
  const k=[[n1(imc),'IMC'+(adulte?' · '+(imc<18.5?'sous le repère':imc<25?'dans le repère':'au-dessus du repère'):'')]];
  if(adulte)k.push([`${Math.round(18.5*m*m)} à ${Math.round(24.9*m*m)} kg`,'poids pour un IMC de 18,5 à 24,9']);
  k.push([fmt(c.B)+' kcal','métabolisme de base'],[fmt(c.D)+' kcal',"dépense aujourd'hui"],[fmt(c.P)+' g','protéines par jour'],[n1(p.poids*.033)+' L','eau par jour, hors sport'],[`${fcm} bpm`,'fréquence cardiaque max estimée'],[`${Math.round(fcm*.6)} à ${Math.round(fcm*.7)}`,'bpm en endurance douce']);
  box.innerHTML=`<div class="reperes">${k.map(x=>`<div class="kpi"><div class="num">${esc(x[0])}</div><span>${esc(x[1])}</span></div>`).join('')}</div><p class="soft small" style="margin-bottom:0">L'IMC ne distingue pas le muscle de la graisse : en musculation, fie-toi plutôt à ta tendance.</p>`}

/* --- Connexion du téléphone --- */
let hTok='';
async function loadTok(method){try{const r=await fetch('/api/health/token',{method:method||'GET'});if(r.ok){hTok=(await r.json()).token;$('#hTok').value=hTok}}catch(e){}}
function renderConnect(){$('#hUrl').value=location.origin+'/api/health/sync';
  const maj=Object.values(S.sante).map(x=>x.maj||'').sort().pop();
  $('#hStatus').textContent=maj?`Dernières données reçues le ${new Date(maj).toLocaleString('fr-FR',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})}.`:(/^(localhost|127\.)/.test(location.hostname)?"Rien reçu pour l'instant. Ton téléphone ne peut pas joindre « localhost » : ouvre FitTracker avec l'adresse réseau du serveur (voir README).":"Rien reçu pour l'instant.")}
$('#hUrlCopy').onclick=()=>copyText($('#hUrl').value,'Adresse copiée');
$('#hTokCopy').onclick=()=>copyText(hTok,'Jeton copié');
$('#hRenew').onclick=async()=>{if(!confirm("Changer de jeton ? L'ancien ne marchera plus sur ton téléphone."))return;await loadTok('POST');toast('Nouveau jeton créé')};
$('#hImport').onclick=()=>$('#fHealth').click();
$('#fHealth').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const b=$('#hImport'),er=$('#hErr');er.textContent='';b.disabled=true;b.innerHTML='<span class="spin"></span> Lecture, cela peut prendre une minute…';
  try{const fd=new FormData();fd.append('file',f);const r=await fetch('/api/health/import',{method:'POST',body:fd}),d=await r.json();
    if(!r.ok)er.textContent=d.message||'Import impossible.';else{await refresh();toast(`${d.jours} jours importés`)}}
  catch(x){er.textContent="L'import a échoué. Vérifie que le serveur répond, puis réessaie."}finally{b.disabled=false;b.textContent='Choisir export.zip'}};
$('#bRestore').onclick=()=>$('#fRestore').click();
$('#fRestore').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;$('#dataErr').textContent='';
  if(!confirm('Restaurer cette sauvegarde ? Le profil, les menus et les jours présents dans le fichier remplaceront les actuels.'))return;
  try{const body=JSON.stringify(JSON.parse(await f.text())),r=await fetch('/api/nutrition/restore',{method:'POST',headers:{'Content-Type':'application/json'},body});
    if(!r.ok)$('#dataErr').textContent=(await r.json()).message;else{await refresh();toast('Sauvegarde restaurée')}}
  catch(x){$('#dataErr').textContent="Ce fichier n'est pas une sauvegarde lisible."}};

/* ========== Programme de sport de la semaine ========== */
const jourDe=s=>JOURS.indexOf(String(s.day_of_week||'').toLowerCase());
const seancesDe=p=>(p&&p.sessions||[]).map(s=>({...s,pid:p.id}));
const toutesSeances=()=>allPrograms.flatMap(seancesDe);
const programme=()=>allPrograms.find(p=>p.id===S.profil.programme);
function minutesDe(s){return Math.max(10,(s.exercises||[]).reduce((t,e)=>{const m=/(\d+)\s*min/.exec(e.target_reps||'');return t+(m?+m[1]*(e.sets||1):3*(e.sets||3))},0))}
/* Une séance par jour : celles du programme, puis cardio doux ou mobilité les jours restants. */
function repartir(p){const base=seancesDe(allPrograms.find(x=>x.id==='semaine7')),mob=base.find(s=>s.sport==='mobilite'),car=base.find(s=>s.sport==='cardio'),o={};
  seancesDe(p).forEach(s=>{const d=jourDe(s);if(d>=0&&!o[d])o[d]=s});
  seancesDe(p).filter(s=>jourDe(s)<0).forEach(s=>{const d=ORDER.find(d=>!o[d]);if(d!==undefined)o[d]=s});
  let n=0;ORDER.forEach(d=>{if(!o[d])o[d]=d===0?mob:(n++%2?mob:car)});return o}
const prevueDe=s=>s?{sport:s.sport||'muscu',duree:minutesDe(s),intens:s.intens||'modere',sid:s.id}:{sport:'aucun',duree:60,intens:'modere',sid:''};
function suivre(p){const old=copyJ({a:S.profil.planning,b:S.profil.programme||''}),o=repartir(p);
  for(let d=0;d<7;d++)S.profil.planning[d]=prevueDe(o[d]);S.profil.programme=p.id;apresPlanning();
  toast('Tu suis : '+p.name,()=>{S.profil.planning=old.a;S.profil.programme=old.b;apresPlanning()})}
function apresPlanning(){rappeler();if(S.menus){S.menus.jours.forEach(rescaleDay);pushMenus()}pushProfil();renderAll()}
let apercu='',ouvert=null;const charges={};
const ICO_SPORT={muscu:'i-dumb',cardio:'i-heart',mobilite:'i-day',pilates:'i-day'};
function renderSemaine(){if(!allPrograms.length)return;const actif=programme(),p=allPrograms.find(x=>x.id===apercu)||actif||allPrograms.find(x=>x.id==='semaine7')||allPrograms[0],suivi=!!actif&&p.id===actif.id;
  const sel=$('#sProg');if(document.activeElement!==sel||!sel.options.length){const tri=[...allPrograms].sort((a,b)=>/7$/.test(b.id)-/7$/.test(a.id));sel.innerHTML=tri.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}sel.value=p.id;
  $('#sDesc').textContent=(p.description||'')+(seancesDe(p).length<7?' Les autres jours sont complétés par du cardio doux ou de la mobilité.':'');$('#sSuivre').classList.toggle('hide',suivi);
  $('#sProgNom').textContent=suivi?p.name:'Choisis ton programme';if(!suivi)$('#sProgBox').open=true;
  const t=today(),lundi=addD(t,-((dow(t)+6)%7)),rep=repartir(p),toutes=toutesSeances(),cours=window.seanceEnCours&&window.seanceEnCours();if(ouvert===null)ouvert=dow(t);let faits=0,min=0;
  const jours=ORDER.map((d,i)=>{const k=addD(lundi,i),pl=S.profil.planning[d],s=suivi?toutes.find(x=>x.id===pl.sid):rep[d],fait=suivi&&faites(k).length>0,sport=s?s.sport||'muscu':suivi?pl.sport:'aucun';
    const m=s?minutesDe(s):sport==='aucun'?0:pl.duree;if(fait)faits++;min+=m;
    return{d,k,pl,s,fait,sport,m,auj:k===t,nom:s?s.name:sport!=='aucun'?SPORTN[sport]:'Repos'}});
  $('#sBande').innerHTML=jours.map(j=>`<button data-j="${j.d}" class="${j.auj?'auj':''}${j.fait?' fait':''}" aria-pressed="${j.d===ouvert}" aria-label="${cap(JOURS[j.d])} : ${esc(j.nom)}${j.fait?', fait':''}"><span>${cap(JOURS[j.d].slice(0,3))}</span><b>${pkey(j.k).getDate()}</b><i>${j.fait?'✓':''}</i></button>`).join('');
  const piste=$('#sJours'),x=piste.scrollLeft;
  piste.innerHTML=jours.map(({d,k,pl,s,fait,sport,m,auj,nom})=>{const ex=s&&s.exercises||[],ch=s&&charges[s.id]||{},enCours=s&&cours&&cours.session_id===s.id&&cours.log_date===k;
    const quand=auj?"Aujourd'hui":cap(JOURS[d])+' '+pkey(k).getDate(),b=(attr,txt)=>`<button class="btn go" ${attr}>${txt}</button>`;
    const go=enCours?b(`data-start="${k}"`,'Reprendre ma séance'):fait?'':s&&k<=t?b(`data-start="${k}"`,auj?'Commencer ma séance de sport':'Noter cette séance'):sport!=='aucun'&&!s&&auj?b('data-activite','Noter mon activité'):'';
    return`<article class="fj${auj?' auj':''}" data-d="${d}" data-sid="${s?esc(s.id):''}" aria-label="${esc(quand)} : ${esc(nom)}"><header><p>${esc(quand)}${fait?'<em>Séance faite</em>':''}</p><h2>${esc(nom)}</h2><p>${m?`${m} min${ex.length?`, ${ex.length} exercice${ex.length>1?'s':''}`:''}`:'Jour libre, pour récupérer.'}</p>${go}<svg class="fj-ico" aria-hidden="true"><use href="#${ICO_SPORT[sport]||'i-day'}"/></svg></header>
      ${ex.length?`<ul class="sx">${ex.map(e=>{const c=ch[e.exercise_id];return`<li><span>${esc(e.exercise_name)}${c?`<small>${c.poids.toLocaleString('fr-FR')} kg conseillés</small>`:''}</span><b>${/min/.test(e.target_reps||'')?esc(e.target_reps):`${e.sets} × ${esc(e.target_reps||'?')}`}</b></li>`}).join('')}</ul>`:''}
      ${suivi?`<div class="sact"><label class="f" for="chg${d}">Changer la séance du ${JOURS[d]}</label><select id="chg${d}" data-chg="${d}">${optionsSeance(p,pl)}</select></div>`:''}</article>`}).join('');
  piste.scrollLeft=x;
  const h=Math.floor(min/60),mn=min%60;$('#sResume').textContent=(suivi?`${faits} séance${faits>1?'s':''} faite${faits>1?'s':''} sur ${jours.filter(j=>j.sport!=='aucun').length}`:'Une séance prévue chaque jour')+`, environ ${h} h${mn?' '+String(mn).padStart(2,'0'):''} dans la semaine.`;
  if(curTab==='semaine')chargerCharges(jours.map(j=>j.s).filter(Boolean))}
/* Fait glisser jusqu'au jour choisi ; la bande du haut suit le doigt. */
const calme=matchMedia('(prefers-reduced-motion:reduce)');
function allerJour(d,anime){ouvert=d;const p=$('#sJours'),f=p.querySelector(`[data-d="${d}"]`);if(f)p.scrollTo({left:f.offsetLeft-p.firstElementChild.offsetLeft,behavior:anime&&!calme.matches?'smooth':'instant'});marquerJour()}
function marquerJour(){$$('#sBande button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.j===ouvert)))}
let bandeT=0;$('#sJours').addEventListener('scroll',()=>{clearTimeout(bandeT);bandeT=setTimeout(()=>{const p=$('#sJours');if(!p.clientWidth||p.scrollWidth-p.clientWidth<4)return;const x0=p.firstElementChild.offsetLeft,bout=p.scrollLeft>=p.scrollWidth-p.clientWidth-4;
  const vis=[...p.children].map(f=>[Math.abs(f.offsetLeft-x0-p.scrollLeft),+f.dataset.d]).sort((a,b)=>a[0]-b[0])[0][1];
  const cible=p.querySelector(`[data-d="${ouvert}"]`);if(bout&&cible&&cible.offsetLeft-x0>=p.scrollLeft-4)return;ouvert=vis;marquerJour()},90)},{passive:true});
$('#sBande').onclick=e=>{const b=e.target.closest('[data-j]');if(b)allerJour(+b.dataset.j,true)};
function optionsSeance(p,pl){const o=(v,t)=>`<option value="${esc(v)}"${v===(pl.sid||'!'+pl.sport)?' selected':''}>${esc(t)}</option>`,vus=new Set();
  const g=(titre,l)=>{l=l.filter(s=>!vus.has(s.id)&&vus.add(s.id));return l.length?`<optgroup label="${esc(titre)}">${l.map(s=>o(s.id,`${s.name}, ${minutesDe(s)} min`)).join('')}</optgroup>`:''};
  const autres=allPrograms.filter(x=>x!==p);
  return g(p.name,seancesDe(p))+'<optgroup label="Sans programme">'+o('!aucun','Repos')+o('!pilates','Pilates reformer, 60 min')+o('!cardio','Cardio libre, 45 min')+'</optgroup>'+autres.map(x=>g(x.name,seancesDe(x))).join('')}
async function chargerCharges(l){l=l.filter(s=>!charges[s.id]);if(!l.length)return;l.forEach(s=>charges[s.id]={});
  await Promise.all(l.map(async s=>{try{const r=await fetch('/api/suggestions/'+encodeURIComponent(s.id));if(r.ok)charges[s.id]=await r.json()}catch(e){delete charges[s.id]}}));if(l.some(s=>charges[s.id]&&Object.keys(charges[s.id]).length))renderSemaine()}
$('#sProg').onchange=e=>{apercu=e.target.value;e.target.blur();renderSemaine();allerJour(ouvert)};
$('#sSuivre').onclick=()=>{const p=allPrograms.find(x=>x.id===$('#sProg').value);if(p){apercu='';suivre(p);$('#sProgBox').open=false;allerJour(dow(today()));$('#page-semaine').scrollIntoView({block:'start'})}};
$('#sJours').addEventListener('click',e=>{const b=e.target.closest('[data-start]');
  if(b){const s=toutesSeances().find(x=>x.id===b.closest('article').dataset.sid);if(s)window.startPlannedSession(s.pid,s.id,b.dataset.start);return}
  if(e.target.closest('[data-activite]')){cur=today();renderAll();showTab('jour');ouvrir('#cardAct')}});
$('#sJours').addEventListener('change',e=>{const d=e.target.dataset.chg;if(d===undefined)return;const v=e.target.value,old=copyJ(S.profil.planning);e.target.blur();
  S.profil.planning[d]=v[0]==='!'?{sport:v.slice(1),duree:v==='!cardio'?45:60,intens:'modere',sid:''}:prevueDe(toutesSeances().find(x=>x.id===v));
  apresPlanning();toast('Séance changée',()=>{S.profil.planning=old;apresPlanning()})});

/* ========== Résumé, questionnaire, rappels et santé ========== */
function phrase(k,s,f,day){const c=calc(k),t=totals(k),l=[],pl=S.profil.planning[dow(k)],reste=day?aCuisiner(day).filter(m=>!(S.jours[k]?.repas||[]).some(x=>x.moment===m)).length:0;
  if(f.length)l.push('Séance faite');else if(s)l.push(`Séance du jour : ${s.name}`);else if(pl.sport!=='aucun')l.push(`Séance du jour : ${SPORTN[pl.sport]}`);else if(programme())l.push('Jour de repos');
  if(reste)l.push(`${reste} repas prévu${reste>1?'s':''}`);
  if(c){const r=c.obj-t.kcal;l.push(r>=0?`Encore ${fmt(r)} kcal à manger`:`${fmt(-r)} kcal au-dessus de ton objectif`)}
  $('#dPhrase').textContent=k>today()||!l.length?'':l.join('. ')+'.'}
const noteBut=()=>hasProfil()&&+S.profil.obj<0&&butEff()===0?(S.profil.age<18?'Avant 18 ans, FitTracker ne propose pas de perte de poids : ton objectif est de garder ton poids. Parles-en à un médecin si tu veux maigrir.':'Ton poids est déjà bas pour ta taille : ton objectif est de garder ton poids. Parles-en à un médecin si tu veux maigrir.'):'';
/* Réponses du questionnaire à partir des réglages actuels, pour le refaire sans tout ressaisir. */
function reponses(){const p=S.profil,w=S.semaine,con=['végétarien','vegan','porc','gluten','lactose','arachide','fruits à coque','poisson'];
  return{but:String(p.obj||0),sexe:p.sexe,age:p.age||'',taille:p.taille||'',poids:p.poids||'',bouge:String(p.pasDefaut||4000),lieu:p.programme==='maison7'?'maison':p.programme==='semaine7'?'salle':null,rythme:p.rythme||null,
    regimes:p.exclus.filter(x=>con.includes(x)),autres:p.exclus.filter(x=>!con.includes(x)).join(', '),aimes:[...p.aimes],cuisines:[...p.cuisines],budget:w.budget||60,personnes:w.personnes,repas:MOMENTS.filter(m=>ORDER.some(d=>p.repasPlan[d][m]==='cuisine')),rappels:p.rappels.seance,heure:p.rappels.heure}}
async function regler(r){const p=S.profil,kg=Math.round(+r.poids*10)/10,t=today();
  if(kg!==p.poids){S.poids[t]={date:t,kg};pushPoids(t)}
  const prog=allPrograms.find(x=>x.id===(r.lieu==='maison'?'maison7':'semaine7')),avant=copyJ(p.repasPlan);
  Object.assign(p,{accueil:true,sexe:r.sexe,age:int(r.age),taille:int(r.taille),poids:kg,obj:+r.but,pasDefaut:+r.bouge,rythme:r.rythme,exclus:[...new Set(r.exclus.map(x=>str(x,40)))].slice(0,80),aimes:r.aimes,cuisines:r.cuisines});
  if(prog){const o=repartir(prog);for(let d=0;d<7;d++)p.planning[d]=prevueDe(r.rythme==='quatre'&&['cardio','mobilite'].includes(o[d]&&o[d].sport)?null:o[d]);p.programme=prog.id}
  for(let d=0;d<7;d++)MOMENTS.forEach(m=>{p.repasPlan[d][m]=!r.repas.includes(m)?'non':avant[d][m]==='travail'?'travail':'cuisine'});
  Object.assign(S.semaine,{budget:+r.budget,personnes:int(r.personnes)});
  if(window.Natif?.rappels){let ok=false;try{ok=r.rappels&&await window.Natif.rappels.autoriser()}catch(e){}Object.assign(p.rappels,{seance:ok,repas:ok,courses:ok,heure:/^\d\d:\d\d$/.test(r.heure)?r.heure:'18:00'})}
  aRegler=false;ouvert=dow(t);apercu='';pushSemaine();pushProfil();$('#menuErr').textContent='';composeBase();$('#toast').classList.add('hidden');cur=t;apresPlanning();await flush()}
function resumeSemaine(){const p=S.profil,c=calc(today()),M=S.menus,n=M?M.courses.reduce((a,x)=>a+x.articles.length,0):0,j=ORDER.filter(d=>p.planning[d].sport!=='aucun'),min=j.reduce((a,d)=>a+p.planning[d].duree,0),d0=M&&M.jours[0],di=d0&&(d0.repas.find(r=>r.moment==='Dîner')||d0.repas[0]);
  return{kcal:fmt(c.obj),proteines:fmt(c.P),programme:(programme()||{name:'Programme libre'}).name,seances:`${j.length} séances, environ ${Math.round(min/j.length)} min chacune`,repas:`${M?M.jours.reduce((a,d)=>a+d.repas.length,0):0} repas prévus`,diner:di?di.nom:'',articles:n?`${n} articles à acheter`:'',prix:M&&M.total?`Environ ${fmtE(M.total)} pour la semaine, prix indicatifs`:'',rappels:p.rappels.seance?`Séance du jour à ${p.rappels.heure.replace(':',' h ')}`:'',note:noteBut()}}

/* Rappels programmés sur le téléphone. Refaits à chaque changement de planning. */
let rapT=0;
function listeRappels(){const p=S.profil,r=p.rappels,l=[],[h,m]=(r.heure||'18:00').split(':').map(Number),se=toutesSeances();
  if(r.seance)ORDER.forEach(d=>{const pl=p.planning[d];if(pl.sport==='aucun')return;const s=se.find(x=>x.id===pl.sid);l.push({id:10+d,jour:d,h,m,page:'semaine',titre:'Ta séance du jour',texte:`${s?s.name:SPORTN[pl.sport]}, ${pl.duree} min.`})});
  if(r.repas)[[8,'Petit-déjeuner'],[13,'Déjeuner'],[20,'Dîner']].forEach(([hh,mo],i)=>{if(ORDER.some(d=>p.repasPlan[d][mo]!=='non'))l.push({id:20+i,h:hh,m:0,page:'jour',titre:mo,texte:'Regarde ton menu du jour et note ce que tu manges.'})});
  if(r.courses){const deb=S.menus?dow(S.menus.debut):1;l.push({id:30,jour:(deb+6)%7,h:10,m:0,page:'repas',titre:'Prépare tes courses',texte:'Compose ta nouvelle semaine et sa liste de courses.'})}
  if(r.pesee)l.push({id:31,jour:1,h:7,m:30,page:'suivi',titre:'Pesée de la semaine',texte:'Pèse-toi à jeun, puis note ton poids.'});return l}
function rappeler(){const R=window.Natif?.rappels;if(!R)return;clearTimeout(rapT);rapT=setTimeout(()=>R.programmer(listeRappels()).catch(e=>{$('#rapErr').textContent='Rappels non programmés : '+str(e&&e.message,120)}),800)}
const RAP={rapSeance:'seance',rapRepas:'repas',rapCourses:'courses',rapPesee:'pesee'};
function renderRappels(){const r=S.profil.rappels;for(const i in RAP)$('#'+i).checked=!!r[RAP[i]];setVal($('#rapHeure'),r.heure)}
for(const i in RAP)$('#'+i).onchange=async e=>{const on=e.target.checked;$('#rapErr').textContent='';
  if(on&&!await window.Natif.rappels.autoriser().catch(()=>false)){e.target.checked=false;$('#rapErr').textContent='Les notifications sont bloquées. Autorise FitTracker dans les réglages de ton téléphone.';return}
  S.profil.rappels[RAP[i]]=on;pushProfil();rappeler()};
$('#rapHeure').onchange=e=>{if(e.target.value){S.profil.rappels.heure=e.target.value;pushProfil();rappeler()}};

/* Apple Santé ou Health Connect, lus à l'ouverture une fois la connexion demandée. */
const SANTE_NOM=window.Natif?.plateforme==='ios'?'Apple Santé':'Health Connect';$$('.santeNom').forEach(e=>e.textContent=SANTE_NOM);
let santeLe=0;
async function lireSante(force){const N=window.Natif?.sante;if(!N||!S.profil.santeOn||!force&&Date.now()-santeLe<6e5)return 0;santeLe=Date.now();
  try{const d=await N.lire(force?90:8);await fetch('/api/health/sync',{method:'POST',body:JSON.stringify(d)});await refresh();$('#santeErr').textContent='';$('#santeEtat').textContent=Object.keys(d).length?`Connecté. Dernière lecture à ${nowHM().replace(':',' h ')}.`:`Aucune donnée trouvée. Vérifie les autorisations de FitTracker dans ${SANTE_NOM}.`;$('#bSante').textContent='Lire maintenant';return Object.keys(d).length}
  catch(e){$('#santeErr').textContent=`Lecture impossible. Vérifie les autorisations de FitTracker dans ${SANTE_NOM}.`;return 0}}
$('#bSante').onclick=async()=>{const N=window.Natif?.sante,b=$('#bSante');if(!N)return;$('#santeErr').textContent='';b.disabled=true;
  try{if(!await N.disponible()){$('#santeErr').textContent=window.Natif.plateforme==='ios'?"Apple Santé n'est pas disponible sur cet appareil.":'Installe d\'abord « Health Connect » depuis le Play Store.';return}
    await N.autoriser();S.profil.santeOn=true;pushProfil();const n=await lireSante(true);if(n)toast(`${n} jour${n>1?'s':''} lu${n>1?'s':''}`)}
  catch(e){$('#santeErr').textContent='Connexion impossible : '+str(e&&e.message,120)}finally{b.disabled=false}};

/* Carte « Au programme » de la journée affichée */
function renderToday(){const k=cur,t=today(),pl=S.profil.planning[dow(k)],s=toutesSeances().find(x=>x.id===pl.sid),f=faites(k),M=S.menus,L=[];
  const li=(ico,titre,sous,btn)=>`<li><svg class="ico"><use href="#${ico}"/></svg><div><b>${esc(titre)}</b><small>${esc(sous)}</small></div>${btn||''}</li>`;
  if(f.length)L.push(li('i-dumb',f.map(x=>x.nom).join(', '),`Séance faite, ${fmt(f.reduce((a,x)=>a+x.duree,0))} min`,'<em class="ok">Fait</em>'));
  else if(s)L.push(li('i-dumb',s.name,`${minutesDe(s)} min, ${s.exercises.length} exercice${s.exercises.length>1?'s':''}`,`<button class="btn main sm" data-t="seance">${k===t?'Commencer':'Noter'}</button>`));
  else if(pl.sport!=='aucun')L.push(li('i-dumb',SPORTN[pl.sport],pl.duree+' min prévues'));
  else if(programme())L.push(li('i-dumb','Repos','Aucune séance prévue'));
  else if(k===t)L.push(li('i-dumb','Choisis ton programme','Une séance prévue chaque jour','<button class="btn sm" data-t="semaine">Choisir</button>'));
  const day=M&&M.jours.find(d=>d.date===k),j=S.jours[k];
  if(day)aCuisiner(day).forEach(m=>{const r=day.repas.find(x=>x.moment===m);if(!r)return;const ok=(j&&j.repas||[]).some(x=>x.moment===m&&x.desc===r.nom);
    L.push(li('i-bowl',r.nom,`${m}, ${fmt(r.kcal)} kcal`,ok?'<em class="ok">Mangé</em>':`<button class="btn sm" data-mange="${esc(m)}">Mangé</button>`))});
  if(k===t){const n=M?(M.courses||[]).reduce((a,x)=>a+x.articles.filter(y=>!M.coches[x.rayon+'|'+y]).length,0):0;
    if(!M||addD(M.debut,6)<t)L.push(li('i-cart','Prépare tes courses','7 jours de repas et la liste à acheter','<button class="btn sm" data-t="repas">Préparer</button>'));
    else if(n)L.push(li('i-cart',`${n} article${n>1?'s':''} à acheter`,'Ta liste de la semaine','<button class="btn sm" data-t="repas">Voir</button>'))}
  phrase(k,s,f,day);
  $('#cardToday').classList.toggle('hide',!L.length);$('#todayBox').innerHTML=`<ul class="auj-liste">${L.join('')}</ul>`}
$('#todayBox').onclick=e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.mange){const r=S.menus.jours.find(d=>d.date===cur).repas.find(x=>x.moment===b.dataset.mange);addMeal(cur,{desc:r.nom,kcal:r.kcal,moment:r.moment,proteines:r.proteines,glucides:r.glucides,lipides:r.lipides,aliments:[]},'Ajouté : '+fmt(r.kcal)+' kcal')}
  else if(b.dataset.t==='seance'){const s=toutesSeances().find(x=>x.id===S.profil.planning[dow(cur)].sid);if(s)window.startPlannedSession(s.pid,s.id,cur)}
  else{if(b.dataset.t==='repas')showRepas('courses');window.showPage(b.dataset.t)}};

/* ========== Comment ça marche ========== */
const EXEMPLE={sexe:'f',age:30,taille:168,poids:65,obj:-300};
const BUTS={'-500':'Pour perdre du poids','-300':'Pour perdre en douceur','0':'Pour maintenir ton poids','300':'Pour prendre du muscle'};
function renderGuide(){
  const vrai=S.profil,ex=!hasProfil(),n1=v=>v.toLocaleString('fr-FR',{maximumFractionDigits:1});
  if(ex)S.profil={...vrai,...EXEMPLE};
  try{const p=S.profil,c=calc(cur),B=c.B,o=butEff(),isT=cur===today();
    $('#gTitre').textContent=ex?'Un exemple de calcul':isT?'Ton calcul du jour':'Ton calcul du '+longDate(cur);
    $('#gQui').textContent=`${ex?'Personne fictive : ':''}${ex?(p.sexe==='h'?'homme':'femme'):(p.sexe==='h'?'Homme':'Femme')}, ${p.age} ans, ${n1(p.taille)} cm, ${n1(p.poids)} kg.`+(ex?' Remplis ton profil pour voir tes chiffres.':'');
    const L=[['Ton corps au repos',`10 × ${n1(p.poids)} kg + 6,25 × ${n1(p.taille)} cm − 5 × ${p.age} ans ${p.sexe==='h'?'+ 5':'− 161'}`,fmt(B),'','C\'est ton métabolisme de base : ce que tu dépenses même allongé toute la journée (formule de Mifflin-St Jeor).']];
    let seg;
    if(c.mesure&&c.D>c.base){L.push(['Ta journée mesurée',`${fmt(B)} × 1,1 + ${fmt(c.mesure)} kcal actives`,fmt(c.D),'#f0404a','Ton appareil a mesuré cette journée. Sa mesure remplace l\'estimation des pas et de la séance.']);
      seg=[['métabolisme de base',B,'#8f2a35'],['activité mesurée',c.D-B,'#f0404a']]}
    else{const base=c.D-c.pasK-c.sportK,se=c.se;
      L.push(['La vie quotidienne',`${fmt(B)} × 1,2`,fmt(base),'#8f2a35','Digérer, rester debout, faire les tâches courantes : environ 20 % de plus que le repos.']);
      L.push(['Tes pas',c.pas>2000?`(${fmt(c.pas)} − 2 000) × 0,00055 × ${n1(p.poids)} kg`:`${fmt(c.pas)} pas, moins de 2 000`,'+ '+fmt(c.pasK),'#ffab5e',(pasDe(cur)?'':`Aucun pas reçu pour ce jour : l'app utilise ta moyenne récente, ou ${fmt(p.pasDefaut||4000)}. `)+'Les 2 000 premiers sont déjà dans la vie quotidienne.'+(se.sport!=='aucun'&&(se.liste||[se]).some(x=>x.sport==='cardio')?' Ta séance de cardio en est déduite, pour ne pas compter deux fois une course.':'')]);
      const l=se.sport==='aucun'?[]:(se.liste||[se]);
      L.push([se.prevue?'Ta séance prévue':'Ta séance',l.length?l.map(x=>`(${n1(MET[x.sport][x.intens||se.intens])} − 1) × ${n1(p.poids)} kg × ${fmt(x.duree)} min ÷ 60`).join('  +  '):'Repos',c.sportK?'+ '+fmt(c.sportK):'0','#f3d9c4',l.length?`${l.map(x=>SPORTN[x.sport]+', intensité '+{leger:'légère',modere:'modérée',intense:'intense'}[x.intens||se.intens]).join(' ; ')}.`+(se.prevue?' Elle sera remplacée par la séance que tu enregistreras.':''):'Aucune séance prévue ni enregistrée.']);
      seg=[['vie quotidienne',base,'#8f2a35'],['pas',c.pasK,'#ffab5e'],['séance',c.sportK,'#f3d9c4']]}
    L.push([BUTS[o]||'Selon ton but',`${fmt(c.D)} kcal dépensées${o?(o<0?' − ':' + ')+fmt(Math.abs(o)):', sans écart'}`,o?(o<0?'− ':'+ ')+fmt(Math.abs(o)):'0','',o?`Environ 7 700 kcal d'écart correspondent à 1 kg : ${fmt(Math.abs(o))} kcal par jour font à peu près ${n1(Math.abs(o)*7/7700)} kg par semaine.`:'Tu manges autant que tu dépenses.']);
    $('#gLignes').innerHTML=L.map(([t,f,v,col,x])=>`<li><div class="ct"><b>${col?`<i style="background:${col}"></i>`:''}${esc(t)}</b><span class="num">${v}</span></div><div class="cf">${esc(f)}</div><p>${esc(x).replace(/ ([:;?!])/g,'\u00a0$1')}</p></li>`).join('');
    seg=seg.filter(s=>s[1]>0);
    $('#gTube').innerHTML=seg.map(s=>`<i style="flex:${s[1]};background:${s[2]}"></i>`).join('');
    $('#gTube').setAttribute('aria-label',`Dépense de ${fmt(c.D)} kcal : `+seg.map(s=>`${s[0]} ${fmt(s[1])}`).join(', '));
    $('#gCibleLbl').textContent=ex?'Son objectif':'Ton objectif';$('#gCible').textContent=fmt(c.obj)+' kcal';
    $('#gNote').textContent=(c.releve?`Le calcul donnait ${fmt(c.D+o)} kcal. L'objectif est relevé au minimum conseillé. `:'')+`À répartir en ${fmt(c.P)} g de protéines, ${fmt(c.G)} g de glucides et ${fmt(c.L)} g de lipides.`;
    $('#gMets').innerHTML=Object.entries(MET).map(([s,m])=>`<tr><th>${SPORTN[s]}</th>${['leger','modere','intense'].map(i=>`<td>${fmt((m[i]-1)*p.poids)}<small>MET ${n1(m[i])}</small></td>`).join('')}</tr>`).join('');
    $('#gMetsNote').textContent=`En kcal pour une heure, à ${n1(p.poids)} kg.`;
    $('#gProfil').hidden=!ex}
  finally{S.profil=vrai}}
$('#gProfil').onclick=()=>window.showPage('profil');
$$('[data-go]').forEach(b=>b.onclick=()=>window.showPage(b.dataset.go));

/* ========== Balayage du doigt ========== */
/* Change de jour en glissant. Ignoré dans une zone qui défile déjà ou un champ. */
function balayer(el,bouger){let x=0,y=0,ok=false;
  el.addEventListener('touchstart',e=>{ok=e.touches.length===1&&!e.target.closest('input,textarea,select,.gliss,.daychips,.recent');x=e.touches[0].clientX;y=e.touches[0].clientY},{passive:true});
  el.addEventListener('touchend',e=>{if(!ok)return;const dx=e.changedTouches[0].clientX-x,dy=e.changedTouches[0].clientY-y;if(Math.abs(dx)<60||Math.abs(dx)<2*Math.abs(dy))return;
    const s=dx<0?1:-1;if(bouger(s)&&!calme.matches)el.animate([{transform:`translateX(${s*60}px)`,opacity:.2},{transform:'none',opacity:1}],{duration:240,easing:'cubic-bezier(.2,.8,.2,1)'})},{passive:true})}
balayer($('#menuBox'),s=>{const M=S.menus,n=menuDay+s;if(!M||n<0||n>=M.jours.length)return false;menuDay=n;renderMenus();$('#menuBox [data-day][aria-pressed=true]').scrollIntoView({inline:'center',block:'nearest'});return true});
balayer($('#page-jour'),s=>{if(s>0&&cur>=today())return false;$(s>0?'#dNext':'#dPrev').click();return true});

/* ========== Navigation ========== */
function showTab(t){window.showPage(t)}
$('#goWorkout').onclick=()=>window.showPage('semaine');
$('#aWorkout').onclick=()=>{closeSheet(true);window.showPage('semaine')};
let ready=false,aRegler=false;
function renderAll(){renderJour();renderToday();renderSemaine();renderWeekSet();renderGrid();renderMenus();renderCourses();renderProfil();if(curTab==='suivi')renderSuivi();if(curTab==='guide')renderGuide();if(ready)weeklyCheck()}
try{new ResizeObserver(()=>{if(curTab==='suivi')renderSuivi()}).observe($('#page-suivi'))}catch(e){}
function readHash(){const m=location.hash.match(/^#pas-(\d{1,6})$/);if(!m)return;const k=today(),j=jour(k,true);j.pas=+m[1];j.pasManuel=true;pushJour(k);history.replaceState(null,'',location.pathname);if(cur!==k)cur=k;renderAll();toast(fmt(j.pas)+' pas enregistrés')}
window.addEventListener('hashchange',readHash);

/* ========== Dictée (reconnaissance vocale du navigateur) ========== */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
if(SR&&window.isSecureContext&&!window.Natif?.natif)dict=(()=>{const cb={},r=new SR();r.lang='fr-FR';r.interimResults=true;
  r.onstart=()=>cb.state({state:'listening'});r.onend=()=>cb.state({state:'idle'});
  r.onerror=e=>{if(e.error==='not-allowed'||e.error==='service-not-allowed'){$('#dictKbd').classList.remove('hide');dict=null;setupDictUI()}};
  r.onresult=e=>{let p='';for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;if(e.results[i].isFinal)cb.final({text:t});else p+=t}cb.partial({text:p})};
  return{start:()=>r.start(),stop:()=>r.stop(),onPartial:f=>cb.partial=f,onFinal:f=>cb.final=f,onState:f=>cb.state=f}})();

/* ========== Démarrage ========== */
['#bPhoto','#bLabel','#aPhoto','#aLabel'].forEach(s=>$(s).classList.add('hide'));
wireDict();setupDictUI();pressSeg('#perSeg',7);renderAll();loadTok();
refresh().then(ok=>{ready=true;weeklyCheck();readHash();aRegler=!!ok&&!hasProfil()&&!S.profil.accueil;if(aRegler&&window.Accueil)window.Accueil.ouvrir();rappeler();lireSante();window.dispatchEvent(new Event('ft-pret'))});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh().then(()=>lireSante())});
window.addEventListener('online',()=>refresh());

window.Atlas={refresh,get pret(){return ready},get aRegler(){return aRegler},dejaRegle:()=>hasProfil(),regler,resume:resumeSemaine,
  retour(){if(window.Accueil?.retour())return true;if(openSh){closeSheet();return true}if(curTab!=='jour'){window.showPage('jour');return true}return false},
  renderSemaine(){renderSemaine();renderToday()},onPage(p){curTab=p;if(p==='profil')chargerIA();closeSheet(true);$('#menuErr').textContent='';if(p==='suivi')renderSuivi();if(p==='guide')renderGuide();if(p==='semaine'){for(const x in charges)delete charges[x];apercu='';ouvert=dow(today());renderSemaine();allerJour(ouvert)}}};
})();
