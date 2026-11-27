# BI3LYX — Rapport d’harmonisation de l’identité visuelle

**Site concerné :** `/home/khaled/BI3LYX-WEBSITE`  
**Identité appliquée :** « Émeraude Premium » — palette officielle BI3LYX Wallet  
**Date d’intervention :** 12 novembre 2026  
**Périmètre :** refonte visuelle complète, sans reconstruction fonctionnelle

---

## 1. Résumé exécutif

Le site officiel BI3LYX a été harmonisé avec l’identité « Émeraude Premium » du wallet. Les cinq couleurs officielles sont désormais centralisées dans un système unique de variables CSS et appliquées à l’ensemble des pages, composants, illustrations, icônes et éléments de navigation.

La refonte conserve :

- Next.js App Router, React, TypeScript et Bootstrap ;
- les 18 pages publiques (8 pages principales, 6 guides, 3 actualités, 404) ;
- le SEO, le sitemap, le flux RSS, le manifeste, `/api/status` et les en-têtes de sécurité ;
- les états réels des services, les boutons volontairement désactivés et l’absence de données inventées ;
- le moteur des wallets et le dépôt `BI3LYX-WORK`, qui n’ont pas été modifiés.

**Validation finale :** TypeScript, ESLint et les 78 tests Vitest passent ; le build de production génère 25 entrées ; les 24 routes vérifiées répondent en `200` et la route inconnue en `404` ; aucun débordement horizontal n’a été détecté sur 8 largeurs (320 à 1920 px) ; axe-core ne relève aucune violation sur les 17 routes auditées à 390 px et 1280 px.

---

## 2. Référence visuelle et méthode

### 2.1 Capture de référence

Le chemin transmis :

`/home/khaled/Téléchargements/BI3LYX Wallet multiplateforme unifiée.png`

n’était pas disponible sur le serveur : le dossier `/home/khaled/Téléchargements/` n’existe pas. Aucune capture portant ce nom n’a été trouvée sur le disque.

Pour ne pas bloquer la refonte, la référence graphique a été établie à partir de l’implémentation locale du wallet, qui contient exactement la palette demandée :

- `/home/khaled/BI3LYX-WORK/bitcoin-32.1-integration-20261110_0004/wallet-ui/styles.css`
- `/home/khaled/BI3LYX-WORK/bitcoin-32.1-integration-20261110_0004/wallet-ui/index.template.html`

Cette source a servi de référence pour :

- les cinq couleurs officielles ;
- les rayons des cartes, boutons et champs ;
- les ombres douces ;
- le vocabulaire visuel des cartes blanches sur fond blanc cassé ;
- les bandeaux vert profond et les accents menthe ;
- l’usage parcimonieux de l’or doux.

Aucun fichier de `BI3LYX-WORK` n’a été modifié : la référence a été lue uniquement.

### 2.2 Principe directeur

La refonte est **visuelle et systémique**, pas une reconstruction :

1. centraliser la palette et les tokens sémantiques ;
2. remplacer les anciennes couleurs (vert noir, émeraude froide, menthe claire, cuivre, papier chaud) par la palette officielle ;
3. aligner les composants sur le langage du wallet (cartes blanches, boutons émeraude, arrondis mesurés, ombres légères) ;
4. conserver tous les contenus, routes, états et comportements ;
5. valider par les outils réels, pas par déclaration.

---

## 3. Identité visuelle appliquée

### 3.1 Palette officielle

Les cinq couleurs sont déclarées dans `styles/base.css` et nulle part ailleurs comme source de vérité.

| Rôle | Variable | Valeur | Usage principal |
|---|---|---:|---|
| Vert profond | `--green-deep` | `#082C29` | titres, bandeaux sombres, pied de page, textes forts |
| Émeraude | `--emerald` | `#087F68` | boutons principaux, liens actifs, accents, focus |
| Menthe | `--mint` | `#A5E6D4` | accents sur fond sombre, badges, détails lumineux |
| Blanc cassé | `--paper` | `#F5F7F4` | fond général du site, surfaces alternées |
| Or doux | `--gold` | `#C9A66B` | filets, points, états « en préparation », détails premium |

### 3.2 Tokens sémantiques dérivés

Une seule palette, déclinée en rôles lisibles :

