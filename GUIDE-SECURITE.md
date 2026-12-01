# Sécurité et protection du code

## Ce qu'on peut protéger… et ce qu'on ne peut pas
- **Impossible à 100 %** : une appli Electron ou Android embarque son code. Toute personne qui installe l'appli peut en extraire les fichiers.
  Le code compilé est déjà condensé (minifié), ce qui le rend pénible à lire mais pas inviolable.
- **Protégé** : la clé de signature Android, les mots de passe, votre compte GitHub et, si vous le souhaitez, le **code source** lui-même.

## Étape 1 — Sécuriser le compte GitHub (le plus important)
Quelqu'un qui prend le contrôle de votre compte peut publier une fausse mise à jour chez tous les joueurs.
**Activez l'authentification à deux facteurs** : GitHub > Settings > Password and authentication > Two-factor authentication.
Utilisez un mot de passe unique, que vous n'utilisez nulle part ailleurs.

## Étape 2 — Créer la clé Android (une seule fois)
La clé de signature n'est plus dans le projet.
1. Double-cliquez sur **`Creer-Cle-Android.bat`**. Il crée la clé avec un mot de passe aléatoire dans le dossier `android-signing`
   (ce dossier n'est jamais envoyé sur GitHub).
2. **Sauvegardez le dossier `android-signing` ailleurs** (clé USB, cloud privé). Sans la clé, plus aucune mise à jour Android possible.
3. GitHub > votre dépôt > Settings > Secrets and variables > Actions > **New repository secret**, deux fois :
   - `ANDROID_KEYSTORE_B64` = contenu de `SECRET_ANDROID_KEYSTORE_B64.txt`
   - `ANDROID_KEYSTORE_PASSWORD` = contenu de `SECRET_ANDROID_KEYSTORE_PASSWORD.txt`
4. Supprimez ensuite les deux fichiers `SECRET_...txt` (gardez `bowling.keystore` et `mot-de-passe.txt`).

> L'ancienne clé était dans le dépôt : elle est abandonnée. Faites cette étape **avant** de distribuer l'APK à des joueurs,
> car changer de clé plus tard empêcherait les mises à jour des téléphones déjà installés.

## Étape 3 (facultative) — Garder le code PRIVÉ, publier seulement les installeurs
Le code reste dans le dépôt privé ; un second dépôt **public**, sans code, ne reçoit que les mises à jour, l'installeur et l'APK.

> **Déjà configuré sur ce projet** : le dépôt public `shiroiokami19/BowlingApp-releases` existe, et la variable `RELEASES_REPO`
> ainsi que le secret `RELEASES_TOKEN` sont en place. Le jeton actuel est un jeton classique (droits larges) : remplacez-le
> quand vous pouvez par un jeton *fine-grained* limité à `BowlingApp-releases` (Contents : Read and write).
1. Créez un dépôt **public** `BowlingApp-releases`, avec l'option « Add a README » (il lui faut au moins un fichier).
2. Créez un jeton : GitHub > Settings > Developer settings > Personal access tokens > **Fine-grained tokens** > Generate new token.
   Repository access : *Only select repositories* > `BowlingApp-releases`. Permissions > Repository permissions > **Contents : Read and write**.
   (Les intitulés peuvent varier légèrement.) Notez la date d'expiration : il faudra le renouveler.
3. Dans le dépôt **privé** > Settings > Secrets and variables > Actions :
   - onglet *Secrets* : nouveau secret `RELEASES_TOKEN` = le jeton ;
   - onglet *Variables* : nouvelle variable `RELEASES_REPO` = `shiroiokami19/BowlingApp-releases`.
4. Relancez `Envoyer-sur-GitHub.bat` : les mises à jour sont publiées dans le dépôt public.
5. Les liens donnés aux joueurs (Obtainium, page de confidentialité du Store) pointent alors vers `BowlingApp-releases`.
   Mettez-y aussi `POLITIQUE-CONFIDENTIALITE.md`.
Si la publication échoue avec une erreur 401 ou 403 : le jeton a expiré, recréez-le.

Sans cette étape, tout reste dans un seul dépôt (qui doit alors être public pour les mises à jour automatiques).

## Avant de passer un dépôt en public
- [ ] Étape 1 faite (double authentification).
- [ ] Étape 2 faite (la clé n'est plus dans le projet, et le dossier `android-signing` est ignoré par Git).
- [ ] Aucun mot de passe ou jeton dans les fichiers (`GUIDE-SECURITE.md` et le code n'en contiennent pas).
- [ ] Le fichier `LICENSE` (tous droits réservés) est en place. Sur GitHub, un dépôt public peut quand même être consulté et copié
  (« fork ») selon les conditions d'utilisation du site : seul l'étape 3 garde le code réellement hors de vue.

## Si quelque chose a fuité
- **Jeton GitHub** : supprimez-le dans Settings > Developer settings, puis recréez-en un.
- **Clé Android** : si elle est perdue ou divulguée, relancez `Creer-Cle-Android.bat` (REMPLACER). Les téléphones déjà installés devront
  être désinstallés puis réinstallés : leurs données se restaurent avec Paramètres > Sauvegarde.
