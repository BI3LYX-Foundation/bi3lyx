# BI3LYX — Rapport d’analyse de la maquette et plan de refonte

**Maquette auditrice :** `/home/khaled/BI3LYX-WEBSITE/BI3LYX _ La blockchain simplifiée.png`
**Dimensions :** 1536 × 1024 px — PNG 8-bit RGB, 1,7 Mo
**Date d’analyse :** 12 novembre 2026
**Périmètre :** analyse visuelle, audit des écarts, plan de refonte.
**Garantie :** aucune modification de code, aucune suppression, aucun déploiement, aucun commit.

---

## 0. Résumé exécutif

### 0.1 Constats mesurés sur la maquette

| Elément | Mesure | Valeur / sens |
|---|---:|---|
| Largeur design | 1536 px | Marges latérales 42 px → container ≈ 1452 px (94,5 %) |
| Hauteur visuelle | 1024 px | Le fold visible dépasse le portrait mobile : le contenu est dense |
| Bandeau de features | 88 px de haut, ≈ 1452 × 88 px de large | Carte blanche arrondie, 6 items |
| Cartes d’action | ≈ 465 px de large, ≈ 200 px de haut, gouttière 26 px | 3 colonnes égales |
| Héros | ≈ 540 px de contenu, badge → plateformes | Bande sombre, 2 colonnes, produit à droite |
| Titre | ≈ 96 px, cap height 70 px, poids extrabold | « BI3LYX », deux tons (blanc / or) |
| Sous-titre | ≈ 28 px, band 32 px | Phrase institutionnelle |
| Lead | ≈ 18 px, lignes à 28 px | Paragraphe de soutien |
| Boutons | ≈ 52 px de haut, rayon 999 px | Or, texte foncé |
| Logo | Wordmark ≈ 40 px, subtitle ≈ 14 px | Monogramme or + « BI3LYX » + « Blockchain & Wallet » |

### 0.2 Verdict sur l’identité

| Token officiel | Mesuré sur la maquette | Statut |
|---|---:|---|
| `--green-deep` `#082C29` | ≈ `#00302B` | **Équivalent** (légèrement plus foncé) |
| `--emerald` `#087F68` | ≈ `#007054` | **Équivalent**, légèrement plus foncé |
| `--mint` `#A5E6D4` | Tint de carte ≈ `#DAF0E8` | **Équivalent** au sens teint |
| `--paper` `#F5F7F4` | ≈ `#F4F8F8` | **Équivalent**, légèrement plus froid |
| `--gold` `#C9A66B` | ≈ `#EDBB55 → #F8D070` | **Écart réel** : l’or maquette est nettement plus clair et plus saturé |

**Conclusion :** l’identité profonde est respectée ; l’or est le seul token qui s’éloigne réellement. Une décision reste à prendre (adopter le or de la maquette vs. dériver un or lumineux depuis `#C9A66B`).

### 0.3 Verdict sur la narration

**La maquette est cohérente avec l’identité Émeraude Premium, mais elle est plus « produit » et plus « dense » que le site actuel.**

Le site actuel : l’identité est bonne, la narration est diffuse (heros de texte + illustration abstraite).
La maquette : la narration est claire, le produit est montré, l’identité est présente.

**En une phrase :** le site BI3LYX actuel a l’identité bien plus que le contenu ; la maquette a le contenu bien plus que l’identité.

---

## 1. Méthodologie et preuve

### 1.1 Prémices

- Fichier : `/home/khaled/BI3LYX-WEBSITE/BI3LYX _ La blockchain simplifiée.png`
- Dimensions : 1536 × 1024 px, PNG 8-bit RGB.
- Analyse par navigateur headless (Chromium) + lecture pixels via canvas 2D (`getImageData`, détection de bandes, modes de couleur).
- Découpage de zones (header, héros, strip, cartes, visuels produit, logo, sceau).
- Calcul de contraste (WCAG) sur les paires mesurées.

### 1.2 Méthodes utilisées (sans modification)