| Token | Valeur | Rôle |
|---|---:|---|
| `--surface` | `#FFFFFF` | cartes, panneaux, champs, boutons secondaires |
| `--ink` | `#082C29` | titres et textes structurants |
| `--ink-soft` | `#0D4A41` | liens forts, panneaux verts |
| `--forest` | `#0B6353` | accents profonds |
| `--emerald-dark` | `#066A57` | texte émeraude accessible sur fond clair |
| `--mint-soft` | `#EAF8F2` | fonds d’icônes, états actifs, callouts |
| `--gold-soft` | `#F8F2E6` | fonds des états en attente |
| `--gold-deep` | `#7C6132` | texte or accessible sur fond clair |
| `--body` | `#3F5A54` | texte courant |
| `--muted` | `#5C716B` | texte secondaire |
| `--line` | `#E2EAE5` | bordures discrètes |
| `--danger` | `#A43E35` | erreurs et alertes réelles |

Les anciens tokens `--copper`, `--copper-soft`, `--sand` chaud et `--ink` noir-vert ont été remplacés ou réalignés. Aucun composant ne dépend plus d’une couleur cuivre.

### 3.3 Typographie

La typographie existante est conservée :

- **Space Grotesk Variable** pour les titres et le wordmark ;
- **Inter Variable** pour le corps, les libellés et les données.

Réglages appliqués :

- titres en vert profond ;
- interlignage resserré sur les grands titres ;
- corps de texte en `#3F5A54` pour éviter le contraste excessif du vert profond sur de longs paragraphes ;
- libellés techniques en majuscules espacées ;
- tailles minimales conservées sur mobile.

### 3.4 Formes, ombres et boutons

Alignement avec le wallet :

- **cartes :** rayon 18 à 22 px, fond blanc, bordure `#E2EAE5`, ombre `0 12px 32px rgb(8 44 41 / 7%)` ;
- **boutons :** rayon 12 px (au lieu de la pilule), hauteur minimale 46 px, primaire émeraude avec ombre émeraude douce ;
- **champs :** rayon 11 px, bordure `#CFDCD5`, focus émeraude avec halo `rgb(8 127 104 / 12%)` ;
- **badges :** pilule conservée pour les états ;
- **bandeaux sombres :** dégradés vert profond vers `#0D4A41`, filets or très discrets ;
- **ombres :** douces, jamais lourdes, pour laisser respirer les fonds blanc cassé.

### 3.5 Sémantique des états

| État | Fond | Texte | Signal |
|---|---|---|---|
| En ligne / validé | `#E9F7F1` | `#066A57` | point émeraude |
| En préparation / validation | `#F8F2E6` | `#7C6132` | point or doux |
| Neutre / non disponible | `#EEF4F0` | `#4F645E` | point gris-vert |
| Alerte réelle | `#FBEEEA` | `#8F3A30` | point rouge profond |

L’or doux reste un **détail** : filet de l’eyebrow, point d’état, liseré des panneaux sombres, petite pastille du logo. Il n’est jamais utilisé comme couleur de texte principal sur fond clair.

### 3.6 Logo et wordmark

Le logo a été redessiné pour se rapprocher du langage du wallet :

- tuile arrondie vert profond ;
- hexagone menthe ;
- cœur émeraude ;
- pastille centrale or doux ;
- wordmark `BI3LYX` conservé, avec le `3` en émeraude ;
- version inversée pour le pied de page.

Le même dessin est repris dans le favicon `app/icon.svg`.

---

## 4. Fichiers créés et modifiés

### 4.1 Feuilles de style

| Fichier | Nature | Contenu |
|---|---|---|
| `styles/base.css` | réécrit | palette, tokens, typographie, boutons, formulaires, badges, callouts, focus |
| `styles/layout.css` | modifié | bandeau de statut, header, navigation, héros, illustration, footer, focus sombre |
| `styles/components.css` | modifié | cartes, wallet band, explorateur d’accueil, réseau, tableaux, étapes |
| `styles/explorer.css` | modifié | services, recherche, onglets, états vides, panneaux de données |
| `styles/content.css` | modifié | documentation, actualités, téléchargements, CTA final |
| `styles/responsive.css` | modifié | remplacement des surfaces et cohérence des media queries |

