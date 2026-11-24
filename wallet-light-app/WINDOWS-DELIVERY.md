# BI3LYX Wallet Windows — rapport de livraison

**Date :** 14 novembre 2026
**Cible :** Windows x86-64
**Format :** ZIP portable Electron; aucune installation système ou publication effectuée.

## Livrable

- **Paquet :** `/home/khaled/BI3LYX-WORK/bitcoin-32.1-integration-20261110_0004/wallet-light-app/dist-windows/bi3lyx-wallet-0.1.0-x64-portable.zip`
- **Taille exacte :** 156 068 108 octets
- **SHA-256 :** `ab4abfd161c0b14ece47c496dd09711710cce88c03f2eb654edc783f50650dda`
- **Exécutable dans l’archive :** `BI3LYX Wallet Experimental.exe`
- **Autres fichiers requis :** conserver le répertoire `resources/` et les autres fichiers extraits à côté de l’exécutable.

Le ZIP a été généré avec `npm run dist:windows -- --config.electronDist=<archive Electron x64 en cache>`. La commande cible explicitement Windows x64, produit un ZIP portable dans `dist-windows/` et utilise `--publish never`. Le contenu a passé le contrôle d’intégrité ZIP; l’archive contient 77 membres, dont l’exécutable PE32+ Windows x64, `resources/app.asar`, le guide `resources/README-WINDOWS.txt` et les ressources Electron. Le bundle ASAR contient également le guide ainsi que `app-path.js`, `main.js`, le preload, `wallet-session.js` et `@bi3lyx/wallet-light-core`.

## Fichiers source/documentation modifiés

- `wallet-light-app/main.js` — comparaison de navigation basée sur une URL `file:` normalisée, au lieu de construire l’URL à partir du chemin brut Windows.
- `wallet-light-app/app-path.js` — conversion du chemin de l’application vers son URL de fichier.
- `wallet-light-app/test/app-path.test.js` — test d’un répertoire d’installation contenant des espaces.
- `wallet-light-app/package.json` — cible ZIP x64, nom `portable`, destination Windows dédiée et désactivation de la publication.
- `wallet-light-app/README.md` — mode d’exécution portable, premier démarrage, sauvegarde/restauration et limites Mainnet.
- `wallet-light-app/README-WINDOWS.txt` — instructions utilisateur incluses dans l’archive portable.
- `wallet-light-app/index.html`, `wallet-light-app/styles.css`, `wallet-light-app/presentation.js` — régénérés par le pré-script Windows depuis les sources UI partagées; aucun fichier source `wallet-ui` n’a été modifié.
- `wallet-light-app/dist-windows/` — paquet, exécutable décompressé et métadonnées générés par electron-builder.

Aucun fichier Debian, Android, Core, consensus, Genesis, réseau ou configuration serveur n’a été modifié dans ce chantier.

## Fonctions vérifiées

- La création de portefeuille utilise `LocalWalletSession.create()` et le runtime partagé.
- La phrase BIP39 permet de restaurer la même adresse BIP84.
- La restauration d’une phrase invalide ou d’un réseau non pris en charge est rejetée.
- La sauvegarde chiffrée et sa restauration retrouvent la même adresse sur Regtest.
- Le chemin Electron de l’application est désormais représenté comme une URL `file:` encodée, y compris avec des espaces.
- Le moteur de portefeuille reste local. La phrase, les clés privées et le mot de passe de sauvegarde ne sont pas envoyés à un service distant; seules les transactions signées sont relayées aux pairs P2P configurés.

## Vérifications réalisées

| Vérification | Résultat |
|---|---|
| `wallet-light-app`: `npm test` | Réussi : 4 tests desktop et 4 tests UI |
| `wallet-light-core`: `npm test` | Réussi : 43 tests |
| `node --check main.js`, `node --check wallet-session.js` | Réussis |
| Analyse JSON de `package.json` | Valide |
| `npm run dist:windows` | Réussi; electron-builder 26.18.0, Electron 45.3.0, Windows x64 |
| Contrôle d’intégrité ZIP | Réussi, 77 membres |
| Inspection PE/ASAR | Exécutable Windows PE32+ x64 et runtime Wallet présents dans le paquet |

## Limites à ne pas masquer

- Le paquet **n’a pas été exécuté sur Windows** : ce build Linux valide le packaging et la structure, pas le lancement sur une machine Windows cible.
- Aucun certificat de signature Windows n’était configuré; electron-builder a ignoré la signature. Windows SmartScreen peut donc afficher un avertissement. Aucun certificat ou secret n’a été créé ou modifié.
- Il s’agit d’un ZIP portable, pas d’un installateur NSIS; aucun raccourci système, désinstalleur ou mise à jour automatique n’est fourni.
- Le produit reste nommé **Experimental**. Les tests ne constituent pas une certification de sécurité ou un test d’installation utilisateur.
- Le wallet refuse volontairement la synchronisation Mainnet au-delà du Genesis en l’absence de checkpoint authentifié; aucun bootstrap Mainnet public n’est configuré. **Ne pas utiliser de fonds Mainnet.**
- Le parcours de sauvegarde est chiffré, mais les chaînes JavaScript ne peuvent pas être garanties effacées de la mémoire. L’installation, les ACL Windows et les protections du poste cible n’ont pas été auditées.

## Instructions Windows

1. Copier le ZIP sur le poste Windows et extraire **toute** l’archive dans un dossier accessible à l’utilisateur.
2. Lancer `BI3LYX Wallet Experimental.exe` depuis le dossier extrait; ne pas déplacer l’exécutable hors du répertoire `resources/`.
3. Créer un portefeuille et noter les 24 mots hors ligne, ou restaurer une phrase existante. Pour restaurer un backup, sélectionner **Restaurer une sauvegarde chiffrée**, choisir le fichier `.bi3bak` dans la boîte de dialogue et saisir son mot de passe.
4. Depuis l’écran Sécurité, créer un backup avec un mot de passe d’au moins 12 caractères. Conserver le fichier et le mot de passe séparément, puis tester une restauration sur une copie.
5. Ne pas lancer de synchronisation Mainnet ni envoyer de fonds réels. Utiliser uniquement un environnement Regtest contrôlé pour les essais réseau.
