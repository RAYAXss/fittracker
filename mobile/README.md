# FitTracker pour iPhone et Android

La même interface que la version ordinateur, avec un moteur qui tourne sur le téléphone (`static/js/local.js`).
Il n'y a ni serveur, ni compte, ni coût d'hébergement.

## Essayer

Il faut [Node.js](https://nodejs.org) 24 ou plus récent.

**Dans un navigateur** (sans rappels ni santé) :

```bash
cd mobile && npm ci && npm run essai
```

Puis ouvre http://localhost:5100.

**Sur un téléphone Android** : sur GitHub, onglet **Actions**, ouvre le dernier « App mobile » réussi et télécharge
`FitTracker-Android`. Ouvre le fichier `app-debug.apk` du zip sur le téléphone et accepte l'installation. C'est une version d'essai.

**Sur un iPhone** : il faut un Mac avec Xcode.

```bash
cd mobile && npm ci && npm run sync && npx cap open ios
```

Dans Xcode, choisis ton compte dans **Signing & Capabilities**, branche l'iPhone, puis lance.

Après chaque changement dans `static/`, `templates/` ou `data/`, relance `npm run sync`.

## Publier

À faire par toi, car les comptes sont à ton nom. Vérifie les tarifs et règles du moment sur les sites des stores.

1. **Le nom.** « FitTracker » est un nom courant : cherche-le sur les deux stores et choisis-en un autre s'il est pris
   (`appName` dans `capacitor.config.json`, `strings.xml` et `Info.plist`).
2. **L'identifiant** `fr.rayaxss.fittracker` devient définitif à la première publication.
3. **La confidentialité.** Complète le contact à la fin de `confidentialite.html`, puis mets la page en ligne : les deux stores
   demandent son adresse.
4. **Google Play** : compte développeur (25 $ une fois). Un compte personnel récent doit d'abord faire tester l'app par 12 personnes
   pendant 14 jours. Dans Android Studio (`npx cap open android`), **Build > Generate Signed App Bundle**. Garde bien la clé de
   signature. Remplis « Sécurité des données » et la déclaration Health Connect : pas, calories actives, poids, sommeil,
   fréquence cardiaque au repos et exercice, en lecture.
5. **App Store** : programme développeur Apple (99 $ par an) et un Mac. Dans Xcode, **Product > Archive**, puis **Distribute App**.
   Indique au testeur d'Apple que l'IA est facultative et demande une clé personnelle.
6. **Le texte** des fiches est prêt dans `magasins/fiche.md`, l'icône Play dans `magasins/icone-play-512.png`.

Augmente la version à chaque envoi : `versionCode` et `versionName` dans `android/app/build.gradle`, `CURRENT_PROJECT_VERSION` et
`MARKETING_VERSION` dans Xcode.
