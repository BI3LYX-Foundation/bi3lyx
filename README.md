# BI3LYX — Site officiel

Site vitrine officiel de l'écosystème BI3LYX : présentation de la monnaie **BI3**, de la blockchain, du wallet, de l'explorateur public et de la documentation.

> **État du projet : phase de préparation.** Aucun binaire n'est publié. L'API publique de l'explorateur n'est pas connectée. Le site n'affiche volontairement aucune donnée blockchain simulée.

---

## 1. Architecture

Le site est une application **Next.js App Router** autonome. Il ne dépend ni d'un nœud blockchain, ni d'un wallet, ni d'un service RPC pour afficher ses pages.

```text
BI3LYX-WEBSITE/
├── app/
│   ├── layout.tsx                 # Coque globale, métadonnées, en-tête, pied de page
│   ├── page.tsx                   # Accueil
│   ├── blockchain/page.tsx        # Blockchain et état des spécifications BI3
│   ├── wallet/page.tsx            # Wallet, sécurité et plateformes
│   ├── explorer/page.tsx          # Explorateur en attente d'API
│   ├── reseau/page.tsx            # Réseau P2P et état des services
│   ├── documentation/
│   │   ├── page.tsx               # Index documentaire
│   │   └── [slug]/page.tsx        # Guides générés statiquement
│   ├── actualites/
│   │   ├── page.tsx               # Annonces officielles
│   │   └── [slug]/page.tsx        # Articles générés statiquement
│   ├── telechargements/page.tsx   # Catalogue fermé jusqu'à validation
│   ├── not-found.tsx              # Page 404
│   ├── opengraph-image.tsx        # Image sociale générée
│   ├── icon.svg                   # Icône de l'application
│   ├── manifest.ts                # Manifeste web
│   ├── sitemap.ts                 # Sitemap dynamique
│   ├── robots.ts                  # Règles d'indexation
│   ├── feed.xml/route.ts          # Flux RSS des actualités
│   └── api/status/route.ts        # État public du site (sans secret)
├── components/                    # Navigation, icônes, cartes, explorateur, éditorial
├── lib/
│   ├── site.ts                    # Configuration, navigation, statuts du projet
│   ├── content.ts                 # Types des blocs éditoriaux, dates françaises
│   ├── docs.ts                    # Les six guides et leur contenu typé
│   ├── news.ts                    # Annonces officielles
│   ├── downloads.ts               # Catalogue et statuts de validation
│   └── explorer.ts                # Modèles prévisionnels + état non connecté
├── styles/
│   ├── base.css                   # Jetons de design, typographie, boutons, formulaires
│   ├── layout.css                 # En-tête, héros, sections, pied de page
│   ├── components.css             # Cartes, wallet, réseau, tableaux
│   ├── explorer.css               # Explorateur et états de service
│   ├── content.css                # Documentation, actualités, téléchargements
│   └── responsive.css             # Adaptation mobile / tablette / impression
├── tests/                         # 78 tests (contenu, composants, pages, routes, SEO)
├── deploy/                        # Exemples Nginx et systemd (non appliqués)
├── next.config.ts                 # Build standalone + en-têtes de sécurité
├── vitest.config.mts              # Configuration des tests
└── README.md
```

### Principe d'indépendance

- Les pages sont **statiques** ou rendues côté serveur sans appel blockchain.
- L'explorateur est prêt côté interface, mais son état est explicitement `preparation`.
- Une future API publique en lecture seule sera ajoutée derrière une couche serveur dédiée.
- Le RPC du nœud, les clés privées, les phrases de récupération et les données privées de wallet ne doivent jamais transiter par le site.

---

## 2. Technologies et versions

