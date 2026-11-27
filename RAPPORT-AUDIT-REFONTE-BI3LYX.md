# BI3LYX — Audit du travail réel et proposition de refonte

**Projet audité :** `/home/khaled/BI3LYX-WEBSITE`
**Objet :** vérifier ce qui a réellement été fait lors de la mission d'harmonisation visuelle du 12 novembre 2026, mesurer l'écart visuel produit, puis proposer une refonte structurelle.
**Nature de l'intervention :** audit en lecture seule. Aucun code, aucun style, aucune configuration, aucune route n'a été modifié. Seul ce rapport a été créé.
**Date de l'audit :** 12 novembre 2026.
**Statut :** en attente de validation explicite avant toute modification.

---

## 0. Verdict en une page

La mission du 12 novembre a bien été exécutée, mais elle a produit **un changement de palette, pas une refonte**.

| Question | Réponse courte |
|---|---|
| Dépôt Git ? | **Non.** Aucun `.git`, aucun historique, aucun retour arrière possible. |
| Fichiers touchés ? | **14 fichiers** de code/ressources, tous entre 12:05 et 12:24. |
| Pages modifiées ? | **Aucune.** Les 18 pages et leurs composants de structure ont des horodatages de 09:50–10:38, antérieurs à la mission. |
| Écart visuel mesuré | **21,7 %** des pixels changent à 1440 px, avec un écart moyen de **6,27/255**. Hauteur de page : **+1 px**. |
| Nature du changement | Couleurs, rayons, ombres, logo, dégradés. **Zéro** changement de composition, de grille, de hiérarchie ou de typographie. |
| Tests annoncés | Réels et conformes : 78 tests, build 25 entrées, 24 routes en 200, axe 0 violation. |
| Maquette de référence | **Absente du serveur**, confirmée par recherche disque. |
| Pourquoi ça ressemble à l'ancien | Parce que la structure HTML, la grille, les sections, les espacements et la typographie sont identiques ; seule la teinte a bougé. |
| Refonte proposée | Direction « **Le Registre** » : éditoriale, gravée, asymétrique, sans cartes systématiques, avec illustrations originales. |

**Conclusion :** le travail annoncé est globalement réel sur le plan technique, mais il ne répond pas à l'attente implicite d'une transformation visuelle perceptible. Le site actuel est propre, accessible et cohérent ; il n'est simplement pas redesigné.

---

## 1. Méthode et limites

### 1.1 Ce qui a été fait pour cet audit

- Inspection du système de fichiers, des horodatages à la seconde et des tailles.
- Recherche de dépôt Git et de sauvegardes (`.git`, `.bak`, `.orig`, `~`).
- Lecture des composants, des pages, des feuilles de style et des rapports précédents.
- Comparaison pixel par pixel des captures avant/après disponibles, via un canvas Chromium.
- Mesure des géométries réelles dans le navigateur (hauteur du héros, sections, titre, boutons).
- Inventaire des preuves visuelles et de leur chaîne de production.
- Analyse statique de la feuille de style : tokens, tailles, rayons, ombres, sélecteurs morts.

### 1.2 Limites honnêtes

1. **Pas de versionnement.** Sans Git ni sauvegarde, il est impossible de produire un diff textuel ligne à ligne. Les conclusions reposent sur les horodatages, les tailles de fichiers, les captures et la lecture du code actuel.
2. **Baseline visuelle partielle.** Il n'existe des captures « avant » que pour l'accueil (1440 et 390) et, hors dossier de preuves, pour le wallet (1440 et 390). Aucune capture « avant » n'existe pour Blockchain, Réseau, Documentation, Actualités et Explorateur.
3. **Pas de maquette de référence.** Le fichier `/home/khaled/Téléchargements/BI3LYX Wallet multiplateforme unifiée.png` n'existe pas ; le dossier `Téléchargements` non plus. La comparaison avec l'intention graphique d'origine est donc impossible.
4. **Mesure pixel.** Le pourcentage de pixels modifiés inclut l'anti-aliasing, les décalages d'un pixel et la recompression. Il surestime légèrement le changement perçu ; il est utilisé comme ordre de grandeur, pas comme vérité absolue.

---

## 2. Analyse Git et fichiers

### 2.1 Aucun dépôt Git

```text
$ git rev-parse --is-inside-work-tree
fatal: not a git repository (or any of the parent directories): .git

$ ls -ld .git
ls: cannot access '.git': No such file or directory
```

Le dossier n'est pas versionné, et le dossier parent ne l'est pas non plus. Il n'existe ni branche, ni commit, ni `git diff`, ni possibilité de restauration.

**Conséquence directe :** toute modification ultérieure est **irréversible sans sauvegarde manuelle préalable**. C'est le premier point à corriger avant la refonte.

### 2.2 Sauvegardes

Aucune sauvegarde de l'ancienne feuille de style n'a été trouvée : la recherche d'une copie contenant l'ancien token `--copper: #c87941` ne renvoie rien. L'ancien CSS n'existe plus nulle part sur le disque.

### 2.3 Chronologie réelle

| Plage horaire | Ce qui s'est passé | Fichiers |
|---|---|---|
| 09:50 – 10:38 | Construction initiale complète du site (mission précédente) | 50 fichiers |
| 10:36 – 10:38 | Captures « avant » : accueil 1440/390, wallet 1440/390, en-têtes | 6 PNG |
| 12:05 – 12:24 | Mission d'harmonisation visuelle | **14 fichiers** |
| 12:20 – 12:22 | Captures « après » et copies « avant » dans le dossier de preuves | 18 PNG |
| 12:23 | Ajustement d'une assertion de test | 1 fichier |
| 12:26 | Rapport d'harmonisation | 1 fichier |

Le point décisif : **tous les fichiers de page, de composant de structure, de données et de test ont un horodatage antérieur à 12:05**, sauf les 14 fichiers listés ci-dessous. Aucune page n'a été recomposée.

### 2.4 Fichiers réellement touchés

