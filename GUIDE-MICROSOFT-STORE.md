# Publier l'appli PC sur le Microsoft Store (gratuit)

Le Store met ensuite l'appli à jour **automatiquement** chez les joueurs, et la signe pour eux (plus d'avertissement « éditeur inconnu »).
Coût : 0 € (inscription gratuite pour un particulier ; une pièce d'identité et un selfie sont demandés).

## 1. Créer le compte développeur
1. Allez sur **partner.microsoft.com** et connectez-vous avec un compte Microsoft.
2. Choisissez un compte **Particulier** (ou Entreprise si le club est une structure déclarée) et suivez la vérification d'identité.

## 2. Réserver le nom de l'appli
Partner Center > **Applications et jeux** > **Nouveau produit** > **Application MSIX ou PWA** > réservez « Bowling Analytics »
(si le nom est pris, ajoutez un mot : « Bowling Analytics Club »).

## 3. Copier l'identité du produit
Dans votre appli : **Gestion de l'application > Identité du produit**. Copiez **exactement** (majuscules et points compris) dans le fichier
`store-identity.json` :

| Partner Center | store-identity.json |
|---|---|
| Package/Identity/Name | `identityName` |
| Package/Identity/Publisher (commence par `CN=`) | `publisher` |
| Package/Properties/PublisherDisplayName | `publisherDisplayName` |

Une seule lettre de différence et le Store refuse le paquet.

## 4. Fabriquer le paquet
1. Windows : **Paramètres > Système > Pour les développeurs > Mode développeur : activé** (une seule fois ; évite l'erreur « symbolic link »).
2. Double-cliquez sur **`Creer-Paquet-Store.bat`**. Le fichier `.appx` apparaît dans `sortie/`.

## 5. Envoyer à Microsoft
Dans Partner Center, pour votre appli, créez une **soumission** et remplissez :
- **Tarifs et disponibilité** : gratuit.
- **Propriétés** : catégorie « Sports » (ou « Santé et remise en forme »).
- **Classification d'âge** : répondez au questionnaire (aucun contenu sensible).
- **Paquets** : glissez le fichier `.appx`.
- **Fiche Store** (français) : description, **au moins 1 capture d'écran de 1366×768 minimum** (lancez l'appli installée, plein écran, `Win + Maj + S`),
  et l'**adresse de la politique de confidentialité** : le lien de `POLITIQUE-CONFIDENTIALITE.md` sur votre dépôt GitHub public
  (`https://github.com/shiroiokami19/BowlingApp-releases/blob/main/POLITIQUE-CONFIDENTIALITE.md`).
- Puis **Envoyer pour certification** et attendez la validation de Microsoft.

## 6. Publier une mise à jour
1. Dans `package.json`, augmentez `version` (par exemple `1.2.0` → `1.2.1`).
2. Relancez `Creer-Paquet-Store.bat`.
3. Dans Partner Center : **Mettre à jour** > nouvelle soumission > envoyez le nouveau `.appx`.
Les joueurs reçoivent la mise à jour automatiquement après validation.

## À savoir
- **La version Store n'utilise pas nos mises à jour web en direct** : la politique du Store interdit de changer les fonctions d'une appli
  par du code téléchargé. Elle se met à jour uniquement par le Store. L'installeur normal (hors Store) garde ses mises à jour web.
- **Électron fonctionne sur Windows 10 version 1809 ou plus récent.**
- Gardez toujours le même `identityName` : il identifie votre appli dans le Store.