| Technologie | Version | Usage |
| --- | --- | --- |
| Node.js | 22+ (testé avec 22.23.4) | Runtime |
| Next.js | 16.4.6 | App Router, SSG, routes serveur |
| React / React DOM | 19.3.1 | Interface |
| TypeScript | 5.9.3 | Typage strict |
| Bootstrap | 5.3.9 | Grille, utilitaires, composants de base |
| CSS personnalisé | — | Identité BI3LYX et responsive |
| Polices | Inter Variable, Space Grotesk Variable | Typographie locale via Fontsource |
| Vitest | 5.1.0 | Tests unitaires et de rendu |
| Testing Library | 16.3.3 | Tests de composants |
| ESLint | 9.39.5 + eslint-config-next | Qualité du code |

Aucune bibliothèque d'icônes, de graphiques ou d'UI supplémentaire n'est utilisée : les icônes sont des SVG internes, le design repose sur Bootstrap et la feuille de styles propre au projet.

---

## 3. Installation et lancement local

### Prérequis

- Node.js **22 ou supérieur**
- npm **10 ou supérieur**

### Installation

```bash
cd /home/khaled/BI3LYX-WEBSITE
npm install
```

### Configuration locale

```bash
cp .env.example .env.local
```

Variables disponibles :

```dotenv
# URL canonique utilisée par les métadonnées, le sitemap et le flux RSS
NEXT_PUBLIC_SITE_URL=https://bi3lyx.com

# Future API publique en lecture seule (ne pas renseigner pour l'instant)
# EXPLORER_API_URL=
```

Aucun secret blockchain ne doit être placé dans ce fichier ni dans le dépôt.

### Développement

```bash
npm run dev
# http://localhost:3000
```

### Vérifications

```bash
npm run typecheck   # TypeScript strict
npm run lint        # ESLint
npm test            # Vitest
npm run check       # typecheck + lint + tests
```

### Compilation et exécution

```bash
npm run build
npm start
```

Le build de production produit une sortie **standalone** (`.next/standalone`), adaptée à un serveur Debian derrière Nginx. Le script `postbuild` y copie automatiquement les ressources statiques, et `npm start` lance ce serveur autonome (`node .next/standalone/server.js`).

---

## 4. Contenu éditorial

### Documentation

Les six guides sont définis dans `lib/docs.ts` sous forme de blocs typés :

1. Présentation de BI3LYX
2. Installer et exploiter un nœud
3. Utiliser le wallet BI3LYX
4. Fonctionnement du réseau
5. API développeur
6. Guides de développement

Chaque guide fournit un slug, une catégorie, une date de mise à jour et des sections avec identifiants d'ancre. `generateStaticParams` génère les routes au build.

### Actualités

Les annonces sont définies dans `lib/news.ts`. Chaque nouvelle publication doit fournir un slug unique, un titre, un résumé, une date, un auteur, une durée de lecture et un corps typé. Les articles sont générés statiquement et exposés dans le flux RSS `/feed.xml`.

### Téléchargements

`lib/downloads.ts` décrit les catégories et les fichiers prévus. Tant qu'une version n'est pas validée :

- aucun binaire n'est présent ;
- aucune empreinte n'est inventée ;
- les boutons sont désactivés ;
- le statut affiché est « En attente de validation ».

---

## 5. Sécurité et publication

Le site applique les principes suivants :

- en-têtes `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` configurés dans `next.config.ts` ;
- aucune collecte de formulaire, aucun cookie applicatif, aucun analytics ;
- la recherche de l'explorateur ne transmet aucune requête à un nœud ;
- les pages ne contiennent aucun identifiant RPC, clé privée ou phrase de récupération ;
- l'API `/api/status` retourne uniquement l'état public du site et des services ;
- `robots.txt` exclut `/api/` de l'indexation.

Les futures publications de binaires devront être accompagnées d'une empreinte SHA-256, d'une signature vérifiable et d'une annonce officielle.

---

## 6. Tests exécutés

### Suite automatisée

| Commande | Résultat |
| --- | --- |
| `npm run typecheck` | Succès, aucune erreur TypeScript |
| `npm run lint` | Succès, aucun avertissement |
| `npm test` | **78 tests / 78 réussis** (5 fichiers) |
| `npm run build` | **Succès** — 25 pages générées, 6 guides et 3 articles statiques |

Les tests couvrent :