| Fichier | Heure | Nature du changement |
|---|---:|---|
| `styles/base.css` | 12:05:52 | Réécriture des tokens, boutons, formulaires, badges, focus |
| `styles/responsive.css` | 12:06:09 | Substitution de couleurs et de surfaces |
| `components/Logo.tsx` | 12:06:48 | Nouveau dessin du mark (tuile + hexagone + pastille) |
| `components/HeroArt.tsx` | 12:06:54 | Substitution de couleurs dans le SVG |
| `components/NetworkDiagram.tsx` | 12:06:59 | Substitution de couleurs dans le SVG |
| `app/icon.svg` | 12:07:08 | Nouveau favicon |
| `app/opengraph-image.tsx` | 12:07:08 | Nouvelle image sociale |
| `app/layout.tsx` | 12:07:10 | `themeColor` uniquement |
| `styles/components.css` | 12:07:38 | Couleurs, rayons, ombres, quelques fonds |
| `styles/explorer.css` | 12:07:47 | Couleurs, rayons, ombres |
| `styles/content.css` | 12:07:56 | Couleurs, rayons, ombres |
| `styles/layout.css` | 12:08:10 puis 12:24:10 | Couleurs, dégradés, focus sombre |
| `app/manifest.ts` | 12:17:58 | `theme_color` et `background_color` |
| `tests/seo.test.ts` | 12:23:35 | Assertion alignée sur les nouvelles couleurs |

Soit **13 fichiers de production + 1 test**.

### 2.5 Fichiers non touchés

- Les 18 pages : `app/page.tsx`, `app/blockchain/page.tsx`, `app/wallet/page.tsx`, `app/explorer/page.tsx`, `app/reseau/page.tsx`, `app/documentation/**`, `app/actualites/**`, `app/telechargements/page.tsx`, `app/not-found.tsx`.
- Tous les composants de structure : `PageHero`, `SiteHeader`, `SiteFooter`, `NewsCard`, `StatusPill`, `ContentBlocks`, `ExplorerLookup`, `RecoveryPhraseCard`, `Callout`, `Icon`.
- Toutes les données éditoriales : `lib/docs.ts`, `lib/news.ts`, `lib/downloads.ts`, `lib/explorer.ts`, `lib/content.ts`, `lib/site.ts`.
- `package.json` et `package-lock.json` (10:38 et 10:04) : **aucune dépendance ajoutée**.
- Le SEO, le sitemap, le flux RSS, l'API, le robots, les tests fonctionnels.

### 2.6 Suppressions

Aucune suppression constatée : l'arborescence contient les 18 pages, les 6 guides, les 3 actualités, les 8 catégories de téléchargement et tous les fichiers listés dans le rapport précédent.

Nuance importante : **sans historique Git, l'absence de suppression est un constat, pas une preuve.** Un fichier supprimé avant la première capture serait indétectable.

### 2.7 Cosmétique ou structurel ?

| Catégorie | Volume | Exemples |
|---|---:|---|
| **Cosmétique pur** | ~95 % du travail | 60+ hex remplacés, 61 `rgba()` réécrits, rayons, ombres, dégradés, `themeColor`, favicon, OG |
| **Semi-structurel** | ~5 % | Nouveau logo (géométrie SVG), dégradés de panneaux, anneau de focus sombre |
| **Structurel** | **0 %** | Aucune section déplacée, ajoutée ou supprimée ; aucune grille modifiée ; aucune échelle typographique retravaillée ; aucun composant recomposé |

La hauteur de page le confirme :

| Page | Avant | Après | Écart |
|---|---:|---:|---:|
| Accueil 1440 | 5 577 px | 5 578 px | **+1 px** |
| Accueil 390 | 9 101 px | 9 102 px | **+1 px** |
| Wallet 1440 | 3 851 px | 3 852 px | **+1 px** |
| Wallet 390 | 6 269 px | 6 270 px | **+1 px** |

Un redesign, même léger, déplace des blocs de dizaines de pixels. Ici, l'écart d'un pixel correspond à un arrondi de bordure ou d'ombre. **La mise en page est inchangée.**

---

## 3. Analyse visuelle

### 3.1 Inventaire des preuves

Dossier : `/home/khaled/BI3LYX-WEBSITE/preuves-identite-visuelle/` — 18 fichiers, 16 Mo.

| Série | Nombre | État |
|---|---:|---|
| Accueil après (320, 390, 768, 1024, 1440, 1920) | 6 | Présent |
| Pages après (wallet, explorateur, docs, actualités, téléchargements, réseau 1440) | 6 | Présent |
| Blockchain 1280, menu mobile 390 | 2 | Présent |
| Explorateur / wallet mobile 390 | 2 | Présent |
| **Avant** (accueil 1440 et 390) | 2 | Présent |
| **Avant wallet** (1440 et 390) | 0 | **Absent du dossier** (existe dans `/tmp/opencode/shots/`) |

**Constat :** la comparaison n'est possible que sur l'accueil et, techniquement, sur le wallet. Les autres pages n'ont pas de baseline. Le dossier de preuves ne permet donc pas de démontrer une transformation sur Blockchain, Réseau, Documentation, Actualités et Explorateur.

### 3.2 Mesure objective de l'écart

Comparaison pixel à pixel, même largeur, recadrage sur la hauteur commune :

| Comparaison | Pixels modifiés | Écart moyen | Interprétation |
|---|---:|---:|---|
| Accueil 1440 avant/après | 21,69 % | 6,27 / 255 | Teinte modifiée, structure identique |
| Accueil 390 avant/après | 26,45 % | 8,60 / 255 | Idem, plus visible sur les aplats |
| Wallet 1440 avant/après | 24,89 % | 6,54 / 255 | Idem |
| Wallet 390 avant/après | 32,52 % | 9,00 / 255 | Idem |

Un écart moyen de 6 à 9 sur 255 correspond à un **décalage de nuance**, pas à un changement de composition. Les zones les plus modifiées sont les aplats sombres et les fonds, pas les blocs.

### 3.3 Accueil desktop : ce qui a changé

En comparant les deux captures 1440 :

| Élément | Avant | Après | Changement perçu |
|---|---|---|---|
| Logo | Hexagone plat, trait menthe | Tuile vert profond arrondie, hexagone menthe, pastille or | **Visible** |
| CTA en-tête | Noir profond | Émeraude | **Visible** |
| Lien de nav actif | Fond vert très pâle | Fond menthe très pâle | Discret |
| Bandeau de statut | Quasi noir | Vert profond | Très discret |
| Titre | Même texte, mêmes 4 lignes, même césure | Identique | **Aucun** |
| Illustration du héros | Même géométrie, même hexagone, mêmes anneaux | Mêmes formes, teintes plus vertes | Discret |
| Bandeau de statuts | Même carte flottante à 4 colonnes | Identique, teintes | **Aucun** |
| Trois piliers | Même grille, mêmes cartes, mêmes icônes | Identique | **Aucun** |
| Section méthode | Même split 2 colonnes, mêmes numéros | Identique | **Aucun** |
| Wallet band | Même panneau sombre, même carte de phrase | Teinte plus verte, liseré or | Discret |
| Aperçu explorateur | Même split, même faux champ de recherche | Identique | **Aucun** |
| Actualités | Même grille de 3 cartes | Identique | **Aucun** |
| Double CTA final | Même duo de panneaux | Identique | **Aucun** |
| Footer | Grille identique, logo réparé | Logo visible, points or | Discret |

