/* Plats de base : composer une semaine et sa liste de courses sans IA.
   Valeurs nutritionnelles pour 100 g / 100 ml (ou par pièce, u:'p'), crus. Prix indicatifs d'un supermarché
   en France, par paquet entier. pack absent = produit de placard, non ajouté à la liste. */
window.MENUS_BASE = (() => {
const FL='Fruits et légumes', FR='Frais', BO='Viande et poisson', EP='Épicerie', SU='Surgelés';
const i=(nom,rayon,u,pack,label,prix,kcal,P,G,L,tags='')=>({nom,rayon,u,pack,label,prix,kcal,P,G,L,tags});
const ING={
  avoine:i("Flocons d'avoine",EP,'g',500,'paquet de 500 g',1.2,370,13,59,7,'gluten céréales'),
  lait:i('Lait demi-écrémé',FR,'ml',1000,'brique de 1 L',1.1,46,3.3,4.8,1.6,'laitier lactose'),
  fblanc:i('Fromage blanc',FR,'g',1000,'pot de 1 kg',2.4,75,7.5,4,3,'laitier lactose lait'),
  oeuf:i('Œufs',FR,'p',10,'boîte de 10',2.8,75,6.5,.4,5.2,'oeuf oeufs'),
  emmental:i('Emmental râpé',FR,'g',200,'sachet de 200 g',1.9,370,28,.5,29,'fromage laitier lactose lait'),
  feta:i('Feta',FR,'g',200,'bloc de 200 g',2.2,265,16,1,22,'fromage laitier lactose lait'),
  tofu:i('Tofu nature',FR,'g',200,'bloc de 200 g',1.9,130,14,2,8,'soja'),
  banane:i('Bananes',FL,'p',1,'',.3,105,1.3,25,.4,'fruit'),
  pomme:i('Pommes',FL,'p',1,'',.45,80,.4,20,.3,'fruit'),
  oignon:i('Oignons',FL,'g',1000,'filet de 1 kg',1.5,40,1.1,8,.1),
  carotte:i('Carottes',FL,'g',1000,'sachet de 1 kg',1.4,41,.9,8,.2),
  courgette:i('Courgettes',FL,'g',500,'500 g',1.3,17,1.2,2.5,.3),
  poivron:i('Poivrons',FL,'p',1,'',.9,40,1.5,8,.4),
  tomate:i('Tomates',FL,'g',500,'500 g',1.6,18,.9,3.2,.2),
  concombre:i('Concombres',FL,'p',1,'',1,45,2,7,.3),
  pdt:i('Pommes de terre',FL,'g',1000,'1 kg',1.6,77,2,16,.1),
  poulet:i('Blanc de poulet',BO,'g',500,'barquette de 500 g',6,110,23,0,1.5,'viande volaille'),
  dinde:i('Escalopes de dinde',BO,'g',500,'barquette de 500 g',5.8,105,24,0,1,'viande volaille'),
  boeuf:i('Bœuf haché 5 %',BO,'g',500,'barquette de 500 g',7,125,21,0,5,'boeuf viande rouge'),
  colin:i('Filets de colin',SU,'g',400,'sachet de 400 g',4.2,75,17,0,.8,'poisson'),
  brocoli:i('Brocolis surgelés',SU,'g',1000,'sachet de 1 kg',2.3,35,2.8,4,.4,'légume'),
  hverts:i('Haricots verts surgelés',SU,'g',1000,'sachet de 1 kg',2.2,32,1.9,4.5,.2,'légume'),
  epinard:i('Épinards surgelés',SU,'g',1000,'sachet de 1 kg',2.1,23,2.9,1.5,.4,'légume'),
  frouges:i('Fruits rouges surgelés',SU,'g',500,'sachet de 500 g',3,45,1,8,.4,'fruit fraise framboise'),
  pain:i('Pain complet tranché',EP,'g',500,'paquet de 500 g',1.7,250,9,43,4,'gluten blé'),
  tortilla:i('Tortillas de blé',EP,'p',8,'paquet de 8',1.8,190,5,31,5,'gluten'),
  riz:i('Riz',EP,'g',1000,'paquet de 1 kg',2,350,7,78,.7),
  pates:i('Pâtes',EP,'g',500,'paquet de 500 g',1,355,12.5,71,1.6,'gluten blé'),
  semoule:i('Semoule',EP,'g',500,'paquet de 500 g',1.1,355,12,72,1.5,'gluten blé couscous'),
  lentille:i('Lentilles',EP,'g',500,'paquet de 500 g',1.9,330,24,48,1.5,'légumineuse'),
  pchiche:i('Pois chiches',EP,'g',265,'boîte (265 g égouttés)',.9,120,7,16,2.3,'légumineuse'),
  hrouge:i('Haricots rouges',EP,'g',265,'boîte (265 g égouttés)',.95,110,8,15,.6,'légumineuse'),
  mais:i('Maïs',EP,'g',285,'boîte (285 g égouttés)',.95,90,3,16,1.5),
  thon:i('Thon au naturel',EP,'g',140,'boîte (140 g égouttés)',1.6,115,26,0,1,'poisson'),
  tomconc:i('Tomates concassées',EP,'g',400,'boîte de 400 g',.8,25,1.2,4,.2,'tomate'),
  coco:i('Lait de coco',EP,'ml',400,'boîte de 400 ml',1.5,180,1.8,3,18,'noix de coco'),
  bcaca:i('Beurre de cacahuète',EP,'g',350,'pot de 350 g',2.9,600,25,16,50,'arachide cacahuètes fruits à coque'),
  amande:i('Amandes',EP,'g',200,'sachet de 200 g',2.5,600,21,9,51,'fruits à coque noix'),
  huile:i('Huile',null,'ml',0,'',0,830,0,0,92),
  soja:i('Sauce soja',null,'ml',0,'',0,60,8,6,0,'soja gluten blé'),
};
const PD='Petit-déjeuner', CO='Collation', MA='repas';
const p=(id,moment,nom,cuisine,temps,ing,etapes)=>({id,moment,nom,cuisine,temps,ing,etapes});
const PLATS=[
 p('pd1',PD,'Porridge à la banane','anglaise','8 min',{avoine:70,lait:250,banane:1},["Chauffe les flocons dans le lait 5 minutes en remuant.","Ajoute la banane en rondelles."]),
 p('pd2',PD,'Tartines beurre de cacahuète et pomme','américaine','5 min',{pain:100,bcaca:30,pomme:1},["Grille le pain et tartine-le.","Sers avec la pomme en quartiers."]),
 p('pd3',PD,"Fromage blanc, avoine et fruits rouges",'française','3 min',{fblanc:250,avoine:50,frouges:100},["Décongèle les fruits au frigo la veille ou 1 minute au micro-ondes.","Mélange avec le fromage blanc et les flocons."]),
 p('pd4',PD,'Œufs brouillés et pain grillé','anglaise','8 min',{oeuf:3,pain:80,huile:5},["Bats les œufs et cuis-les à feu doux en remuant.","Sers sur le pain grillé."]),
 p('pd5',PD,'Porridge pomme et amandes','anglaise','8 min',{avoine:70,lait:250,pomme:1,amande:20},["Chauffe les flocons dans le lait 5 minutes en remuant.","Ajoute la pomme en dés et les amandes concassées."]),
 p('co1',CO,'Fromage blanc et banane','française','2 min',{fblanc:200,banane:1},["Coupe la banane dans le fromage blanc."]),
 p('co2',CO,'Pomme et amandes','française','1 min',{pomme:1,amande:25},["À emporter tel quel."]),
 p('co3',CO,'Tartine de beurre de cacahuète','américaine','2 min',{pain:50,bcaca:20},["Tartine le pain."]),
 p('co4',CO,'Œufs durs et pomme','française','10 min',{oeuf:2,pomme:1},["Cuis les œufs 9 minutes dans l'eau bouillante.","Sers avec la pomme."]),
 p('ma1',MA,'Poulet, riz et brocolis','française','25 min',{poulet:150,riz:80,brocoli:200,huile:10},["Lance le riz et les brocolis à la vapeur.","Cuis le poulet 6 minutes par face, bien à cœur.","Assaisonne et sers."]),
 p('ma2',MA,'Curry de pois chiches au lait de coco','indienne','25 min',{pchiche:200,coco:130,tomconc:200,oignon:80,riz:70,huile:5},["Fais revenir l'oignon avec du curry.","Ajoute tomates, lait de coco et pois chiches, mijote 15 minutes.","Sers avec le riz."]),
 p('ma3',MA,'Chili de bœuf aux haricots rouges','mexicaine','35 min',{boeuf:125,hrouge:130,tomconc:200,oignon:80,mais:60,riz:60},["Fais dorer l'oignon et le bœuf avec cumin et paprika.","Ajoute tomates, haricots et maïs, mijote 20 minutes.","Sers avec le riz."]),
 p('ma4',MA,'Pâtes bolognaise','italienne','30 min',{boeuf:125,pates:90,tomconc:200,carotte:80,oignon:60},["Fais revenir oignon et carotte en petits dés, puis le bœuf.","Ajoute les tomates et mijote 20 minutes.","Mélange avec les pâtes."]),
 p('ma5',MA,'Lentilles, carottes et œufs mollets','française','35 min',{lentille:90,carotte:120,oignon:80,oeuf:2,huile:5},["Cuis lentilles, carottes et oignon 25 minutes à l'eau.","Cuis les œufs 6 minutes et écale-les.","Sers les œufs sur les lentilles."]),
 p('ma6',MA,'Colin, pommes de terre et haricots verts','française','25 min',{colin:200,pdt:300,hverts:200,huile:10},["Cuis les pommes de terre 20 minutes à l'eau.","Réchauffe les haricots verts, poêle le colin 4 minutes par face.","Ajoute un filet d'huile."]),
 p('ma7',MA,'Omelette épinards et emmental','française','15 min',{oeuf:3,epinard:150,emmental:30,pain:80,huile:5},["Fais fondre les épinards à la poêle.","Verse les œufs battus et l'emmental, cuis à feu doux.","Sers avec le pain."]),
 p('ma8',MA,'Pâtes au thon et à la tomate','italienne','15 min',{pates:90,thon:140,tomconc:200,oignon:60,huile:5},["Fais revenir l'oignon, ajoute les tomates 8 minutes.","Ajoute le thon émietté.","Mélange avec les pâtes."]),
 p('ma9',MA,'Fajitas de poulet','mexicaine','20 min',{tortilla:2,poulet:140,poivron:1,oignon:80,huile:5},["Coupe poulet, poivron et oignon en lanières.","Saisis le tout 10 minutes avec cumin et paprika.","Garnis les tortillas chaudes."]),
 p('ma10',MA,'Couscous de poulet aux légumes','marocaine','35 min',{semoule:80,poulet:140,carotte:150,courgette:150,pchiche:80},["Mijote poulet, carottes et courgettes 25 minutes avec cumin et curcuma.","Ajoute les pois chiches.","Sers sur la semoule gonflée à l'eau bouillante."]),
 p('ma11',MA,'Riz sauté aux œufs et légumes','chinoise','20 min',{riz:90,oeuf:3,carotte:100,oignon:60,soja:10,huile:5},["Cuis le riz, idéalement la veille.","Saisis les légumes, pousse-les et brouille les œufs.","Ajoute le riz et la sauce soja."]),
 p('ma12',MA,'Salade grecque aux pois chiches','grecque','10 min',{pchiche:200,feta:60,concombre:.5,tomate:200,pain:80,huile:5},["Coupe les légumes et la feta.","Mélange avec les pois chiches et l'huile.","Sers avec le pain."]),
 p('ma13',MA,'Tofu sauté, brocolis et riz','japonaise','20 min',{tofu:150,brocoli:200,riz:80,soja:15,huile:10},["Fais dorer le tofu en cubes.","Ajoute les brocolis et la sauce soja, 5 minutes.","Sers avec le riz."]),
 p('ma14',MA,'Dinde et écrasé de carottes','française','30 min',{dinde:150,pdt:250,carotte:200,huile:10},["Cuis pommes de terre et carottes 20 minutes, puis écrase-les.","Poêle la dinde 5 minutes par face, bien à cœur."]),
 p('ma15',MA,'Salade de riz au thon et maïs','française','20 min',{riz:80,thon:140,mais:80,tomate:150,huile:10},["Cuis et refroidis le riz.","Mélange avec thon, maïs, tomates et huile."]),
 p('ma16',MA,'Dahl de lentilles au coco','indienne','30 min',{lentille:90,coco:100,tomconc:150,oignon:80,riz:50},["Fais revenir l'oignon avec curry et curcuma.","Ajoute lentilles, tomates, coco et de l'eau, mijote 25 minutes.","Sers avec le riz."]),
 p('ma17',MA,'Shakshuka','tunisienne','25 min',{oeuf:3,tomconc:300,poivron:1,oignon:80,pain:90,huile:5},["Mijote oignon, poivron et tomates 15 minutes avec cumin et paprika.","Creuse des puits, casse les œufs et couvre 6 minutes.","Sers avec le pain."]),
];
const sansAccent=s=>String(s||'').toLowerCase().replace(/œ/g,'oe').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const mots=s=>sansAccent(s).split(/[^a-z]+/).filter(m=>m.length>2&&!['les','des','aux','avec','sans','tout','tous'].includes(m)).map(m=>m.replace(/(s|x)$/,''));
const GROUPES={vegetarien:'viande poisson',vegetarienne:'viande poisson',vegan:'viande poisson oeuf laitier',vegane:'viande poisson oeuf laitier',vegetalien:'viande poisson oeuf laitier',laitage:'laitier',cereale:'gluten'};
/* Un plat est écarté dès qu'un mot exclu touche un ingrédient. Mieux vaut en écarter trop que pas assez. */
function autorise(plat,exclus,refuses){
  if((refuses||[]).some(r=>sansAccent(r)===sansAccent(plat.nom)))return false;
  const interdits=(exclus||[]).map(e=>sansAccent(e).replace(/fruits? a coques?/,'coque')).flatMap(e=>mots(e).flatMap(m=>GROUPES[m]?mots(GROUPES[m]):[m]));
  const dans=mots([plat.nom,...Object.keys(plat.ing).map(k=>ING[k].nom+' '+ING[k].tags)].join(' '));
  return !interdits.some(x=>dans.some(d=>d===x||(x.length>3&&d.startsWith(x))))}
function valeurs(plat){const t={kcal:0,proteines:0,glucides:0,lipides:0};
  for(const k in plat.ing){const g=ING[k],q=plat.ing[k]/(g.u==='p'?1:100);t.kcal+=g.kcal*q;t.proteines+=g.P*q;t.glucides+=g.G*q;t.lipides+=g.L*q}
  for(const k in t)t[k]=Math.round(t[k]);return t}
/* portions : [{plat, f}] où f = taille de portion × nombre de personnes. */
function courses(portions){const q={},pour={};
  portions.forEach(({plat,f})=>{for(const k in plat.ing){q[k]=(q[k]||0)+plat.ing[k]*f;(pour[k]=pour[k]||new Set()).add(plat.nom)}});
  const out=[],placard=[];
  [FL,BO,FR,SU,EP].forEach(r=>{const x={rayon:r,articles:[],prix:[],pour:[]};
    Object.keys(ING).filter(k=>q[k]&&ING[k].rayon===r).forEach(k=>{const g=ING[k],n=Math.max(1,Math.ceil(q[k]/g.pack-.04));
      x.articles.push(g.label?`${g.nom} : ${/^\d/.test(g.label)?(n>1?n+' × ':'')+g.label:n+' '+(n>1?g.label.replace(/^(\S+)/,m=>m+(/[sx]$/.test(m)?'':'s')):g.label)}`:`${g.nom} : ${n}`);
      x.prix.push(Math.round(n*g.prix*100)/100);x.pour.push([...pour[k]])});
    if(x.articles.length)out.push(x)});
  Object.keys(q).filter(k=>!ING[k].rayon).forEach(k=>placard.push(ING[k].nom.toLowerCase()));
  return{courses:out,placard,total:Math.round(out.reduce((s,x)=>s+x.prix.reduce((a,b)=>a+b,0),0)*100)/100}}
const quantite=(k,q)=>ING[k].u==='p'?String(Math.max(.5,Math.round(q*2)/2)).replace('.',','):Math.max(5,Math.round(q/5)*5)+' '+ING[k].u;
return{ING,PLATS,autorise,valeurs,courses,quantite,plat:id=>PLATS.find(x=>x.id===id)}})();