| Mise en œuvre | Résultat |
|---|---|
| Détection de bandes claires (rows) | Strip : y ∈ [636, 759] ; bande blanche basse : y ∈ [990, 1024] |
| Détection de colonnes (gap > 8 px) au niveau des cartes | [42, 507], [533, 994], [1020, 1494] |
| Modes de couleur dominants (4 premiers) | Header/dark : `#003028 → #003830` ; Or : `#EDBB55 → #F8D070` ; Menthe tint : `#DAF0E8` ; Papier : `#F4F8F8` |
| Contrastes calculés | Or/rouge profond : 6,52 (officiel) / 8,44 (maquette). Blanc/émeraude : 4,95 / 6,09. |

### 1.3 Limites

- Pas d’accès à un lecteur d’image : les mesures sont pixeluelles et peuvent être déformées par les dégradés.
- Le fichier est un rendu figé : sans dimensions de texte réelles, les tailles ont été estimées depuis les hauteurs de cap, les lines-passe et les hauteurs de bloc.
- Aucune version précédente n’existe pour ce fichier : il n’y a pas de « avant » sur la maquette.

---

## 2. Analyse détaillée de la maquette

### 2.1 Architecture et grille

| Zone | Plage verticale | Hauteur | Remarque |
|---|---:|---:|---|
| Header | 0 → ~95 | ≈ 96 px | Sombre, transparent, logo + nav + CTA |
| Héros | ~95 → ~620 | ≈ 525 px | Badge, H1, sous-titre, lead, 2 CTA, plateformes |
| Bandeau features | ~636 → ~724 | ≈ 88 px | Carte blanche, rayons, shadow, 6 items |
| Cartes d’action | ~760 → ~960 | ≈ 200 px | 3 colonnes, ~465 px large |
| Fond blanc | ~990 → 1024 | tail | Page très courte |

**Lecture :** la maquette occupe 1024 px pour présenter un header, un héros, une preuve de crédibilité et trois appels à l’action. C’est une proposition de page complète, pas un simple hero.

### 2.2 Palette

- Profond : ≈ `#00302B` (≈ 8,44 de contraste blanc).
- Émeraude : ≈ `#007054`.
- Or : dégradé `#EDBB55 → #F8D070`, point lumineux `#F0C868`.
- Menthe (surface) : ≈ `#DAF0E8`.
- Papier : ≈ `#F4F8F8`.
- Texte sur fond sombre : blanc `#FFFFFF`, secondaire `#9FB4A9` (teinte grise-vert).

### 2.3 Typographie

| Usage | Hauteur mesurée | Estim. taille | Poids |
|---|---:|---:|---:|
| H1 | 70 px | ≈ 96 px | Extrabold (~800) |
| Sous-titre | 32 px | ≈ 28 px | Extra-bold (~800) |
| Lead | ~20 px | ≈ 18 px | Regular (~400) |
| Nav | ~12 px | ≈ 17 px | Semi-bold (~600) |
| Logo wordmark | 38 px | ≈ 40 px | Bold (~700) |
| Logo subtitle | 13 px | ≈ 14 px | Regular |
| Strip title | ~16 px | ≈ 16 px | Bold |
| Strip subtitle | ~12 px | ≈ 14 px | Regular |
| Carte titre | 18 px | ≈ 22 px | Bold |

**Lecture :** le type est lourd, géométrique, sans-serif. L’H1 en 96 px avec poids 800 est le signal graphique dominant ; le sous-titre en 28 px en poids 800 précède le corps.

### 2.4 Header

- Hauteur ≈ 96 px.
- Fond sombre transparent, avec flou/ombre bas.
- Monogramme or (stylisé « B3 », diagonal) + wordmark blanc + subtitle.
- Nav : Accueil (pilule verte active), Blockchain, Wallet, Explorer, Écosystème (dropdown), Ressources (dropdown).
- Sélecteur de langue « FR » + chevron.
- CTA or : « Télécharger Wallet », rayon 999, téléchargeur, texte foncé.
- Filigrane or (vague) sous le header.

### 2.5 Hero