**Ce qui n'a pratiquement pas changé :** la composition, le rythme vertical, les ruptures de sections, la position des titres, la largeur des colonnes, le dessin des cartes, le style des icônes, les espacements, les accroches, les CTA.

**Ce qui a réellement changé :** la teinte générale, le logo, la couleur du bouton principal, la couleur des points d'état, et la réparation d'un logo de footer qui était quasi invisible.

### 3.4 Accueil mobile : même constat

Les captures 390 avant/après sont superposables. On retrouve :

- le même ordre de blocs ;
- le même héros de **1 445 px** de haut, soit **1,7 écran** avant le premier contenu utile ;
- les mêmes 3 cartes empilées ;
- le même wallet band avec la carte de récupération en dessous ;
- les mêmes actualités empilées ;
- les mêmes deux panneaux CTA.

La seule différence notable à l'œil nu est le logo et le bouton émeraude.

### 3.5 En-tête

Comparaison rapprochée (recadrage 1440 × 300) :

- **Avant :** marque hexagonale fine, wordmark identique, CTA noir, rail de statut quasi noir.
- **Après :** marque en tuile, CTA émeraude, rail vert profond, lien actif plus teinté.

La structure est strictement identique : même hauteur, mêmes positions, mêmes 7 liens, même emplacement du CTA, même rail à deux lignes.

### 3.6 Pied de page

C'est la zone où le gain est le plus net :

- **Avant :** le logo inversé était presque invisible (seule une pastille menthe apparaissait) — défaut réel corrigé.
- **Après :** tuile lisible, hexagone, pastille or.
- Les points d'état passent du cuivre à l'or doux.
- Le reste — 4 colonnes, encart sécurité, mentions — est inchangé, y compris les espacements.

### 3.7 Pages secondaires

Faute de captures « avant », voici l'analyse de l'état actuel, qui suffit à établir le diagnostic de monotonie.

| Page | Structure observée | Hauteur 1440 |
|---|---|---:|
| Blockchain | Héros standard + 3 cartes + split réseau + 3 cartes consensus + timeline + tableau | 5 120 px (1280) |
| Wallet | Héros standard + alerte + split + 3 plateformes + panneau sombre + liste | 3 852 px |
| Explorateur | Héros standard + 4 cartes de service + recherche + 3 sections de panneaux vides | 4 040 px |
| Réseau | Héros standard + dashboard sombre + 3 cartes + 3 étapes + tableau | 3 994 px |
| Documentation | Héros standard + barre d'intro + 2 catégories de cartes | 3 440 px |
| Actualités | Héros standard + une + 3 cartes + sidebar | 2 012 px |
| Téléchargements | Héros standard + alerte + vérification + 2 catégories + panneau release + CTA | 4 318 px |

**Constat transversal :** les 9 pages de routes utilisent le même composant `PageHero`, avec le même fond dégradé, la même grille, le même fil d'Ariane, la même pastille, le même titre à accent émeraude, le même bouton. Passer de Blockchain à Réseau ne produit aucune rupture d'identité — ni aucune surprise.

### 3.8 Éléments identiques d'une page à l'autre

- Hauteur et dessin du héros.
- Position du fil d'Ariane, de la pastille, du H1 et du lead.
- Style des cartes blanches à bordure fine.
- Style des icônes dans des tuiles colorées.
- Alternance blanc / vert très clair toutes les deux sections.
- Espacement vertical de `clamp(64px, 8vw, 108px)`.
- Boutons à rayon 12 px.
- Tableaux à en-tête pâle.
- Double CTA final.

Le site est **cohérent**, mais cette cohérence est obtenue par **répétition d'un seul modèle**, pas par un système visuel riche.

---

## 4. Bilan de la mission précédente

### 4.1 Tâches réellement réalisées

| Tâche | Preuve |
|---|---|
| Palette officielle déclarée en variables | `styles/base.css`, `:root` |
| Substitution des anciennes couleurs | 60+ hex et 61 `rgba()` remplacés dans 5 feuilles |
| Boutons alignés sur le wallet (rayon 12, émeraude) | `.btn`, `.btn-brand` |
| Formulaires avec focus émeraude | `.form-control:focus` |
| Nouveau logo | `components/Logo.tsx` |
| Favicon et image Open Graph | `app/icon.svg`, `app/opengraph-image.tsx` |
| Manifeste et `themeColor` | `app/manifest.ts`, `app/layout.tsx` |
| Répération du logo de footer | Visible sur la capture après |
| Focus visible sur fond sombre | `.status-rail :focus-visible`, etc. |
| TypeScript, ESLint, tests, build | Exécutés réellement, résultats conformes |
| 24 routes en 200, 1 en 404 | Vérifié |
| Responsive 8 largeurs, 0 débordement | Vérifié |
| axe-core, 0 violation sur 17 routes × 2 largeurs | Vérifié |
| `prefers-reduced-motion` | Vérifié (0,00001 s, scroll auto) |
| Boutons de téléchargement désactivés | 8 boutons, 0 lien actif |
| Absence de déploiement et de commit | Confirmé (et inévitable : pas de Git) |

### 4.2 Tâches partiellement réalisées

| Annonce | Réalité |
|---|---|
| « Palette centralisée » | Les 5 couleurs de marque sont bien dans `:root`, mais **53 hex distincts** et **88 `rgba()`** restent codés en dur hors `:root`. Ce n'est pas une source de vérité unique. |
| « Cartes 18–22 px » | Faux en pratique : **18 valeurs de rayon** coexistent, de 4 px à 50 %, dont 20/22/24/26 px. |
| « Ombres douces façon wallet » | Oui, mais **12 variantes** d'ombre, dont certaines en syntaxe legacy `rgba(8, 44, 41, 0.1)`. |
| « Harmonisation de toutes les pages » | Toutes les pages ont changé de teinte, aucune n'a changé de structure. |
| « Illustrations harmonisées » | Oui, par substitution de couleurs. Aucune illustration nouvelle. |