### 4.2 Composants et ressources

| Fichier | Nature | Contenu |
|---|---|---|
| `components/Logo.tsx` | modifié | nouveau mark, tuile, hexagone, or doux, versions claire/inversée |
| `components/HeroArt.tsx` | modifié | illustration du héros aux couleurs officielles |
| `components/NetworkDiagram.tsx` | modifié | schéma réseau, fonds et nœuds réalignés |
| `app/icon.svg` | réécrit | favicon officiel |
| `app/opengraph-image.tsx` | réécrit | image sociale 1200 × 630 aux nouvelles couleurs |
| `app/layout.tsx` | modifié | `themeColor` = `#F5F7F4` |
| `app/manifest.ts` | modifié | `theme_color` = `#082C29`, `background_color` = `#F5F7F4` |
| `tests/seo.test.ts` | modifié | assertion du manifeste alignée sur la nouvelle identité |

### 4.3 Preuves visuelles

Dossier créé :

`/home/khaled/BI3LYX-WEBSITE/preuves-identite-visuelle/`

18 fichiers PNG, dont 16 captures de la refonte et 2 captures « avant » pour comparaison.

### 4.4 Rapport

`/home/khaled/BI3LYX-WEBSITE/RAPPORT-HARMONISATION-IDENTITE-VISUELLE-BI3LYX.md`

Aucun fichier de contenu, de route, de données ou de configuration métier n’a été supprimé.

---

## 5. Pages harmonisées

| Page / route | Éléments harmonisés |
|---|---|
| Accueil `/` | héros, illustration, bandeau de statuts, piliers, méthode, wallet band, aperçu explorateur, actualités, CTA, footer |
| Blockchain `/blockchain` | héros, cartes de notions, schéma réseau, consensus, cycle de transaction, tableau des caractéristiques |
| Wallet `/wallet` | héros, alertes, plateformes, sécurité, états de validation |
| Explorateur `/explorer` | héros, cartes de services, recherche, onglets, panneaux vides, flux API |
| Réseau `/reseau` | héros, tableau de bord réseau, principes, étapes, tableau des informations publiques |
| Documentation `/documentation` | héros, barre d’introduction, catégories, 6 cartes de guides |
| Guides `/documentation/[slug]` | sidebar, sommaire, prose, callouts, listes, pagination |
| Actualités `/actualites` | héros, une, cartes, sidebar, encart sécurité |
| Articles `/actualites/[slug]` | héros, métadonnées, prose, partage, sidebar, annonces liées |
| Téléchargements `/telechargements` | héros, vérification, catalogue, lignes désactivées, release panel, CTA |
| 404 | titre, actions, cohérence de palette |
| Header desktop | bandeau de statut, logo, navigation active, CTA |
| Header mobile | menu déroulant, liens actifs, CTA pleine largeur |
| Footer | logo inversé, colonnes, états de service, sécurité, mentions |
| Favicon / OG / manifeste | couleurs et mark officiels |

---

## 6. Détail des harmonisations

### 6.1 Navigation et en-tête

- bandeau de statut vert profond avec filet or doux ;
- en-tête blanc cassé translucide, bordure discrète, flou léger ;
- lien actif en menthe très claire avec texte émeraude foncé ;
- CTA « Téléchargements » émeraude ;
- bouton de menu mobile blanc, bordure discrète ;
- menu mobile sur fond blanc cassé, liens en Space Grotesk ;
- focus visible renforcé en menthe sur les surfaces sombres.

### 6.2 Héros

- fond blanc cassé avec halo menthe et grille technique très légère ;
- titre vert profond, accent émeraude ;
- pastille d’état émeraude ;
- boutons primaire émeraude et secondaire blanc ;
- illustration dans un panneau vert profond, cercles menthe, nœuds et cœur émeraude, un détail or ;
- bandeau de statuts en carte blanche flottante.

### 6.3 Cartes, tableaux et formulaires

- cartes blanches, rayon 18 à 22 px, ombre très douce ;
- survol : élévation légère et bordure émeraude ;
- tableaux : en-tête vert très clair, lignes discrètes, badges d’état ;
- formulaires : fond blanc, focus émeraude, messages d’erreur et d’attente distincts ;
- boutons désactivés : fond menthe/gris très clair, texte lisible, curseur interdit ;
- tableaux larges conservés dans un conteneur à défilement horizontal.