- l'intégrité des données documentaires, des annonces et du catalogue ;
- l'interdiction de binaires ou d'empreintes fictives ;
- la navigation desktop et mobile, l'ouverture/fermeture du menu, l'accessibilité de base ;
- le formulaire de l'explorateur : validation, changement d'onglet, absence de faux résultats ;
- le rendu de chaque page et de chaque guide/article, avec un seul `h1`, des identifiants uniques, des liens connus et des ancres valides ;
- les routes, le sitemap, le flux RSS, le manifeste et l'état de l'API ;
- l'absence de liens externes, de `href="#"` et de scripts tiers.

### Vérification du serveur de production

Toutes les routes suivantes ont été vérifiées en HTTP :

```text
/                                                  200
/blockchain                                        200
/wallet                                            200
/explorer                                          200
/reseau                                            200
/documentation                                     200
/documentation/presentation-bi3lyx                 200
/documentation/installation-noeud                  200
/documentation/utilisation-wallet                  200
/documentation/fonctionnement-reseau               200
/documentation/api-developpeur                     200
/documentation/guides-developpement                200
/actualites                                        200
/actualites/ouverture-du-site-officiel             200
/actualites/explorateur-public-en-preparation      200
/actualites/wallet-validation-avant-diffusion      200
/telechargements                                   200
/feed.xml                                          200
/sitemap.xml                                       200
/robots.txt                                        200
/api/status                                        200
/opengraph-image                                   200 (image/png)
/icon.svg                                          200
/manifest.webmanifest                              200
/page-inexistante                                  404
```

Les en-têtes de sécurité et le cache des pages statiques ont également été contrôlés.

### Audit navigateur et accessibilité

Un audit automatisé a été exécuté avec Playwright et axe-core sur les 17 routes HTML :

- largeurs testées : 320, 360, 390, 414, 768, 1024, 1280 et 1440 px ;
- aucun débordement horizontal ;
- aucune erreur JavaScript ni erreur console ;
- menu mobile : ouverture, fermeture, navigation et attribut `aria-expanded` vérifiés ;
- formulaire de l'explorateur : validation vide, caractères invalides, recherche valide et changement d'onglet vérifiés ;
- boutons de téléchargement désactivés et absence de lien binaire vérifiées ;
- polices locales chargées ;
- **0 violation** détectée par axe-core sur les règles WCAG 2.0 A/AA et WCAG 2.1 A/AA, à 390 px et 1280 px.

Ces vérifications ont conduit à corriger les contrastes de textes secondaires, l'accessibilité du logo, les titres de pages dupliqués, le défilement clavier des tableaux et le libellé des boutons désactivés.

---

## 7. Déploiement futur sur le serveur Contabo (Debian 13)

> **Aucun déploiement n'a été effectué. Aucun domaine n'a été configuré. Aucune configuration système existante n'a été modifiée.** Les fichiers du dossier `deploy/` sont des exemples à adapter, pas des configurations actives.

### 7.1 Préparation du build standalone

```bash
cd /home/khaled/BI3LYX-WEBSITE
npm ci
npm run build
# `npm run build` exécute automatiquement le postbuild :
# copie de .next/static dans .next/standalone/.next/static
```

### 7.2 Arborescence cible indicative

```text
/var/www/bi3lyx-website/        # contenu de .next/standalone
/etc/bi3lyx-website.env         # variables d'environnement (lisible par le service)
/etc/systemd/system/bi3lyx-website.service
/etc/nginx/sites-available/bi3lyx.conf
```

### 7.3 Service systemd

Un exemple est fourni dans `deploy/systemd/bi3lyx-website.service.example`. Il suppose :

- un utilisateur système `bi3lyx` ;
- le runtime Node.js installé sur le serveur ;
- l'écoute sur `127.0.0.1:3000` ;
- l'absence d'accès réseau direct depuis l'extérieur.