### 4.3 Tâches annoncées mais non effectuées

À la décharge de la mission précédente, ces points n'étaient pas dans son périmètre explicite — mais ils sont absents du résultat :

- Aucune recomposition de la page d'accueil.
- Aucune nouvelle hiérarchie visuelle.
- Aucune refonte des sections ou des cartes.
- Aucune illustration originale.
- Aucune modernisation de la navigation ou du footer au-delà de la teinte.
- Aucune échelle typographique.
- Aucune échelle d'espacement.
- Aucune réduction du nombre de composants répétés.
- Aucune suppression de CSS mort (3 classes, 3 tokens).

### 4.4 Ce qui n'a pas été fait, et qui était impossible

- **Comparer à la maquette de référence** : le fichier n'existe pas.
- **Produire un diff** : il n'y a pas de Git.
- **Prouver l'absence de suppression** : pas d'historique.

### 4.5 Pourquoi le résultat visuel reste proche de l'ancien site

Six causes, par ordre d'impact.

1. **Le DOM n'a pas bougé.** Les 18 pages et tous les composants de structure sont inchangés. La refonte a agi sur la couche de peinture, pas sur la charpente.
2. **La grille n'a pas bougé.** Même conteneur 1240 px, mêmes splits 2 colonnes, mêmes grilles de 3, mêmes hauteurs de section.
3. **La typographie n'a pas bougé.** Même Space Grotesk, mêmes 59 tailles, même H1 à 89,28 px, même interlignage 0,97.
4. **Les espacements n'a pas bougé.** `clamp(64px, 8vw, 108px)` partout ; 61 paddings et 32 gaps distincts, sans échelle.
5. **Le changement de palette est optiquement faible.** On passe d'un vert pin sombre à un vert profond plus sombre, d'un cuivre chaud à un or doux, d'un papier chaud à un papier froid. Ce sont des variations de nuance, pas des contrastes de composition.
6. **Les composants répétés n'ont pas été remplacés.** Chaque section reste « eyebrow + titre + lead + cartes » : le cerveau reconnaît immédiatement le même gabarit, quel que soit le logo.

Autrement dit : la mission a changé l'**encre**, pas la **mise en page**.

### 4.6 Pourquoi la maquette de référence du wallet était absente

Vérifications effectuées :

```text
$ ls -d /home/khaled/Téléchargements
ls: cannot access '/home/khaled/Téléchargements': No such file or directory

$ ls -d /home/khaled/Downloads
ls: cannot access '/home/khaled/Downloads': No such file or directory

$ find /home/khaled -maxdepth 4 -iname "*BI3LYX*Wallet*"
… uniquement des fichiers Markdown du chantier wallet
```

Trois explications possibles, non départageables :

1. le fichier n'a jamais été déposé sur ce serveur ;
2. il a été supprimé (aucune corbeille ni sauvegarde retrouvée) ;
3. il se trouve sur un autre poste ou dans un stockage non monté.

Le nom « multiplateforme unifiée » suggère une capture d'écran du wallet, pas un fichier de design. Elle n'existe nulle part sur le disque.

**Conséquence :** la seule référence disponible était le code réel du wallet (`BI3LYX-WORK/.../wallet-ui/styles.css`), qui contient bien les cinq couleurs. La palette est donc exacte ; l'intention graphique, elle, n'a jamais été vue.

### 4.7 Écarts entre le rapport précédent et le code

| Affirmation du rapport | Vérification |
|---|---|
| « Refonte complète de `base.css` » | Vrai : fichier réécrit |
| « Harmonisation de `layout.css`… » | Vrai au sens colorimétrique ; faux au sens compositionnel |
| « Palette centralisée » | Partiel : 53 hex hors `:root` |
| « Cartes 18–22 px » | Faux : 18 rayons distincts de 4 à 50 % |
| « Le logo a été redessiné » | Vrai |
| « 78 tests passent » | Vrai |
| « 25 entrées de build » | Vrai |
| « 0 violation axe » | Vrai |
| « 0 débordement sur 144 mesures » | Vrai |
| « Aucune capture de référence » | Vrai, confirmé |

Le rapport n'a pas menti sur les tests. Il a **surévalué la portée du travail visuel** en décrivant comme « harmonisation » ce qui était une substitution de couleurs.

---

## 5. Diagnostic de conception, chiffré

| # | Constat | Mesure |
|---|---|---|
| 1 | Le héros mange l'écran | 966 px à 1440 ; 1 445 px à 390, soit 1,7 écran |
| 2 | La page d'accueil est longue | 5 578 px à 1440 ; 9 102 px à 390 |
| 3 | La page est un empilement de bandeaux | 7 sections de 426 à 966 px, alternance blanc/vert |
| 4 | Un seul gabarit de héros pour 9 pages | `PageHero` utilisé partout |
| 5 | Les cartes sont le seul vocabulaire | 8 cartes sur l'accueil, 3 à 4 sur chaque page |
| 6 | L'échelle typographique n'existe pas | **59 tailles** distinctes |
| 7 | L'échelle d'espacement n'existe pas | **61 paddings**, **32 gaps** |
| 8 | Les rayons sont décoratifs | **18 valeurs** de 4 px à 50 % |
| 9 | Les ombres sont décoratives | **12 variantes**, styles mélangés |
| 10 | La palette n'est pas centralisée | **53 hex** hors `:root`, **88 `rgba()`** |
| 11 | Le CSS est accumulatif | 5 144 lignes, 2 535 déclarations, 338 classes |
| 12 | Du code est mort | 3 classes jamais rendues (`editorial-note`, `footer-cta`, `section-heading--center`), 3 tokens (`--radius-sm`, `--shadow-soft`, `--tint-2`) |
| 13 | La navigation est saturée | 7 liens + CTA + rail de statut sur 2 niveaux |
| 14 | L'illustration est générique | 2 SVG, même langage « anneaux + hexagone + nœuds » |
| 15 | Les icônes sont standard | 30 icônes au trait, sans signature BI3LYX |
| 16 | L'identité repose sur la couleur | Retirez la teinte, il ne reste aucun signe distinctif |

**Lecture synthétique :** le site n'a pas un problème de goût, il a un problème de **système**. Les décisions sont prises composant par composant, ce qui produit un ensemble propre mais sans relief, et impossible à faire évoluer proprement.

---

## 6. Proposition de refonte

> **Aucun élément de cette section n'est implémenté.** Elle est soumise à validation.