- Fond sombre, ondes organiques, halo.
- Badge : pilule avec contour or, icône cube or, label.
- H1 : « BI3LYX » blanc, « LYX » or — phrase mono-word, poids extrabold.
- Sous-titre : « La blockchain simple, rapide et sécurisée » (accents éventuels en or ?).
- Lead : proposition de découplage.
- CTA primaire or : « Télécharger le Wallet » avec icône download.
- CTA secondaire : contour/émeraude avec cercle play.
- Plateformes : Linux / Windows / Android, séparées par filets verticaux, icônes en or/blanc.

### 2.6 Bandeau de features

- Carte blanche arrondie (≈ 88 px de haut), contenu 6 items.
- Icônes ligne émeraude, 24 px.
- Titres 16 px, sous-titres 14 px.
- Séparateurs verticaux 1 px, couleur `#E2EAE5`-équivalente.

### 2.7 Cartes d’action

- 3 colonnes égales, ~465 × 200 px, rayon ≈ 20 px.
- Cartes sombres (fond ≈ `#00302B`) avec icône or, titre blanc, texte lumineux.
- Carte centrale (mint) avec icône or, titre sombre, texte foncé.
- CTA or en pilule : « Ouvrir l’explorateur → », « Télécharger maintenant ↓ », « Voir la documentation → ».
- Illustrations : cubes isométriques (carte 1), appareils / portefeuille (carte 2), fenêtre de code (carte 3).

### 2.8 Visuels produit

- Laptop : cadre sombre, title bar, sidebar sombre avec logo or, nav, contenu blanc avec bandeau de sync.
- Portefeuille (balance) : carte sombre, sceau or circulaire, libellés « Solde total », valeur, devise.
- Boutons d’action : Envoyer / Recevoir / Échanger / Scan QR.
- Recent transactions.
- Mobile : même langage, sceau or, onglets.

### 2.9 Ce que la maquette ne montre pas

- Footer, hero mobile, état des erreurs, états de chargement, 404, accessibilité.
- Mobile / tablette / desktop.

---

## 3. Comparaison avec le site actuel

### 3.1 Vue d’ensemble des écarts

| Domaine | Site actuel | Maquette | Écart |
|---|---|---|---|
| Narratif | Texte 4 lignes | H1 monobre + sous-titre | **Très fort** |
| Visuel produit | Illustration abstraite seule | Laptop + phone + balance | **Très fort** |
| Section principale | Hero light + strip | Hero sombre + strip + 3 cards | **Fondamental** |
| CTA | Émeraude | Or | **Fondamental** |
| Densité | Léger / aérien | Dense / institutionnel | Fort |
| Type | 89 px / 600 | 96 px / 800 | Modéré |
| Grille | 1240 max, splits 2 col | ≈1452, cards 465, 3 col | Modéré |
| Cartes | Blanches, ombre, 20-22 | Sombres sombres + mint, 20 | Modéré |
| Mobile | Hero 1 445 px | — | À spécifier |

### 3.2 Accueil

| Aspect | Actuel | Maquette | Action |
|---|---|---|---|
| Fond du hero | Papier | Sombre | Remplacer |
| H1 | 4 lignes | 1 ligne + sous-titre | Réécrire la structure |
| Titres des piliers | Cartes blanches | Cartes sombres/mint | Re-design |
| Wallet band | Sombre intermédiaire | Sombre « porte-feuille » | À fusionner |
| Strip | StatusStrip (4) | FeaturesStrip (6) | Adapter |
| Cartes | 8 sur l’accueil | 3 actions | Réduire |
| CTA | Émeraude | Or | Aligner |
| Product visual | Abstract | Laptop/phone | **Créer** |

### 3.3 Header et navigation

| Aspect | Actuel | Maquette | Action |
|---|---|---|---|
| Hauteur | 34 + 72 | ≈ 96 | Fusionner |
| Fond | Papier / sombre rail | Sombre transparent | Adapter |
| Logo | Hexagone + tuile | Monogramme or + lockup | **Redesign** |
| Nav | Texte 7 liens | Icones + dropdowns | **Refondre** |
| Langue | FR uniquement | FR | Hors périmètre |
| CTA | Émeraude « Téléchargements » | Or « Télécharger Wallet » | Aligner |

### 3.4 Pages concernées par la maquette