### 6.4 Wallet band et panneaux sombres

- dégradé vert profond vers `#0D4A41` ;
- halo émeraude, filet or intérieur ;
- texte blanc et menthe ;
- carte de phrase de récupération vert plus sombre, liseré or ;
- bouton menthe pour l’action principale ;
- listes de contrôle en menthe.

### 6.5 Explorateur

- cartes de service blanches avec points d’état ;
- recherche blanche, onglets sur fond vert très clair, onglet actif blanc ;
- états vides explicites, jamais de données fictives ;
- panneaux de données blancs ;
- flux API sur fond vert très clair ;
- messages d’erreur, d’attente et de succès conservés.

### 6.6 Documentation, actualités et téléchargements

- cartes de guides blanches, numérotation émeraude ;
- sidebar et sommaire discrets, lien actif émeraude ;
- prose lisible, callouts menthe/or selon la nature ;
- une actualité en carte blanche avec halo menthe ;
- encart sécurité vert profond ;
- catalogue de téléchargements en cartes blanches, boutons désactivés ;
- release panel avec grand `0` émeraude et états en or doux ;
- CTA final vert profond avec bouton menthe.

### 6.7 Pied de page

- fond vert profond ;
- halo émeraude discret ;
- logo inversé avec tuile et hexagone menthe ;
- titres de colonnes en menthe ;
- liens en gris-vert clair, survol blanc ;
- points d’état émeraude / or / neutre ;
- filet or doux au-dessus des mentions légales ;
- panneau de sécurité avec bordure menthe.

### 6.8 Illustrations et ressources sociales

- `HeroArt` : dégradé vert profond, halos émeraude, anneaux et hexagones menthe, nœud or ;
- `NetworkDiagram` : panneau blanc cassé/menthe, liens discrets, nœud central vert profond, accents émeraude et or ;
- `opengraph-image` : fond vert profond, wordmark `BI3LYX`, accents menthe, pastille « Explorateur en préparation » or ;
- `icon.svg` : tuile verte, hexagone menthe, cœur émeraude, pastille or.

---

## 7. Responsive et accessibilité

### 7.1 Largeurs vérifiées

| Largeur | Débordement horizontal | Remarque |
|---:|---|---|
| 320 px | aucun | titres, boutons pleine largeur, faits empilés |
| 375 px | aucun | navigation mobile, cartes empilées |
| 390 px | aucun | menu mobile, recherche, wallet band |
| 768 px | aucun | grille 2 colonnes, header compact |
| 1024 px | aucun | héros 3 lignes, piliers 2 + 1 |
| 1280 px | aucun | navigation complète |
| 1440 px | aucun | mise en page de référence |
| 1920 px | aucun | conteneur centré, pas d’étirement |

**Méthode :** 18 routes × 8 largeurs = **144 vérifications** de `scrollWidth` / `clientWidth` avec Chromium headless. Résultat : **0 débordement**.

### 7.2 Contrastes et WCAG