### 6.1 Intention : « Le Registre »

Le positionnement de BI3LYX n'est pas celui d'une néobanque ni d'une ICO. C'est celui d'un projet qui **documente, prouve et nomme ses états**. Le site doit ressembler à ce qu'il dit : un registre technique haut de gamme, pas une page marketing.

**Références de langage** (esprit, pas copie) : registre cadastral, gravure technique, rapport d'archive, spécimen typographique, planche d'anatomie. Papier, filets, numéros d'index, marges, sceaux.

**Formule :** *un grand livre imprimé, éclairé par une seule lampe émeraude.*

**Ce que cela change concrètement :**

- la **typographie** devient l'illustration principale ;
- les **filets** remplacent les ombres ;
- les **index et numéros** structurent la lecture ;
- le **vide** est utilisé comme matériau, pas comme reste ;
- l'**or** devient un sceau rare, pas une décoration ;
- une **seule** section sombre par page.

### 6.2 Six principes directeurs

1. **Une idée par bande.** Chaque section a une thèse, un titre court, une preuve. Pas de section « fourre-tout ».
2. **Asymétrie systématique.** Fini le split 50/50 répété : 7/5, 8/4, 4/8, avec alternance gauche/droite.
3. **Le filet plutôt que l'ombre.** Surfaces statiques sans élévation ; l'ombre ne signale que l'interactivité.
4. **Une seule zone sombre.** Le wallet. Tout le reste respire sur papier.
5. **L'or est un sceau.** Trois occurrences maximum par page : un filet, un point d'état, un détail de gravure.
6. **La vérité est un motif graphique.** Les états « en préparation » deviennent un langage visuel assumé, pas une gêne.

### 6.3 Nouveaux tokens

À créer dans `styles/tokens.css` (nouveau fichier), source de vérité unique.

**Couleurs** — palette officielle conservée, aucune nouvelle teinte de marque :

```css
:root {
  /* Palette officielle — inchangée */
  --green-deep: #082c29;
  --emerald:    #087f68;
  --mint:       #a5e6d4;
  --paper:      #f5f7f4;
  --gold:       #c9a66b;

  /* Rôles, dérivés uniquement */
  --ink:        var(--green-deep);
  --body:       #3f5a54;
  --muted:      #647a74;
  --line:       #e2eae5;
  --line-strong:#cfdcd5;
  --surface:    #ffffff;
  --gold-deep:  #7c6132;
  --danger:     #a43e35;
}
```

**Échelle typographique — 7 pas, contre 59 tailles :**

| Token | Valeur | Usage |
|---|---|---|
| `--fs-display` | `clamp(2.75rem, 6vw, 5.5rem)` | H1 |
| `--fs-h2` | `clamp(1.9rem, 3.2vw, 2.9rem)` | titres de section |
| `--fs-h3` | `1.375rem` | titres de bloc |
| `--fs-lead` | `1.0625rem` | chapô |
| `--fs-body` | `1rem` | texte |
| `--fs-small` | `0.875rem` | légendes |
| `--fs-micro` | `0.75rem` | index, étiquettes |

**Échelle d'espacement — 8 pas :** `4, 8, 12, 16, 24, 32, 48, 64, 96, 128`.
**Rayons — 3 valeurs :** `0` (surfaces), `12px` (boutons/champs), `999px` (pastilles).
**Élévation — 2 niveaux :** `none`, et `0 8px 24px rgb(8 44 41 / 6%)` au survol uniquement.
**Grille :** 12 colonnes, 1240 px, gouttière 24 px (16 px mobile).

**Objectif mesurable :** zéro hex en dur hors `tokens.css`, zéro `rgba()` hors tokens.

### 6.4 Nouvelle page d'accueil

**Cible de hauteur :** ≤ 4 300 px à 1440 (contre 5 578), ≤ 6 800 px à 390 (contre 9 102). Soit environ **−23 %** de longueur.

**Wireframe desktop :**

```text
┌──────────────────────────────────────────────────────────────────────┐
│ BI3LYX      Écosystème  Explorateur  Documentation  Actualités       │
│                                            ● En ligne   [Télécharger]│
└──────────────────────────────────────────────────────────────────────┘
│                                                                      │
│  01 / MANIFESTE                          ┌──────────────────────┐    │
│                                          │                      │    │
│  Une monnaie                             │      SCEAU BI3       │    │
│  qui se documente.                       │   (gravure originale)│    │
│                                          │                      │    │
│  Chapô de 2 lignes maximum.              │                      │    │
│                                          │                      │    │
│  [Lire la documentation]  [Voir l'état]  └──────────────────────┘    │
│                                                                      │
│  ──────────────  ──────────────  ──────────────                     │
│  Aucune clé      Site indépendant  Aucune donnée                     │
├──────────────────────────────────────────────────────────────────────┤
│  ● Site en ligne   ● Explorateur en préparation   ● Wallet en val.   │
│  ─────────────────────────────────────────────────────────────────   │
├──────────────────────────────────────────────────────────────────────┤
│  02 / SOCLE                                                          │
│  Le socle.                    │  01  Monnaie        BI3      →       │
│                               │  02  Réseau         en doc.  →       │
│  Une phrase de cadrage.       │  03  Portefeuille   en val.  →       │
├──────────────────────────────────────────────────────────────────────┤
│  03 / MÉTHODE                                                        │
│                               │  Publier moins, publier juste.       │
│  Note de marge                │  ─────────────────────────────       │
│  « Règle éditoriale »         │  01 Aucune donnée inventée           │
│                               │  02 Séparation stricte               │
│                               │  03 Validation avant diffusion       │
├──────────────────────────────────────────────────────────────────────┤
│ ██████████████████  SEULE BANDE SOMBRE  ███████████████████████████ │
│  04 / PORTEFEUILLE                                                   │
│  ┌────────────────┐   Vos clés ne quittent jamais l'appareil.       │
│  │  PORTEFEUILLE  │   Trois garanties, en liste gravée.              │
│  │  EN COUPE      │   [Découvrir le wallet]                          │
│  └────────────────┘                                                  │
├──────────────────────────────────────────────────────────────────────┤
│  05 / EXPLORATEUR                                                    │
│  L'interface est prête.       │  ┌──────────────────────────────┐   │
│  Les données ne le sont pas.  │  │ BLOCS        —  en attente    │   │
│                               │  │ TRANSACTIONS —  en attente    │   │
│                               │  │ HAUTEUR      —  —             │   │
│                               │  └──────────────────────────────┘   │
├──────────────────────────────────────────────────────────────────────┤
│  06 / JOURNAL                                                        │
│  12 NOV 2026  │ Le site officiel BI3LYX est en ligne        →       │
│  12 NOV 2026  │ Explorateur public : l'interface est prête  →       │
│  12 NOV 2026  │ Wallet BI3LYX : la validation avant diffusion →     │
├──────────────────────────────────────────────────────────────────────┤
│  07 / BIBLIOTHÈQUE                                                   │
│  Six guides. Un seul niveau d'exigence.                              │
│  01 Présentation   02 Réseau   03 Nœud   04 Wallet   05 API   06 Dev │
├──────────────────────────────────────────────────────────────────────┤
│  BI3LYX  (mot-symbole géant, 8 % d'opacité)                          │
│  Comprendre avant d'utiliser.                    [Documentation]     │
│  Aucun binaire avant validation.                 [Téléchargements]   │
└──────────────────────────────────────────────────────────────────────┘
```