| Page | Mappage maquette → site | État actuel | Changement proposé |
|---|---|---|---|
| `/` | Hero + features + 3 cards | Hero light | Refonte majeure |
| `/wallet` | Cartes / produit | Info cards, dark panel | Intégrer le visuel produit |
| `/blockchain` | Cartes « Explorer » | Pillar + info cards | Re-design des cards |
| `/explorer` | Carte explorer | Panels vides | Aligner visuel |
| `/telechargements` | CTA or / sceau | Release panel | Aligner CTA |
| `/reseau` | Card explorer / features | Info cards | Re-design |
| `/documentation` | Carte « Pour les devs » | Docs cards | Re-design |
| `/actualites` | — | News cards | Élargir |
| 404 | — | Simple | Élargir |

---

## 4. Écarts fonctionnels et de vérité à corriger

Ces divergences sont **prioritaires** : elles mêlent design et vérité.

| # | Maquette | Site actuel | Conflit | Action proposée |
|---|---|---|---|---|
| F1 | CTA « Télécharger Wallet » (actif) | Boutons téléchargements désactivés | **Haut** | Garder le libellé, ouvrir `/telechargements`, ajouter badge « en validation » |
| F2 | « Explorateur… en temps réel » | API non connectée | **Haut** | Reformuler : « Interface prête, données à venir » |
| F3 | « Synchronisé » dans le wallet | État réel | **Haut** | Remplacer par un état illustrationnel ou « Aperçu » |
| F4 | Transactions avec montants | Aucune donnée | Moyen | Aucun montant ; état vide ou « illustration » |
| F5 | « Frais très bas » | Non documenté | Moyen | Reformuler ou retirer |
| F6 | « Rapide / Transactions fluides » | Marketing | Moyen | Reformuler |
| F7 | Sélecteur FR | Implémenté pour FR uniquement | Faible | Omettre ou créer l’EN |
| F8 | Menu Écosystème / Ressources | 7 liens plats | Faible | Créer les dropdowns |

---

## 5. Composants à adapter (avec fichiers)

| Composant | Fichier | Action | Pages |
|---|---|---|---|
| `Logo` / `BrandMark` | `components/Logo.tsx` | **Redesign** : monogramme or, lockup, subtitle | Toutes |
| `SiteHeader` | `components/SiteHeader.tsx` | **Refondir** : fondu sombre, icônes, dropdowns, CTA or | Toutes |
| `HeroArt` | `components/HeroArt.tsx` | **Adapter** : garder le fond sombre, remplacer l’illustration par le produit | Accueil |
| `New: WalletShowcase` | nouveau | **Créer** : laptop + phone + balance | Accueil, Wallet |
| `New: FeatureStrip` | nouveau | **Créer** : 6 items | Accueil |
| `New: ActionCards` | nouveau / CSS | **Créer** : 3 cards + illustrations | Accueil |
| `New: PlatformRow` | nouveau | **Créer** : Linux / Windows / Android | Accueil |
| `PageHero` | `components/PageHero.tsx` | **Adapter** : fond sombre pour les pages clés | Blockchain, Wallet, Explorer, Réseau |
| `SectionHeading` | `components/PageHero.tsx` | **Adapter** : poids 700, index | Pages |
| `SiteFooter` | `components/SiteFooter.tsx` | **Adapter** : sombre, filigrane | Toutes |
| `NewsCard` / `InfoCard` | `components/*.tsx`, `styles/content.css` | **Adapter** | Pages |

---

## 6. Plan détaillé de refonte

### Phase 0 — Sécuriser (obligatoire avant toute réécriture)

- Git local + commit baseline.
- Archive hors dossier (`BI3LYX-WEBSITE-backup-20261112.tar.gz`).
- Baseline visuelle complète (18 routes × 3 largeurs).
- Baseline maquette déjà disponible.

**Livrable :** `RAPPORT-AUDIT-REFONTE-BI3LYX.md` (déjà présent).

### Phase 1 — Tokens alignés sur la maquette

