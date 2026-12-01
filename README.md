# Bowling Score & Analytics

Appli de suivi des scores (10 frames, splits, statistiques) pour **PC (Windows)** et **Android**.
Chaque appli fonctionne **seule, hors ligne, sans compte** : les données restent sur l'appareil.

## Utilisation
- **Entraînement / Compétition** : le sélecteur en haut de l'écran de jeu étiquette chaque partie (une compétition peut avoir un nom).
  Les statistiques et l'historique se filtrent par mode, et une comparaison des deux est affichée.
- **La partie s'enregistre toute seule** à la fin. Un bouton **Annuler** reste visible 7 secondes (partie enregistrée, effacée,
  supprimée de l'historique, joueur retiré).
- **Pendant une partie** : l'écran reste allumé et aucune notification de mise à jour n'apparaît (jamais en mode Compétition).
- **Premier lancement** : un écran de bienvenue demande le prénom. Aucune donnée d'exemple n'est créée ; sur une installation
  existante, Paramètres propose de supprimer les parties d'exemple.

## Pour les utilisateurs (club)
- Installer l'installeur Windows (`Bowling-Analytics-Setup-x.y.z.exe`) ou l'APK Android (`bowling-analytics.apk`),
  téléchargés depuis la page **Releases** du dépôt public **`BowlingApp-releases`**.
- **Paramètres > Sauvegarde** : « Sauvegarder mes données » crée un fichier ; « Restaurer un fichier » le réimporte
  (autre appareil, nouvelle installation). Rien n'est écrasé : les parties et joueurs manquants sont ajoutés.
- **Paramètres > Mises à jour** : l'appli cherche seule au démarrage, télécharge en arrière-plan et installe la mise à jour au prochain lancement. Le bouton « Mettre à jour et redémarrer » permet de l'appliquer tout de suite.

## Pour le développeur : publier une mise à jour SANS recompiler
1. Modifiez le code puis envoyez-le sur GitHub (branche `main`).
2. Le workflow **Mise à jour en direct** publie les nouveaux fichiers web dans la release `live` (~1-2 min).
3. Toutes les applis installées les téléchargent au prochain démarrage. Aucun installeur ni APK à refaire.

Un installeur/APK n'est à refaire que pour un **changement natif** : nouveau plugin Capacitor, nouvelle API Electron,
mise à jour d'Electron… Dans ce cas, augmentez `MIN_SHELL` (`scripts/make-bundle.cjs`), le niveau dans `src/liveupdate.js`
et `SHELL` dans `electron.cjs`/`preload.cjs`, puis publiez une release (tag `v1.3.0`) : les applis anciennes
afficheront « nouvelle version complète disponible » avec le lien.

### Sans GitHub (hébergement du club)
Mettez dans `update.json` l'adresse de votre site : `{ "base": "https://exemple.fr/bowling" }`, puis `build.bat` > option 4
produit `sortie/mise-a-jour/` : copiez ces fichiers à cette adresse.

## Première distribution
1. Le dépôt **privé** `BowlingApp` reste la source des builds et des mises à jour ; le code est publié dans le dépôt
   **public** `BowlingApp-source`, et les fichiers publics (installeur, APK, mises à jour) dans `BowlingApp-releases`
   (déjà configuré : variable `RELEASES_REPO` + secret `RELEASES_TOKEN`).
2. **Releases > Draft a new release**, tag `v1.2.0`, **Publish** : l'installeur et l'APK sont ajoutés à la release publique.
3. Poussez le code (étape ci-dessus) pour créer la release `live` des mises à jour dans le dépôt public.

## Envoyer le projet sur GitHub
- **Le plus simple : `Envoyer-sur-GitHub.bat`** (double-clic). Il installe Git si besoin, puis envoie le projet en respectant
  `.gitignore` (jamais de fichiers lourds) et sans oublier le dossier `.github`, que le glisser-déposer du navigateur saute.
  Le dossier local fait foi : GitHub est remis exactement dans le même état.
- **Depuis le navigateur** : 25 Mo maximum par fichier et 100 fichiers à la fois, et GitHub ne décompresse pas les zip.
  Lancez **`Preparer-GitHub.bat`** : il crée un dossier `github-upload` léger (sans `node_modules`, `jdk17`, installeurs, APK).
  Ouvrez-le, **Ctrl+A**, puis glissez tout son contenu dans *Add file > Upload files*.
- **Plus pratique à long terme** : GitHub Desktop (gratuit). Il respecte `.gitignore` et n'envoie que ce qui a changé.

## Distribution gratuite
- **PC** : Microsoft Store (gratuit) -> `GUIDE-MICROSOFT-STORE.md` (script `Creer-Paquet-Store.bat`).
- **Android** : APK sur GitHub + Obtainium pour les mises à jour automatiques -> `GUIDE-INSTALLATION-JOUEURS.md`.
- **Confidentialité** : `POLITIQUE-CONFIDENTIALITE.md` (adresse demandée par le Store).

## Créer le setup PC (propre)
Double-cliquez sur **`Creer-Setup-PC.bat`** : il nettoie les anciens fichiers, demande une fois l'adresse des mises à jour
(`pseudo/depot` GitHub ou votre site), compile et dépose `Bowling-Analytics-Setup-x.y.z.exe` dans `sortie/`.
L'installeur est en français, sans droits administrateur, crée les raccourcis (bureau + menu Démarrer) et lance l'appli.

### Si l'installeur dit « ne peut pas être fermé » ou « échec de désinstallation »
Une ancienne installation est restée bloquée. Lancez **`Nettoyer-Ancienne-Version.bat`** : il affiche quel processus bloque
(et d'où il vient), le ferme, puis supprime l'ancien programme **sans toucher aux scores**. Si un processus résiste :
relancez-le en administrateur, ou redémarrez le PC. Ensuite lancez le nouvel installeur (nom : « Bowling Analytics »).

## Notification de mise à jour
L'appli cherche une mise à jour au démarrage, toutes les 30 min et au retour au premier plan. Quand une version est prête,
une fenêtre « Mise à jour disponible » apparaît (PC : plus une notification Windows si l'appli est en arrière-plan).
Un clic sur **Mettre à jour et redémarrer** installe et relance l'appli. Si on choisit « Plus tard », la mise à jour
s'applique d'elle-même au prochain lancement.

## Compiler en local
`build.bat` (menu) : installeur Windows, APK Android (JDK 17 portable téléchargé automatiquement), ou fichiers de mise à jour.
Un build local utilise l'adresse de mise à jour inscrite dans `update.json`. Si ce fichier est vide, l'appli ne se met pas à jour toute seule.

## Développement
```bash
npm install
npm run dev
```

## Sécurité
Voir **`GUIDE-SECURITE.md`** : double authentification, clé de signature Android (créée par `Creer-Cle-Android.bat`, jamais dans le dépôt,
stockée dans les secrets GitHub), et configuration « dépôt privé de build + dépôt public de livraison » (`BowlingApp-releases`).