**Ce qui disparaît :**

- le bandeau de statut à deux niveaux (fusionné dans le héros et le footer) ;
- la carte flottante « état des services » (remplacée par un registre à filets) ;
- les trois cartes « piliers » (remplacées par trois lignes d'index) ;
- le double panneau CTA final (fusionné en un bandeau éditorial) ;
- la répétition « eyebrow + titre + lead » sur chaque section.

**Ce qui apparaît :**

- un index de section numéroté, filet or à gauche ;
- un registre d'états horizontal, lisible comme un tableau ;
- une illustration-sceau originale ;
- une chronologie éditoriale pour les actualités ;
- un index de bibliothèque compact ;
- une seule bande sombre, réservée au wallet.

**Détail des sections :**

| # | Section | Rôle | Composant principal | Hauteur cible 1440 |
|---|---|---|---:|---:|
| 01 | Manifeste | Dire qui est BI3LYX en 2 lignes | `HeroRegistry` + `Seal` | 620 |
| — | Registre d'états | Prouver la transparence | `StatusLedger` | 96 |
| 02 | Socle | Trois briques, en index | `IndexRows` | 420 |
| 03 | Méthode | Trois engagements | `EditorialSplit` + `RuleList` | 520 |
| 04 | Portefeuille | Produit, sécurité | `DarkSpread` + `WalletCutaway` | 620 |
| 05 | Explorateur | Interface prête, données absentes | `LedgerSheet` | 520 |
| 06 | Journal | Annonces datées | `Timeline` | 420 |
| 07 | Bibliothèque | Six guides | `LibraryIndex` | 380 |
| 08 | Conclusion | Deux portes | `EndPlate` | 300 |

**Hiérarchie visuelle cible :**

- H1 : 2 lignes maximum à 1440, 3 maximum à 390.
- Un seul H1 par page, visible dans le premier écran.
- H2 : 6 maximum sur l'accueil (contre 7 aujourd'hui, mais surtout des H2 de tailles différentes).
- Aucune section ne dépasse 700 px de haut à 1440.
- Le premier contenu utile (section 02) doit être visible avant 900 px de scroll.

### 6.5 Nouveau système de surfaces

| Ancien | Nouveau | Règle |
|---|---|---|
| Carte blanche + ombre + rayon 20 | **Feuille** : blanc, filet 1 px, rayon 0, aucune ombre | Surfaces statiques |
| Carte survolée + ombre | **Feuille interactive** : filet émeraude + ombre légère | Liens, cartes cliquables |
| Panneau sombre arrondi 26 px | **Bande pleine largeur**, rayon 0, filet or intérieur | Une par page |
| Tuile d'icône colorée | **Icône nue** + index numéroté | Suppression des pastilles |
| Badge pilule partout | **Mention typographique** `EN PRÉPARATION` en micro | Badges réservés aux états |
| Tableau à en-tête pâle | **Registre** : filets horizontaux, colonnes alignées, chiffres tabulaires | Explorateur, réseau, caractéristiques |

Objectif : **réduire de moitié** le nombre de cartes visibles sur l'accueil (8 → 4 surfaces maximum, dont 2 interactives).

### 6.6 Illustrations originales

Cinq pièces, toutes en SVG inline, même famille graphique : trait 1,25 px, menthe sur vert profond, hachures fines, un seul accent or.

1. **Sceau BI3** — héros et image Open Graph.
   Disque gravé, anneaux concentriques, guillochage déterministe, hexagone central, trois repères orbitaux (monnaie, réseau, portefeuille). Aucune donnée, aucun chiffre. Rotation lente de 24 s, désactivée en `prefers-reduced-motion`.

2. **Coupe du grand livre** — page Blockchain.
   Trois strates isométriques empilées, annotées `BLOC`, `TRANSACTION`, `PREUVE`. Aucune valeur numérique. Remplace le schéma générique actuel.

3. **Portefeuille en coupe** — page Wallet et accueil.
   Profil de boîtier, chambre de clé, cloison locale, sceau de validation. Montre visuellement « la clé ne sort pas ». Ne contient aucune phrase de récupération factice.

4. **Constellation de pairs** — page Réseau.
   Neuf nœuds, topologie asymétrique, arcs de propagation en pointillés, un nœud doré marquant l'observateur. Aucun compteur de pairs.

5. **Sceau de validation** — page Téléchargements.
   Cachet circulaire, mention `EN ATTENTE DE VALIDATION`, utilisé comme filigrane des lignes désactivées.

**Jeu d'icônes :** 8 icônes maison (monnaie, registre, clé, nœud, boussole, livre, téléchargement, sceau), grille 24 px, trait 1,5 px, terminaisons droites, un point menthe de 2 px. Les 30 icônes actuelles restent disponibles pour les cas secondaires.

### 6.7 Navigation modernisée

**Desktop :**