- `--gold`: `#C9A66B` (officiel) + dérivation `--gold-bright: #E8B04A` (maquette) pour dégradés.
- `--deep`: `#082C29` + `--deep-bright: #00302B` (maquette) pour héros/dark.
- `--emerald`: `#087F68` + `--emerald-deep: #007054`.
- `--mint-surface`: `#DAF0E8` vs `--mint: #A5E6D4`.
- `--paper`: `#F4F8F8` vs `#F5F7F4`.
- Échelle type : 96 / 28 / 18 / 17 / 16 / 14 / 12.

### Phase 2 — Nouveau chrome

- Header sombre fondu, icônes, dropdowns, CTA or.
- Logo monogramme or + lockup.
- Footer sombre avec filigrane or.

### Phase 3 — Nouvelle page d’accueil

- Structure : Hero sombre (H1 monobre, produit, CTA or, plateformes) → Features → Wallet → Explorer → Méthode → Journal → CTA → Footer.
- Cartes : 3 actions avec illustrations.

### Phase 4 — Pages produit

- Wallet : visuel laptop + phone + balance, CTA or.
- Blockchain : carte explorateur sombre + CTA or.
- Explorer : panneaux vides, ton sombre héros.

### Phase 5 — Vérité fonctionnelle

- Reformuler les CTA, les mentions « temps réel », « synchronisé », les montants.

### Phase 6 — Réponse responsive et accessibilité

- Maquette desktop → version mobile : hero compact, strip scroll horizontal, cartes empilées, header drawer, CTA or.
- WCAG : or `#C9A66B` avec texte `#082C29` = 6,52 ; CTA or OK.

### Phase 7 — Validation

- typecheck / lint / test / build.
- 8 largeurs × 18 routes.
- axe-core.
- Captures avant/après.

### Critères d’acceptation cibles

| Critère | Cible |
|---|---:|
| H1 maquette | ≈ 96 px ; site actuel 89 px → 96 px |
| CTA or | Or de la maquette |
| Cartes action | 3 colonnes ≈ 465 px |
| Hero sombre | Oui |
| H1 monobre | Oui |
| Product visual | Laptop + phone + balance |
| Features | 6 items |
| Platform row | Oui |

---

## 7. Décisions à valider par l’utilisateur

1. **Or :** adopter le or de la maquette (`≈ #EDBB55 → #F8D070`) ou le dériver depuis `#C9A66B` ?
2. **Fonctionnalités :** le CTA « Télécharger Wallet » est-il acceptable tant qu’il pointe vers `/telechargements` (état désactivé) ?
3. **Menus :** les dropdowns « Écosystème » et « Ressources » sont-ils acceptés ?
4. **Sélecteur de langue :** hors périmètre pour l’instant.
5. **Mobile :** la refonte partira de la maquette desktop ou du site actuel ?

---

## 8. Annexe — Données mesurées récapitulatives

| Mesure | Valeur |
|---|---:|
| Image | 1536 × 1024 |
| Container | ≈ 1452 px |
| Header | ≈ 96 px |
| Hero band | ≈ 525 px |
| Strip | ≈ 88 px |
| Cartes | ≈ 465 × 200, gap 26 |
| H1 | ≈ 96 px / cap 70 / poids 800 |
| Sous-titre | ≈ 28 px |
| Lead | ≈ 18 px |
| CTA | ≈ 52 px, rayon 999 |
| Contraste or/rouge profond | 8,44 |
| Contraste blanc/émeraude | 6,09 |

---

## 9. Conclusion

La maquette « BI3LYX — La blockchain simplifiée » est un **excellent point de départ** et un **signal de direction** que le site actuel n’imprime pas encore : produit d’abord, type lourd, CTA or, hero sombre, preuve de crédibilité en bande, trois entrées.

Les écarts à traiter sont : (a) la narration produit, (b) la densité, (c) le ton or, (d) le type, (e) la structure du hero, (f) la navigation, (g) la vérité fonctionnelle.

Le plan proposé en 7 phases permet de passer de la maquette au site sans perdre l’identité, tout en conservant les garanties (routes, contenus, états réels, accessibilité).

---

**Aucune modification n’a été effectuée lors de cet audit.**
**Aucun déploiement, aucun commit, aucune suppression.**
**Rapport généré : `/home/khaled/BI3LYX-WEBSITE/RAPPORT-ANALYSE-MAQUETTE-BI3LYX.md`**