Audit axe-core (règles `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) :

- 17 routes publiques ;
- 390 px et 1280 px ;
- **34 audits** ;
- **0 violation détectée**.

Points vérifiés manuellement en complément :

- texte émeraude foncé sur fond clair ;
- texte or foncé sur fond or clair ;
- texte menthe sur vert profond ;
- focus visible ;
- boutons désactivés lisibles ;
- absence de texte porté uniquement par la couleur.

L’or doux n’est pas utilisé pour du texte courant sur fond clair : les textes « en attente » utilisent `--gold-deep`.

### 7.3 Mouvement réduit

Avec `prefers-reduced-motion: reduce`, les valeurs calculées sont :

- anneaux du héros : `0.00001s` ;
- apparition du texte : `0.00001s` ;
- nœuds flottants : `0.00001s` ;
- défilement : `auto`.

Les animations restent donc désactivées ou quasi instantanées, conformément à la préférence système.

### 7.4 Interactions vérifiées

- ouverture du menu mobile ;
- `aria-expanded` passe de `false` à `true`, puis à `false` après navigation ;
- fermeture par `Échap` ;
- 4 onglets d’explorateur fonctionnels ;
- validation du formulaire de recherche ;
- message d’attente réel lorsque l’API n’est pas connectée ;
- 8 boutons de téléchargement présents ;
- 8 boutons désactivés ;
- 0 lien de téléchargement actif ;
- 30 liens vérifiés ;
- 0 lien cassé.

---

## 8. Preuves visuelles

Dossier serveur :

`/home/khaled/BI3LYX-WEBSITE/preuves-identite-visuelle/`

### 8.1 Accueil

![Accueil 1440 px](preuves-identite-visuelle/1440-accueil.png)

![Accueil mobile 390 px](preuves-identite-visuelle/390-accueil.png)

### 8.2 Wallet et explorateur

![Wallet 1440 px](preuves-identite-visuelle/1440-wallet.png)

![Explorateur 1440 px](preuves-identite-visuelle/1440-explorateur.png)

### 8.3 Documentation et actualités

![Documentation 1440 px](preuves-identite-visuelle/1440-documentation.png)

![Actualités 1440 px](preuves-identite-visuelle/1440-actualites.png)

### 8.4 Téléchargements et réseau

![Téléchargements 1440 px](preuves-identite-visuelle/1440-telechargements.png)

![Réseau 1440 px](preuves-identite-visuelle/1440-reseau.png)

### 8.5 Liste complète

| Fichier | Contenu |
|---|---|
| `1920-accueil.png` | accueil, 1920 px |
| `1440-accueil.png` | accueil, 1440 px |
| `1280-blockchain.png` | blockchain, 1280 px |
| `1024-accueil.png` | accueil, 1024 px |
| `768-accueil.png` | accueil, 768 px |
| `390-accueil.png` | accueil, 390 px |
| `390-wallet.png` | wallet, 390 px |
| `390-explorateur.png` | explorateur, 390 px |
| `390-menu-mobile.png` | menu mobile ouvert |
| `320-accueil.png` | accueil, 320 px |
| `1440-wallet.png` | wallet, 1440 px |
| `1440-explorateur.png` | explorateur, 1440 px |
| `1440-documentation.png` | documentation, 1440 px |
| `1440-actualites.png` | actualités, 1440 px |
| `1440-telechargements.png` | téléchargements, 1440 px |
| `1440-reseau.png` | réseau, 1440 px |
| `avant-refonte-1440-accueil.png` | comparaison avant refonte |
| `avant-refonte-390-accueil.png` | comparaison mobile avant refonte |

Toutes les captures ont été produites avec Chromium headless, viewport et `deviceScaleFactor` contrôlés.

---

## 9. Tests et validations

### 9.1 TypeScript

```text
npm run typecheck
> tsc --noEmit
```

Résultat : **succès**, aucune erreur.

### 9.2 ESLint

```text
npm run lint
> eslint .
```

Résultat : **succès**, aucune erreur.

### 9.3 Vitest

```text
npm test
```

Résultat final :

```text
Test Files  5 passed (5)
Tests       78 passed (78)
```

Une assertion de `tests/seo.test.ts` a été mise à jour pour refléter les nouvelles couleurs du manifeste (`#082C29`, `#F5F7F4`). Les 77 autres tests sont inchangés et passent.

### 9.4 Build de production

```text
npm run build
```

Résultat :

- compilation TypeScript du build réussie ;
- **25 entrées générées** ;
- pages statiques et SSG générées ;
- `postbuild` exécuté : copie de `.next/static` dans `.next/standalone/.next/static`.

Routes du build : accueil, blockchain, wallet, explorateur, réseau, documentation, 6 guides, actualités, 3 articles, téléchargements, 404, API, RSS, sitemap, robots, manifeste, icône et image Open Graph.

### 9.5 Vérification des routes

```text
24 routes publiques → 200
1 route inconnue    → 404
```

Détail :

- `/`, `/blockchain`, `/wallet`, `/explorer`, `/reseau` ;
- `/documentation` et les 6 guides ;
- `/actualites` et les 3 articles ;
- `/telechargements` ;
- `/api/status`, `/feed.xml`, `/sitemap.xml`, `/robots.txt` ;
- `/manifest.webmanifest`, `/icon.svg`, `/opengraph-image` ;
- `/page-inexistante` → `404`.

### 9.6 Vérification navigateur

```text
8 largeurs × 18 routes = 144 contrôles de débordement
0 débordement
0 erreur console inattendue
```

La seule erreur console observée est le `404` attendu de la route inconnue.

### 9.7 Audit axe-core

```text
TOTAL_VIOLATIONS 0
```

17 routes × 2 largeurs = 34 audits WCAG 2.0 / 2.1 A et AA.

### 9.8 Vérification du manifeste et du thème

```json
{
  "background_color": "#F5F7F4",
  "theme_color": "#082C29"
}
```

Le `<meta name="theme-color">` rendu vaut `#F5F7F4` et le favicon pointe vers `/icon.svg`.

---

## 10. Problèmes restants et limites

1. **Capture de référence absente.**  
   Le fichier `/home/khaled/Téléchargements/BI3LYX Wallet multiplateforme unifiée.png` n’existe pas sur le serveur. La refonte s’appuie sur les sources du wallet local, qui contiennent la palette exacte. Si la capture officielle doit être comparée ultérieurement, elle devra être déposée sur le serveur.

2. **États volontairement fermés.**  
   L’explorateur affiche toujours des états vides et l’API publique reste non connectée. Les téléchargements restent désactivés. Ce sont des états réels, pas des défauts visuels.

3. **Données non inventées.**  
   Aucune statistique, aucun bloc, aucune transaction, aucun binaire et aucune date non confirmée n’ont été ajoutés.

4. **Audit automatisé.**  
   axe-core couvre les règles automatisables WCAG 2.0/2.1 A et AA testées ; il ne remplace pas un audit manuel complet avec technologies d’assistance. Les vérifications complémentaires (focus, textes, états) ont été faites manuellement.

5. **Cache.**  
   L’image Open Graph et le favicon sont générés par le build ; un cache navigateur ou CDN peut conserver temporairement l’ancienne version. Aucun déploiement n’a été effectué.

6. **Poids des preuves.**  
   Le dossier `preuves-identite-visuelle/` représente environ 16 Mo de captures PNG. Il peut être exclu du dépôt ou compressé si nécessaire.

---

## 11. Garanties de non-régression

- Aucune route supprimée.
- Aucun guide supprimé : les 6 guides sont présents.
- Aucune actualité supprimée : les 3 articles sont présents.
- Aucun changement de contenu métier.
- Aucune connexion artificielle de l’explorateur.
- Aucune donnée blockchain, statistique ou téléchargement inventé.
- Aucune dépendance ajoutée à `package.json`.
- Le moteur des wallets n’a pas été modifié.
- Le dépôt `BI3LYX-WORK` n’a pas été modifié.
- Les en-têtes de sécurité existants sont conservés.
- L’API `/api/status` répond toujours avec les états réels.
- Le flux RSS, le sitemap, le robots.txt et le manifeste restent disponibles.

---

## 12. Confirmation de non-déploiement

**Aucun déploiement n’a été effectué.**  
**Aucune modification DNS n’a été effectuée.**  
**Aucune modification de configuration serveur n’a été effectuée.**  
**Aucun commit Git n’a été créé** — le dossier n’est pas un dépôt Git versionné.

Le serveur standalone a uniquement été redémarré localement sur `http://localhost:3000` pour exécuter les tests et produire les captures. Il n’a pas été exposé publiquement.

---

## 13. Conclusion

Le site BI3LYX dispose désormais d’une identité visuelle unifiée, lumineuse et premium, alignée sur le wallet :

- palette officielle unique et centralisée ;
- fonds blanc cassé, cartes blanches, titres vert profond ;
- boutons émeraude, accents menthe, or doux réservé aux détails ;
- composants, tableaux, formulaires, badges, icônes et illustrations cohérents ;
- navigation desktop et mobile harmonisée ;
- responsive vérifié de 320 à 1920 px ;
- accessibilité contrôlée par axe-core et `prefers-reduced-motion` respecté ;
- fonctionnalités, routes, contenus et états réels préservés.

**Chemin absolu du rapport :**

`/home/khaled/BI3LYX-WEBSITE/RAPPORT-HARMONISATION-IDENTITE-VISUELLE-BI3LYX.md`