- hauteur 72 px (contre 34 + 72 aujourd'hui) ;
- fond papier, filet bas 1 px, flou au scroll seulement ;
- logo à gauche, 5 entrées + un menu « Écosystème » (Blockchain, Réseau, Wallet) ;
- état `● En ligne` en micro à droite, puis CTA `Téléchargements` ;
- lien actif : soulignement émeraude 2 px, plus de fond pilule.

**Mobile :**

- bouton 44 × 44 ;
- panneau plein écran, fond papier ;
- lignes de 56 px, index `01…06`, chevron à droite ;
- registre d'états en pied de panneau ;
- fermeture par `Échap`, bouton explicite, focus piégé.

**Décision requise :** regrouper ou non les 7 liens actuels. Le regroupement améliore la lisibilité mais change les libellés visibles. Les routes, elles, restent identiques.

### 6.8 Footer modernisé

- fond vert profond, filet or 1 px en haut ;
- 4 colonnes + une colonne « État des services » ;
- mot-symbole `BI3LYX` en 180 px, opacité 8 %, en filigrane ;
- l'encart sécurité devient une **ligne éditoriale** avec filet, sans carte arrondie ;
- mentions légales sur une seule ligne, chiffres tabulaires ;
- un seul niveau de liens, pas de doublon avec le header.

### 6.9 Pages secondaires

Chaque page garde son contenu et ses routes, mais reçoit un **traitement de héros différencié** :

| Page | Traitement du héros | Élément signature |
|---|---|---|
| Blockchain | Titre à gauche, coupe du grand livre à droite | Strates |
| Wallet | Héros papier court, produit en bande sombre immédiatement après | Portefeuille en coupe |
| Explorateur | Héros compact, registre visible dès le premier écran | Table |
| Réseau | Titre large, constellation en fond | Constellation |
| Documentation | Héros sans illustration, index de catégories | Index |
| Actualités | Héros court, une de journal | Chronologie |
| Téléchargements | Héros court, sceau de validation | Sceau |

Objectif : **sept traitements différenciés**, regroupables en cinq familles visuelles, au lieu d'un seul héros répété neuf fois.

### 6.10 Responsive

| Palier | Grille | Héros | Navigation | Cas particulier |
|---|---|---|---|---|
| 320–479 | 1 col, gouttière 16 | 560–620 px | panneau plein écran | index horizontal scroll-snap |
| 480–767 | 1 col, gouttière 20 | 600–640 px | panneau | chiffres tabulaires |
| 768–1023 | 8/4 | 620 px | menu condensé | tableaux en scroll horizontal |
| 1024–1279 | 12 col, 7/5 | 660 px | navigation complète | — |
| ≥ 1280 | 12 col, 1240 max | 620–700 px | complète | marges éditoriales |

**Contraintes :** aucun débordement horizontal à 320, 375, 390, 768, 1024, 1280, 1440, 1920 ; cibles tactiles ≥ 44 px ; aucune information portée par la couleur seule.

### 6.11 Mouvement et accessibilité

- Apparition : opacité + translation 8 px, 200 ms, décalage 40 ms, **premier écran seulement**.
- Sceau : rotation 24 s, pause au survol, arrêt en `prefers-reduced-motion`.
- Aucune animation en boucle sur le reste.
- Focus : anneau 2 px émeraude, offset 2 px ; menthe sur fond sombre.
- Contrastes : texte ≥ 4,5:1, grand texte ≥ 3:1. L'or n'est jamais utilisé pour du texte courant sur papier.
- `prefers-reduced-motion` : transitions à 0,01 ms, scroll auto.

---

## 7. Plan d'exécution proposé

### Phase 0 — Sécuriser (obligatoire, avant tout)

1. Initialiser un dépôt Git local et faire un commit de référence.
2. Créer une archive `BI3LYX-WEBSITE-backup-20261112.tar.gz` hors du dossier.
3. Produire une baseline visuelle complète : 18 routes × 3 largeurs, avant modification.
4. Documenter les 3 classes et 3 tokens morts à supprimer.

**Livrable :** point de restauration + baseline. **Durée :** 0,5 jour.

### Phase 1 — Tokens et fondations

- Créer `styles/tokens.css`.
- Réécrire `styles/base.css` sur les nouvelles échelles.
- Supprimer les tokens et classes morts.
- Interdire les hex hors tokens (règle de revue).

**Livrable :** système de design documenté. **Durée :** 1 jour.

### Phase 2 — Primitives

- `Surface`, `SectionRule`, `IndexNumber`, `StatusLedger`, `LedgerRow`, `EditorialSplit`, `Timeline`, `EndPlate`.
- Remplacer progressivement `.card-grid`, `.pillar-card`, `.cta-panel`, `.info-card`.

**Livrable :** bibliothèque de 8 primitives. **Durée :** 1,5 jour.

### Phase 3 — Accueil

- Recomposer `app/page.tsx` selon le wireframe.
- Créer `styles/home.css`.
- Brancher le sceau et le portefeuille en coupe.

**Livrable :** nouvelle page d'accueil. **Durée :** 2 jours.

### Phase 4 — Pages secondaires

- Différencier les héros (§6.9).
- Convertir les cartes en feuilles ou en lignes d'index.
- Unifier les registres et les tableaux.

**Livrable :** 7 pages alignées. **Durée :** 2,5 jours.

### Phase 5 — Navigation et footer

- Header 72 px, soulignement actif, menu mobile plein écran.
- Footer éditorial avec filigrane.
- Vérifier `aria-expanded`, `Échap`, focus.

**Livrable :** chrome du site. **Durée :** 1 jour.

### Phase 6 — Illustrations

- 5 SVG originaux + 8 icônes.
- Optimisation (≤ 8 Ko par SVG), `aria-hidden` ou titres alternatifs selon usage.
- Déclinaison Open Graph et favicon.

**Livrable :** programme graphique. **Durée :** 2 jours.

### Phase 7 — Validation

- `typecheck`, `lint`, `test`, `build`.
- 8 largeurs × 18 routes : débordements.
- axe-core sur 17 routes × 2 largeurs.
- Captures avant/après complètes.
- Mesure des cibles : hauteur de page, nombre de tailles, de rayons, de hex hors tokens.
- Audit Lighthouse (LCP, CLS, poids CSS).

**Livrable :** rapport de validation. **Durée :** 1 jour.

**Total indicatif :** 11 jours ouvrés. Aucune dépendance nouvelle.

### Critères d'acceptation

| Critère | Cible |
|---|---|
| Hauteur accueil 1440 | ≤ 4 300 px |
| Hauteur accueil 390 | ≤ 6 800 px |
| Hauteur héros 390 | ≤ 640 px |
| Tailles de police distinctes | ≤ 8 |
| Rayons distincts | ≤ 4 |
| Hex hors `tokens.css` | 0 |
| Débordement horizontal | 0 sur 8 largeurs |
| Violations axe | 0 |
| Tests | 78/78 + nouveaux tests |
| Routes | 24 × 200, 1 × 404 |
| Dépendances ajoutées | 0 |
| CLS | < 0,05 |
| LCP mobile | < 2,5 s |

---

## 8. Risques et arbitrages

| Risque | Impact | Parade |
|---|---|---|
| Sur-design | Perte de la sobriété institutionnelle | Garder une seule bande sombre, un seul or par section |
| Régression SEO | Perte de trafic | Routes, titres, métadonnées et contenus inchangés |
| Accessibilité | Contraste insuffisant sur les nouvelles surfaces | Audit axe à chaque phase, focus testé |
| Perte de contenu | Promesse non tenue | Aucune suppression de texte, seulement recomposition |
| Illisibilité mobile | Nouvelle grille trop dense | Test 320 px en priorité, une colonne stricte |
| Dérive du périmètre | Refonte infinie | Critères d'acceptation chiffrés ci-dessus |
| Absence de retour arrière | Perte irréversible | Git + archive avant phase 1 |

**Arbitrages à trancher avec vous :**

1. **Regrouper la navigation** en 5 entrées + menu, ou conserver les 7 liens ?
2. **Supprimer le bandeau de statut supérieur** et le fusionner dans le héros ?
3. **Garder une seule bande sombre** (wallet) ou en autoriser deux ?
4. **Conserver Space Grotesk** ou passer à une display plus éditoriale (ex. serif de labeur) pour le H1 ?
5. **Angliciser certains libellés** (`Ledger`, `Proof`) ou tout garder en français ?
6. **Ajouter les illustrations en SVG inline** (poids) ou en fichiers statiques (cache) ?

---

## 9. Ce qui ne doit pas changer

- La palette officielle : `#082C29`, `#087F68`, `#A5E6D4`, `#F5F7F4`, `#C9A66B`.
- Next.js App Router, React, TypeScript, Bootstrap.
- Les 18 pages, les 6 guides, les 3 actualités, les 8 téléchargements.
- Les contenus éditoriaux et les états réels.
- L'absence de données inventées : explorateur vide, téléchargements fermés.
- Le SEO, le sitemap, le RSS, `/api/status`, le robots, le manifeste.
- Les en-têtes de sécurité.
- L'accessibilité : focus visible, contrastes, `prefers-reduced-motion`.
- Le moteur des wallets et `BI3LYX-WORK`.

---

## 10. Preuves disponibles

### 10.1 Captures dans le projet

`preuves-identite-visuelle/` :

- `avant-refonte-1440-accueil.png`, `avant-refonte-390-accueil.png` ;
- `1440-accueil.png`, `1920-accueil.png`, `1024-accueil.png`, `768-accueil.png`, `390-accueil.png`, `320-accueil.png` ;
- `1440-wallet.png`, `390-wallet.png` ;
- `1440-explorateur.png`, `390-explorateur.png` ;
- `1440-documentation.png`, `1440-actualites.png`, `1440-telechargements.png`, `1440-reseau.png` ;
- `1280-blockchain.png`, `390-menu-mobile.png`.

### 10.2 Captures « avant » hors projet

`/tmp/opencode/shots/` :

- `final-1440-home.png`, `final-390-home.png` ;
- `final-1440-wallet.png`, `final-390-wallet.png` ;
- `header-1280.png`, `header-390.png`.

Ces fichiers sont **éphémères** : `/tmp` peut être purgé. Ils devraient être copiés dans le projet avant toute refonte.

### 10.3 Mesures reproductibles

| Mesure | Commande |
|---|---|
| Absence de Git | `git rev-parse --is-inside-work-tree` |
| Fichiers modifiés | `find . -newermt "2026-11-12 12:00" -type f` |
| Tailles de police | `grep -hoE 'font-size: [^;]+' styles/*.css \| sort -u \| wc -l` |
| Rayons | `grep -hoE 'border-radius: [^;]+' styles/*.css \| sort -u` |
| Hex hors `:root` | script Python d'extraction |
| Hauteur de page | Playwright `document.documentElement.scrollHeight` |
| Écart pixel | canvas 2D + `getImageData` |

---

## 11. Conclusion

La mission du 12 novembre n'est pas un mensonge technique : les tests sont réels, les routes répondent, l'accessibilité est bonne, et le site est effectivement plus proche de la palette du wallet qu'avant.

Mais elle n'a pas produit de refonte. Elle a changé l'encre d'un site dont la charpente, la grille, les sections, les cartes, la typographie et les espacements sont restés identiques — au point que la hauteur de page varie d'un seul pixel. C'est pourquoi le résultat « reste proche de l'ancien site » : visuellement, il l'est.

La maquette de référence était absente, et aucun versionnement ne permettait de mesurer ou d'annuler le travail. Ces deux points doivent être corrigés avant la prochaine étape.

La proposition « Le Registre » conserve strictement la palette Émeraude Premium, les contenus, les routes et les états réels, mais change la composition, la hiérarchie, le vocabulaire des surfaces, les illustrations, la navigation et le footer. Elle est chiffrée, testable, et réversible.

**Aucune modification du site n'a été effectuée pendant cet audit. La refonte attend votre validation explicite.**

---

## Annexe A — Inventaire des fichiers de production

```text
app/            17 fichiers de route + layout + sitemap + robots
components/     12 composants
lib/            6 modules de données
styles/         6 feuilles, 5 144 lignes
tests/          6 fichiers, 78 tests
deploy/         2 exemples nginx/systemd
```

## Annexe B — État des tokens

| Token | Défini | Utilisé |
|---|---|---|
| `--radius-sm` | oui | **non** |
| `--shadow-soft` | oui | **non** |
| `--tint-2` | oui | **non** |
| `--sand` | alias de `--paper` | oui |
| `--forest` | oui | oui |
| `--mint-strong` | oui | oui |

Trois noms coexistent pour le fond (`--paper`, `--sand`, `--tint`), ce qui entretient la confusion. La refonte propose un seul `--paper` et un seul `--tint`.

## Annexe C — Chaîne de production des preuves

1. Build de production exécuté à 12:08.
2. Serveur standalone redémarré sur `localhost:3000`.
3. Captures Chromium headless, `viewport` explicite, `deviceScaleFactor: 1`.
4. Accueil, wallet, explorateur, documentation, actualités, téléchargements, réseau : `fullPage: true`.
5. Menu mobile : capture après clic et attente de 350 ms.
6. Copie des captures « avant » depuis `/tmp/opencode/shots/` à 12:22.

**Point de vigilance :** les captures « avant » ont transité par `/tmp`, non versionné. Elles ne constituent pas une archive fiable.
