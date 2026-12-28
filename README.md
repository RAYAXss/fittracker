# FitTracker

Une seule application pour l'entraînement et l'alimentation : programmes et séances, calories et macros
calculées selon ton corps, menus et courses selon ton budget, données de santé de ton téléphone.

## Démarrer

```bash
pip install -r requirements.txt
cp .env.example .env
python app.py
```

Ouvre ensuite http://localhost:5000 et commence par **Profil** : âge, taille, poids et objectif
alimentent tous les calculs.

## App iPhone et Android

Le dossier `mobile/` contient l'app pour téléphone. Elle est gratuite à utiliser et n'a pas besoin de serveur : tout est calculé et
gardé sur l'appareil. Elle ajoute les rappels et la lecture d'Apple Santé ou de Health Connect. Installation, essai et
publication : [`mobile/README.md`](mobile/README.md).

## En ligne, sur Vercel

`vercel.json` publie la version sans serveur : chaque visiteur garde ses données et sa clé d'IA dans son propre navigateur.
La version Flask ne convient pas à Vercel, dont le disque est en lecture seule : rien n'y serait enregistré.
Pour retrouver tes données sur un autre appareil : **Profil → Mes données**, « Sauvegarder », puis « Restaurer ».

## Au quotidien

Au premier lancement, un questionnaire de six étapes règle le profil, le programme et les goûts, puis compose la première semaine.
Tu peux le refaire dans **Profil**.

1. **Profil** : renseigne ton corps et ton but, connecte ton téléphone.
2. **Ma journée** : note tes repas et tes pas ; le cadran indique les calories restantes.
3. **Ma semaine** : choisis un programme. Il prévoit une séance par jour, en salle ou à la maison ; les programmes plus
   courts sont complétés par du cardio doux ou de la mobilité. Ouvre la séance du jour et valide tes séries.
4. **Courses et menus** : fixe un budget, compose la semaine, coche la liste des paquets à acheter.
5. **Suivi** : pèse-toi une fois par semaine et regarde la tendance.

## Ce qui est calculé

| Donnée | Méthode |
|---|---|
| Métabolisme de base | Mifflin-St Jeor (poids, taille, âge, sexe) |
| Dépense du jour | base × 1,2 + pas + séances (MET × poids × durée), ou calories actives de la montre pour les jours passés |
| Objectif et macros | dépense ± ton objectif, avec un plancher de sécurité |
| Charge conseillée | tes dernières séries (double progression) ; la première fois, une part de ton poids du corps |
| 1RM estimé | Epley, jusqu'à 12 répétitions |

La page **Comment ça marche** de l'app déroule ce calcul avec tes propres chiffres. En résumé :

```
repos     = 10 × poids + 6,25 × taille − 5 × âge + 5 (homme) ou − 161 (femme)
dépense   = repos × 1,2 + (pas − 2 000) × 0,00055 × poids + (MET − 1) × poids × heures
objectif  = dépense − 500, − 300, + 0 ou + 300 selon ton but
```

Une séance enregistrée s'ajoute seule à la dépense du jour. Ces valeurs sont des estimations, pas un avis médical.

## Options (fichier `.env`)

- **IA** (estimation d'un repas, idées, menus, liste de courses, bilans), avec **Google Gemini** ou **Claude** : colle ta clé
  dans l'app, **Profil → Intelligence artificielle**. Elle est vérifiée, puis gardée en clair dans `data/config.json`
  (non versionné) et jamais réaffichée. Tu peux aussi définir `GEMINI_API_KEY` ou `ANTHROPIC_API_KEY`. L'usage peut être facturé
  selon ton compte. Sans clé, tu saisis les calories à la main, et les
  menus et la liste de courses viennent des plats de base (`static/js/menus-base.js`, prix indicatifs à ajuster).
- **Courses par e-mail** : variables `SMTP_*`. L'envoi hebdomadaire part à l'ouverture de l'app, le jour choisi.
- **Accès depuis le téléphone** : `HOST=0.0.0.0` et `APP_PASSWORD`, puis `http://ADRESSE-IP-DU-SERVEUR:5000`
  sur le même Wi-Fi. Hors de chez toi, place l'app derrière du HTTPS. La dictée intégrée exige aussi HTTPS
  (ou localhost) ; sinon, utilise le micro du clavier.

## Données de santé

Une page web ne peut pas lire directement Apple Santé ou Health Connect : seule une app native le peut.
C'est donc le téléphone qui envoie ses données à FitTracker. Trois possibilités, détaillées dans **Profil** :

1. **Envoi automatique** : Raccourcis sur iPhone, ou une app d'automatisation sur Android.

   ```
   POST /api/health/sync
   Authorization: Bearer JETON
   {"date": "2026-01-31", "pas": 8432, "poids": 71.2, "kcal_actives": 430, "fc_repos": 58, "sommeil_h": 7.4,
    "seances": [{"nom": "Course", "debut": "2026-01-31 18:00", "duree": 35}]}
   ```

2. **Health Auto Export** (iOS) : même adresse et même en-tête, format JSON, données agrégées par jour.
3. **Import** du fichier `export.zip` d'Apple Santé.

## Fichiers

`app.py` entraînement et graphiques · `training.py` calculs de charge · `nutrition.py` repas, e-mail · `ai.py` Gemini et Claude ·
`health.py` formats de santé · `store.py` stockage · `static/js/local.js` moteur sans serveur (app mobile) · `static/js/atlas.js` interface nutrition

Tes données personnelles restent dans `data/` et ne sont pas versionnées. Tests : `pip install pytest && pytest`.