Après validation :

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now bi3lyx-website
sudo systemctl status bi3lyx-website
```

### 7.4 Nginx et HTTPS

Un exemple est fourni dans `deploy/nginx/bi3lyx.conf.example` :

- redirection HTTP vers HTTPS ;
- proxy vers `127.0.0.1:3000` ;
- cache long pour `/_next/static/` ;
- en-têtes de proxy standards.

L'activation réelle nécessitera :

1. la résolution DNS de `bi3lyx.com` (et éventuellement `www`) vers le serveur ;
2. un certificat Let's Encrypt via Certbot ;
3. l'activation du site Nginx et le rechargement du service ;
4. une vérification HTTPS et des en-têtes HSTS.

Ces étapes sont volontairement **non exécutées** à ce stade.

### 7.5 Mise à jour et retour arrière

1. Compiler une nouvelle version dans un répertoire de release horodaté.
2. Vérifier `npm run check` et le build avant transfert.
3. Basculer le lien symbolique de release.
4. Redémarrer le service systemd.
5. En cas d'incident, rebasculer le lien vers la release précédente et redémarrer.
6. Conserver au moins une release précédente pour le retour arrière.

### 7.6 Supervision

- Vérifier `/api/status` (site opérationnel, explorateur non connecté).
- Surveiller les journaux systemd et Nginx.
- Configurer une alerte sur l'arrêt du service et la saturation disque.
- Mettre à jour Node.js et les dépendances après validation.

---

## 8. Fonctionnalités terminées

- [x] Identité visuelle BI3LYX complète (logo textuel, palette, typographie, illustrations SVG).
- [x] Navigation desktop et mobile accessible.
- [x] Accueil éditorial avec états explicites.
- [x] Page Blockchain avec spécifications distinguant publié / à publier.
- [x] Page Wallet avec sécurité, phrase de récupération et plateformes en validation.
- [x] Explorateur avec formulaire fonctionnel et état vide assumé.
- [x] Page Réseau sans statistiques inventées.
- [x] Documentation structurée en six guides générés statiquement.
- [x] Actualités avec trois annonces et architecture prête pour de futurs articles.
- [x] Téléchargements : cinq catégories, aucun binaire, boutons désactivés.
- [x] Favicon, image Open Graph, manifeste, sitemap, robots.txt, flux RSS.
- [x] Route `/api/status` sans donnée sensible.
- [x] En-têtes de sécurité HTTP.
- [x] 78 tests automatisés, lint, typage et build de production.
- [x] Documentation de déploiement et exemples Nginx/systemd.

## 9. En attente de l'API blockchain

Les éléments suivants ne sont **pas connectés** et ne doivent pas être présentés comme disponibles :

- [ ] API publique en lecture seule (blocs, transactions, adresses, hauteur de chaîne).
- [ ] Statistiques réseau réelles (pairs, version, disponibilité).
- [ ] Binaires du nœud et du wallet (Linux, Windows, Android).
- [ ] Empreintes SHA-256 et signatures des binaires.
- [ ] Canaux officiels de communication et de distribution.
- [ ] Spécifications techniques définitives de BI3 (consensus, offre, décimales, frais, besoins matériels).

L'intégration de l'API devra respecter les règles suivantes :

1. Créer un adaptateur **côté serveur** distinct des composants.
2. Configurer l'URL uniquement via variable d'environnement.
3. Appliquer un délai d'attente, une validation de schéma et un cache court.
4. Afficher explicitement l'état « indisponible » en cas d'échec.
5. Ne jamais fabriquer de valeur de remplacement.
6. Ne jamais exposer le RPC, une clé privée ou une donnée de wallet.

---

## 10. Limites connues

- Les pages de documentation décrivent des procédures encore incomplètes ; elles l'indiquent explicitement.
- L'explorateur ne retourne aucun résultat tant que l'API n'est pas livrée.
- Les boutons de téléchargement sont désactivés par conception.
- Aucun formulaire de contact ou d'inscription n'est proposé : il n'existe pas encore de canal officiel validé.
- Le domaine `bi3lyx.com` n'est pas configuré et le site n'est pas déployé.

---

© 2026 BI3LYX. Tous droits réservés. Site indépendant de l'infrastructure blockchain.
