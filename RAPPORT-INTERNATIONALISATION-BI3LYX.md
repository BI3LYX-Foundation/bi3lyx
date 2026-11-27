# Rapport — Internationalisation BI3LYX

## Architecture

- Les routes de l’App Router sont préfixées par `/en`, `/fr` et `/ar`. La racine `/` redirige vers `/en` par défaut, ou vers la préférence valide enregistrée dans le cookie `bi3lyx-locale`.
- Les traductions sont regroupées dans `lib/i18n/*-catalog.ts`. Les appels EN/AR échouent explicitement lorsqu’une traduction manque ; le français conserve les textes sources.
- Le sélecteur conserve la page lors du changement de langue. Le document expose `lang` et `dir`; l’arabe utilise le sens RTL et des styles dédiés.
- Les métadonnées localisées incluent les canoniques, `hreflang`, Open Graph et Twitter. Le sitemap et les flux/manifeste localisés couvrent les langues publiées.

## Pages et contenu

Les trois langues couvrent l’accueil, la blockchain, le wallet, l’explorateur, le réseau, les téléchargements, l’index documentaire et ses six guides, l’index des actualités et les trois annonces. L’en-tête, la navigation, le sélecteur, le pied de page, les états, les formulaires et les messages du statut API sont également localisés.

Les sources du projet ne contenaient pas de pages ni de textes juridiques (mentions légales, confidentialité ou conditions d’utilisation). Aucun contenu juridique n’a été inventé. Aucune caractéristique technique ou donnée blockchain non confirmée n’a été ajoutée.

## Fichiers modifiés

- `app/(entry)/layout.tsx`, `app/(entry)/page.tsx`
- `app/(site)/[locale]/actualites/[slug]/page.tsx`, `app/(site)/[locale]/actualites/page.tsx`
- `app/(site)/[locale]/blockchain/page.tsx`
- `app/(site)/[locale]/documentation/[slug]/page.tsx`, `app/(site)/[locale]/documentation/page.tsx`
- `app/(site)/[locale]/explorer/page.tsx`, `app/(site)/[locale]/layout.tsx`, `app/(site)/[locale]/not-found.tsx`, `app/(site)/[locale]/opengraph-image.tsx`, `app/(site)/[locale]/page.tsx`
- `app/(site)/[locale]/reseau/page.tsx`, `app/(site)/[locale]/telechargements/page.tsx`, `app/(site)/[locale]/wallet/page.tsx`
- `app/(site)/[locale]/feed.xml/route.ts`, `app/(site)/[locale]/manifest.webmanifest/route.ts`
- `app/api/status/route.ts`, `app/feed.xml/route.ts`, `app/manifest.ts`, `app/opengraph-image.tsx`, `app/sitemap.ts`
- `components/ContentBlocks.tsx`, `components/ExplorerLookup.tsx`, `components/HomeArtwork.tsx`, `components/Icon.tsx`, `components/LocaleLink.tsx`, `components/LocaleSwitcher.tsx`, `components/Logo.tsx`, `components/NetworkDiagram.tsx`, `components/NewsCard.tsx`, `components/PageHero.tsx`, `components/RecoveryPhraseCard.tsx`, `components/SiteFooter.tsx`, `components/SiteHeader.tsx`
- `lib/content.ts`, `lib/docs.ts`, `lib/explorer.ts`, `lib/news.ts`, `lib/site.ts`
- `lib/i18n/docs-body-catalog.ts`, `lib/i18n/docs-catalog.ts`, `lib/i18n/editorial-ui-catalog.ts`, `lib/i18n/home-catalog.ts`, `lib/i18n/messages.ts`, `lib/i18n/metadata.ts`, `lib/i18n/news-catalog.ts`, `lib/i18n/product-catalog.ts`, `lib/i18n/resource-catalog.ts`, `lib/i18n/routing.ts`, `lib/i18n/shared-catalog.ts`
- `styles/home.css`, `styles/layout.css`, `styles/responsive.css`, `styles/rtl.css`
- `tests/components.test.tsx`, `tests/content.test.ts`, `tests/helpers/routes.ts`, `tests/i18n.test.ts`, `tests/pages.test.tsx`, `tests/routes.test.ts`, `tests/seo.test.ts`

## Validation

- `npm run check` : réussi — TypeScript, ESLint et 100 tests répartis sur 6 suites.
- `npm run build` : réussi — compilation et pré-rendu des 60 routes.
- Contrôle navigateur de production : 17 routes × 3 langues × 6 largeurs (320, 390, 768, 1024, 1440, 1920), soit 306 combinaisons. Toutes ont répondu correctement, avec `lang`/`dir` attendus et sans débordement horizontal.
- Changement `/fr/documentation/utilisation-wallet` → `/ar/documentation/utilisation-wallet` et redirection racine vers `/en` vérifiés dans le navigateur.
- Le build émet encore trois avertissements non bloquants Next.js indiquant que certaines métadonnées d’image utilisent `http://localhost:3000` comme base de secours. Les pages localisées testées exposent leurs URL canoniques et alternates configurées sur `SITE.url`; ces avertissements restent à investiguer.
- Aucun déploiement, changement DNS/pare-feu ou commit n’a été effectué. Le dépôt `BI3LYX-WORK` n’a pas été modifié.

## Captures

Les 18 captures plein écran de la page d’accueil se trouvent dans `preuves-internationalisation/` : chaque langue est capturée à 1920, 1440, 1024, 768, 390 et 320 px.

| Langue | Ordinateur — 1440 px | Téléphone — 390 px |
|---|---|---|
| English | ![English — 1440 px](preuves-internationalisation/en-1440.png) | ![English — 390 px](preuves-internationalisation/en-390.png) |
| Français | ![Français — 1440 px](preuves-internationalisation/fr-1440.png) | ![Français — 390 px](preuves-internationalisation/fr-390.png) |
| العربية | ![العربية — 1440 px](preuves-internationalisation/ar-1440.png) | ![العربية — 390 px](preuves-internationalisation/ar-390.png) |

## Éléments restant à traiter

1. Examiner et supprimer les trois avertissements Next.js sur `metadataBase` des métadonnées d’image.
2. Ajouter et traduire les pages juridiques uniquement après fourniture de leur contenu source approuvé.
