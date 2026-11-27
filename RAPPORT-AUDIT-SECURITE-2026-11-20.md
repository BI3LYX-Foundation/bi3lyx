# Rapport d'audit de sécurité — BI3LYX Website

**Date de l'audit** : 20 novembre 2026
**Périmètre** : `/home/khaled/BI3LYX-WEBSITE` — code source, API, dépendances, et composants directement associés (runtime Node.js, cloudflared, nginx local, TLS public).
**Mode** : lecture seule.
**Auteur** : audit automatisé OpenCode.

---

## 0. Règles respectées

- Audit strictement en lecture seule.
- Aucune intervention sur le VPS Contabo, BI3LYX Core, la blockchain ou les autres projets.
- Aucun fichier de code modifié, aucune dépendance installée, supprimée ou mise à jour.
- Aucune configuration ni aucun identifiant changé.
- Aucun déploiement lancé.
- Aucun secret, token ou clé privée affiché.
- Le seul fichier créé est le présent rapport.

**Hors périmètre volontairement non touché** : services `bi3lyx-node`, port 3000, `adb`, `exim`, sous-domaine `seed.bi3lyx.com`.

**Limites de l'audit** :

- Recherche web indisponible (HTTP 402) : seuls les avis OSV, le registre npm, le Debian Security Tracker, les notes de version Node.js et les releases cloudflared ont été utilisés.
- Accès root absent (`sudo` demande un mot de passe) : `/etc/sudoers.d` non lisible, configuration Cloudflare (WAF, MFA, TLS minimum) non vérifiable via API.
- Aucun dépôt git dans le projet : provenance du code non vérifiable par historique.

---

## 1. Synthèse exécutive

**Aucune porte dérobée, aucun script malveillant, aucune dépendance compromise et aucune vulnérabilité critique exploitable n'a été confirmée dans le périmètre.**

Le risque résiduel provient de correctifs de sécurité non appliqués (Node.js, nginx, cloudflared) et de quelques durcissements de configuration (CSP, HSTS/sous-domaines, privilèges, rate limiting). Il ne provient pas d'une faille applicative.

| # | Anomalie | Gravité | Statut |
|---|---|---|---|
| 1 | Node.js 22.23.4 (correctif 22.23.5 du 11/11/2026) | Moyenne | Confirmé |
| 2 | nginx 1.26.3-3+deb13u10 (correctif u11) | Moyenne | Confirmé |
| 3 | cloudflared 2026.11.0 (correctif 2026.11.1) | Faible/Moyenne | Confirmé |
| 4 | CSP `script-src 'self' 'unsafe-inline'` | Moyenne | Confirmé |
| 5 | HSTS `includeSubDomains` + `seed.bi3lyx.com` injoignable | Moyenne | Confirmé / impact à vérifier |
| 6 | cloudflared en root + compte applicatif dans `sudo` | Moyenne | Confirmé |
| 7 | Token tunnel dupliqué et passable en argument | Faible | Confirmé |
| 8 | Absence de rate limiting sur `/api/status` | Faible | Confirmé |
| 9 | Cache HTML `s-maxage` incohérent avec `cf-cache-status: DYNAMIC` | Faible | Confirmé |
| 10 | nginx écoute `0.0.0.0:80` sans être dans le chemin public | Faible | Confirmé |
| 11 | minimatch 10.2.6 / CVE-2026-118764 (dev uniquement) | Faible | Confirmé |
| 12 | Paquets `extraneous` (sharp WASM) | Information | Confirmé |
| 13 | Absence d'historique git (provenance) | Information | Confirmé |

---

## 2. Inventaire technique

| Élément | Version |
|---|---|
| Next.js | 16.4.6 (dernière) |
| React / React DOM | 19.3.1 / 19.3.1 (dernières) |
| Bootstrap | 5.3.9 (dernière) |
| sharp | 0.35.5 |
| Node.js | 22.23.4 (LTS « Jod ») |
| npm | 10.9.9 |
| nginx | 1.26.3-3+deb13u10 |
| cloudflared | 2026.11.0 |
| OpenSSL / libssl3t64 | 3.5.7-1~deb13u3 |
| certbot | 4.0.0-2+deb13u1 |
| Lockfile | v3, 510 paquets, 100 % avec `integrity` |

Aucune dépendance `git:`, `file:`, `link:` ou hors registre npm. Aucun `.npmrc`. Aucun `.env.local`.

---

## 3. Vulnérabilités confirmées et CVE

### 3.1 Dépendances npm — une seule CVE, en développement

`npm audit` : **7 vulnérabilités modérées, 0 high, 0 critical**, toutes en `devDependencies`.

- **CVE-2026-118764 / GHSA-g3hv-75wg-m249** — « minimatch has potential denial of service via globparts amplification ».
  - Version installée : `minimatch@10.2.6` (plage affectée `7.0.0 – 11.0.0`).
  - CVSS v4 : `AV:N/AC:L/AT:N/PR:N/UI:N/VC:N/VI:N/VA:L` (impact disponibilité uniquement).
  - Corrigé en `minimatch@11.0.1`.
  - Chaîne : `eslint-config-next@16.4.6 → typescript-eslint@8.72.2 → @typescript-eslint/typescript-estree@8.72.2 → minimatch@10.2.6`.
  - **Absent du build de production** : `eslint`, `minimatch`, `typescript`, `vitest`, `jsdom` ne sont pas dans `.next/standalone`.
  - Correctif : `typescript-eslint@8.73.0` (dépend de `minimatch ^11.0.1`).

Les 7 entrées `npm audit` sont les 7 paquets de la même chaîne (`@typescript-eslint/eslint-plugin`, `parser`, `type-utils`, `typescript-estree`, `utils`, `minimatch`, plus le regroupement eslint-config-next) : une seule vulnérabilité racine.

### 3.2 Dépendances de production — aucun avis

Les **33 paquets résolus en production** ont été interrogés via l'API OSV (`/v1/querybatch`) : **0 avis**.

`next@16.4.6`, `react@19.3.1`, `react-dom@19.3.1`, `bootstrap@5.3.9`, `sharp@0.35.5` : dernières versions publiées, non dépréciées, `npm outdated --omit=dev` vide.

### 3.3 Correctifs système en attente

| Composant | Installé | Candidat | Source |
|---|---|---|---|
| Node.js | `22.23.4-1nodesource1` | `22.23.5-1nodesource1` | NodeSource |
| nginx / nginx-common | `1.26.3-3+deb13u10` | `1.26.3-3+deb13u11` | Debian-Security |
| cloudflared | `2026.11.0` | `2026.11.1` | pkg.cloudflare.com |
| OpenSSL / libssl3t64 | `3.5.7-1~deb13u3` | à jour | Debian |
| certbot | `4.0.0-2+deb13u1` | à jour | Debian |

`apt-get -s upgrade` ne liste que `cloudflared`, `nginx`, `nginx-common`, `nodejs`.

**Node.js 22.23.5** — publié le 2026-11-11, marqué `security: true` (release sécurité). Corrige 8 High, 6 Medium, 2 Low :

- High : `CVE-2026-123863`, `123864`, `123865`, `123866`, `123872`, `123874`
- Medium : `CVE-2026-123828`, `123867`, `123868`, `123871`, `123875`, `123877`
- Low : `CVE-2026-123829`, `123862`

Ces CVE concernent majoritairement HTTP/2 et TLS côté runtime Node.

> **Fait** : l'application écoute en `127.0.0.1:3001`, derrière cloudflared ; elle ne termine pas le TLS public.
> **Hypothèse** : l'exposition directe de ces CVE est réduite, mais le correctif reste recommandé en défense en profondeur.

**nginx 1.26.3-3+deb13u11** — corrige **9 CVE** (Debian Security Tracker, paquet source `nginx`, release `trixie`) :
`CVE-2026-113425` (mail proxy, use-after-free), `CVE-2026-118899` (TLS 1.3, boucle infinie), `CVE-2026-120967` (mTLS stream, contournement), `CVE-2026-121810` (HTTP/3, use-after-free), `CVE-2026-123007` (HTTP/2, fenêtre de flux), `CVE-2026-123633`, `CVE-2026-123634`, `CVE-2026-123640`, `CVE-2026-125283` (`try_files`).

> **Fait** : la configuration active (`/etc/nginx/sites-available/bi3lyx.conf`) est un reverse-proxy HTTP/1.1 simple, sans TLS, sans HTTP/2, sans mail, sans stream, sans HTTP/3. nginx n'est pas dans le chemin public (tunnel → `127.0.0.1:3001`).
> **Conclusion** : la plupart de ces CVE ne sont pas applicables aujourd'hui ; la mise à jour reste recommandée.

**cloudflared 2026.11.1** — publié le 2026-11-17 :
- `VULN-187395` : montée OpenTelemetry vers 1.47.0 ;
- repli HTTP/2 des quick tunnels ;
- reconnexion sur changement de région de compte ;
- mise à jour des images de base.

---

## 4. Scripts et fichiers suspects

**Aucun élément malveillant confirmé.**

Contrôles négatifs :

- Aucun `eval`, `new Function`, `child_process`, `exec`/`spawn`, `atob`, `Buffer.from(..., 'base64')`, `fromCharCode`, ni obfuscation dans `app/`, `components/`, `lib/`.
- Aucun secret, clé privée, token ou mot de passe en dur dans le code, `deploy/` ou la configuration.
- Aucune dépendance `git:`, `file:`, `link:` ou hors registre npm.
- **510/510 paquets** du lockfile possèdent un champ `integrity`.
- Un seul script d'installation : `fsevents` (optionnel, macOS uniquement, inactif sous Linux).
- Aucun `.npmrc`, aucun `.env.local`, aucun fichier SUID ou world-writable dans le projet.
- Aucune source map en production : `0` fichier `.map` dans `.next/static` (les 220 `.map` présents sont sous `.next/dev`).
- `dangerouslySetInnerHTML` utilisé uniquement pour du JSON-LD statique (`app/(site)/[locale]/layout.tsx`, `app/(site)/[locale]/actualites/[slug]/page.tsx`) — aucune entrée utilisateur.
- Aucune entrée utilisateur persistée ; slugs validés par tables ; redirection locale validée par `isLocale`.
- `deploy/scripts/` : trois scripts d'installation classiques, sans `curl | bash`, sans secret embarqué.

Points d'attention (non malveillants) :

- `deploy/scripts/setup-cloudflare-tunnel.sh` accepte le token en `$1` → visible via `ps` et l'historique shell.
- `deploy/scripts/enable-https.sh` utilise `certbot --register-unsafely-without-email` (aucun contact pour les expirations).
- `cloudflared-update.timer` exécute `cloudflared update` en root quotidiennement, malgré `--no-autoupdate`.
- Paquets `extraneous` : `@emnapi/runtime@1.11.3`, `@img/sharp-wasm32@0.35.5` — repli WASM optionnel de sharp, non référencé par le code.

---

## 5. Risques API et sécurité web

### 5.1 Surface API

Une seule route : `app/api/status/route.ts`.

| Test | Résultat |
|---|---|
| `GET /api/status` | 200, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` |
| `POST` / `PUT` / `DELETE` | 405 |
| `OPTIONS` | 204 |
| `?locale=xx` | 400 |
| `?locale=fr&locale=xx` | 200 (première valeur retenue) |
| CORS | aucun en-tête `Access-Control-*` |
| Rate limiting | **absent** |

Aucune donnée sensible renvoyée (état statique + horodatage ISO). Risque : énumération/abus léger, sans impact de confidentialité.

### 5.2 Sécurité web

- **TLS public (Cloudflare)** : TLS 1.0/1.1 refusés, TLS 1.2/1.3 acceptés (cipher observé en 1.2 : `ECDHE-ECDSA-CHACHA20-POLY1305`). Certificat Let's Encrypt `*.bi3lyx.com` + `bi3lyx.com`, valide jusqu'au **2027-02-11**.
- **En-têtes** : CSP, COOP `same-origin`, CORP `same-origin`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, HSTS 1 an `includeSubDomains`, `poweredByHeader: false`.
- **CSP** : `script-src 'self' 'unsafe-inline'` — affaiblit la protection XSS (pas de nonce/hash).
- **Erreurs** : 404 sans stack trace, aucune fuite de chemin serveur.
- **Traversée** : `%2e%2e` bloqué (400/404) ; `TRACE` 405 ; `TRACK`/`CONNECT` 400.
- **Optimiseur d'images** : URL distante refusée (400), SVG local refusé (400) → pas de SSRF observé.
- **Cookies** : `bi3lyx-locale` en `SameSite=Lax`, `Secure` en HTTPS.
- **Cache** : HTML annoncé `s-maxage=31536000` mais `cf-cache-status: DYNAMIC` (incohérence, pas de fuite constatée).
- **HSTS + sous-domaines** : `seed.bi3lyx.com` (92.119.129.173) injoignable en 80 et 443 (timeouts) ; avec `includeSubDomains`, un futur sous-domaine servi en HTTP serait bloqué côté navigateurs.

---

## 6. Preuves techniques

| Constat | Preuve |
|---|---|
| Dépendances prod à jour, sans avis | `npm outdated --omit=dev` vide ; OSV `0/33` |
| CVE dev unique | `npm audit` + OSV `GHSA-g3hv-75wg-m249` |
| Absence de devDeps dans le build | `find .next/standalone -name eslint/minimatch/...` → absents |
| Intégrité lockfile | 510 paquets, 0 sans `integrity` |
| Absence de secrets | grep motifs (clés, tokens, `eyJ`, `AKIA`, `ghp_`, `sk-`) → aucun |
| Absence d'obfuscation | grep `eval`/`atob`/`fromCharCode` → aucun |
| JSON-LD uniquement | `layout.tsx:120`, `actualites/[slug]/page.tsx:176` |
| API en lecture seule | codes 200/405/204/400 ci-dessus |
| Traversée bloquée | `/fr/%2e%2e/%2e%2e/etc/passwd` → 400 |
| Pas de fuite d'erreur | 404 sans `stack`/`node_modules`/`/home/khaled` |
| TLS | `openssl s_client` : 1.0/1.1 refusés, 1.2/1.3 acceptés |
| Certificat | Let's Encrypt, `*.bi3lyx.com`, expiration 2027-02-11 |
| Source maps | `0` dans `.next/static` |
| Correctifs en attente | `apt-get -s upgrade` : 4 paquets |

Fichiers clés examinés :

- `package.json`, `package-lock.json`, `next.config.ts`
- `app/api/status/route.ts`
- `app/(entry)/page.tsx`, `lib/i18n/routing.ts`, `components/LocaleSwitcher.tsx`
- `app/(site)/[locale]/layout.tsx`, `app/(site)/[locale]/actualites/[slug]/page.tsx`
- `deploy/scripts/setup-cloudflare-tunnel.sh`, `deploy/scripts/enable-https.sh`, `deploy/scripts/setup-production.sh`
- `/etc/systemd/system/bi3lyx-website.service`
- `/etc/systemd/system/cloudflared.service` + `cloudflared.service.d/10-http2.conf`
- `/etc/nginx/sites-available/bi3lyx.conf`

---

## 7. Faits confirmés vs hypothèses

**Faits confirmés** :

- Versions installées et candidates ; CVE et plages corrigées.
- Absence d'avis OSV sur les 33 paquets de production.
- Absence de secrets, scripts suspects, obfuscation, dépendances git/file.
- Méthodes et codes HTTP de l'API ; en-têtes de sécurité.
- TLS 1.0/1.1 refusés, 1.2/1.3 acceptés ; certificat valide.
- Traversée bloquée ; 404 sans stack trace ; source maps absentes du build.
- Rate limiting absent ; token en `$1` ; cloudflared en root ; nginx hors chemin public.
- `seed.bi3lyx.com` injoignable ; `cf-cache-status: DYNAMIC`.

**Hypothèses / à vérifier** :

- Exploitabilité réelle des CVE Node (HTTP/2/TLS) : dépend des consommateurs du runtime, non démontrée ici.
- Impact de `includeSubDomains` sur `seed.bi3lyx.com` : à confirmer avec le propriétaire (service hors périmètre, injoignable).
- Configuration Cloudflare (WAF, MFA, TLS minimum, règles de cache) : non vérifiable sans accès API/root.
- Politique effective de `unattended-upgrades` : configuration partiellement lue, non confirmée.
- Provenance du code : non vérifiable (pas de dépôt git).

---

## 8. Correctifs recommandés (non appliqués)

| Priorité | Action | Référence |
|---|---|---|
| 1 | Mettre à jour Node.js `22.23.4 → 22.23.5` | release sécurité 2026-11-11 |
| 2 | Mettre à jour nginx `u10 → u11` | Debian-Security, 9 CVE |
| 3 | Mettre à jour cloudflared `2026.11.0 → 2026.11.1` | `VULN-187395` |
| 4 | Remplacer `'unsafe-inline'` par nonce/hash dans la CSP | `next.config.ts` |
| 5 | Vérifier `seed.bi3lyx.com` avant de conserver `includeSubDomains` ; `preload` seulement après validation | HSTS |
| 6 | Exécuter cloudflared avec un utilisateur dédié non privilégié ; retirer `khaled` du groupe `sudo` si non nécessaire | systemd |
| 7 | Passer le token tunnel par fichier/`stdin` (pas `$1`), supprimer le doublon `/root/cloudflared-token` | scripts |
| 8 | Ajouter un rate limiting sur `/api/status` (Cloudflare ou middleware) | API |
| 9 | Aligner `Cache-Control` HTML avec le comportement réel de cache | en-têtes |
| 10 | Restreindre ou arrêter nginx `0.0.0.0:80` s'il reste inutilisé | nginx |
| 11 | Mettre à jour `typescript-eslint` vers `8.73.0` (dev) | CVE-2026-118764 |
| 12 | Nettoyer les paquets `extraneous` sharp WASM | hygiène |
| 13 | Mettre le projet sous git pour tracer la provenance | gouvernance |

---

## 9. Journal des tests réellement exécutés

### 9.1 Analyse locale (lecture seule)

| Test | Commande / méthode | Résultat |
|---|---|---|
| Inventaire projet | `ls`, `find app components lib deploy`, `cat package.json` | Structure conforme, 3 scripts de déploiement |
| Versions runtime | `node -v`, `npm -v`, `nginx -v`, `cloudflared --version`, `openssl version` | 22.23.4 / 10.9.9 / 1.26.3 / 2026.11.0 / 3.5.7 |
| Audit npm | `npm audit --json` | 7 moderate, 0 high, 0 critical (dev) |
| Arbre des dépendances | `npm ls`, `npm ls --omit=dev --all --json` | 33 paquets prod résolus |
| Versions publiées | `npm view <pkg> version/deprecated` | Prod = dernières versions |
| Lockfile | script Python sur `package-lock.json` | v3, 510 paquets, 100 % integrity, 0 dep git/file |
| Scripts d'installation | `hasInstallScript` dans le lock | `fsevents` uniquement (macOS) |
| Recherche de secrets | grep motifs (clés PEM, `eyJ`, `AKIA`, `ghp_`, `sk-`, `api_key`, `token`, `password`) | Aucun |
| Recherche de code dangereux | grep `eval`, `new Function`, `child_process`, `exec`, `spawn`, `atob`, `fromCharCode`, `innerHTML` | Aucun (hors JSON-LD) |
| Surface serveur | grep `'use server'`, `route.ts`, `middleware.ts` | 1 route API, aucune server action, aucun middleware |
| Accès fichiers | grep `fs`, `readFile`, `path.join`, `process.env` | `process.env` seulement (2 occurrences) |
| Permissions | `find -perm -4000`, `find -perm -0002` | Aucun SUID / world-writable |
| Source maps | `find .next/static -name '*.map'` | 0 en production |
| DevDeps dans le standalone | `test -e .next/standalone/node_modules/<pkg>` | eslint/minimatch/typescript/vitest/jsdom absents |
| Timers / cron | `systemctl list-timers`, `crontab -l` | Pas de crontab utilisateur ; timers système standards |

### 9.2 Vérifications réseau (non intrusives, sans exploitation)

| Test | Méthode | Résultat |
|---|---|---|
| En-têtes `/api/status` | `curl -sI` | 200, `no-store`, `nosniff`, `server: cloudflare` |
| Méthodes API | `curl -X GET/POST/PUT/DELETE/OPTIONS` | 200 / 405 / 405 / 405 / 204 |
| Validation locale | `curl "?locale=..."` | `xx` → 400 ; doublon → 200 |
| Optimiseur d'images | `curl /_next/image?url=...` | URL distante 400, SVG local 400 |
| En-têtes HTML | `curl -sI https://bi3lyx.com/fr` | CSP, COOP, CORP, HSTS, `cf-cache-status: DYNAMIC` |
| 404 / traversée | `curl --path-as-is` | 404 sans stack trace ; `%2e%2e` → 400 |
| Méthodes HTTP exotiques | `curl -X TRACE/TRACK/CONNECT` | 405 / 400 / 400 |
| Versions TLS | `openssl s_client -tls1 / -tls1_1 / -tls1_2 / -tls1_3` | refusé / refusé / accepté / accepté |
| Certificat | `openssl s_client` + `x509 -noout` | Let's Encrypt, `*.bi3lyx.com`, 2027-02-11 |
| Sous-domaine `seed` | `curl` HTTP/HTTPS + `openssl s_client` | Timeouts (injoignable) |

### 9.3 Vérifications de vulnérabilités externes

| Source | Requête | Résultat |
|---|---|---|
| OSV API | `POST /v1/query` sur 9 paquets clés | 0 avis hors minimatch |
| OSV API | `POST /v1/querybatch` sur 33 paquets prod | **0 avis** |
| OSV API | `GET /v1/vulns/GHSA-g3hv-75wg-m249` | CVSS v4, corrigé 11.0.1 |
| Debian Security Tracker | `security-tracker.debian.org/tracker/source-package/nginx` + `data/json` | 9 CVE corrigées par u11 |
| Node.js | `nodejs.org/dist/index.json` + notes v22.23.5 | Release sécurité 2026-11-11, 16 CVE |
| cloudflared | GitHub API `releases/tags/2026.11.1` + `compare` | 5 commits, `VULN-187395` |
| APT | `apt-cache policy`, `apt-get -s upgrade` | 4 paquets en attente |

### 9.4 Ce qui n'a PAS été testé (et pourquoi)

- Tests d'intrusion actifs, fuzzing, exploitation de CVE : hors cadre lecture seule.
- Scan de ports étendu sur le VPS : hors périmètre (seuls les ports locaux associés au site ont été observés).
- Lecture de `/etc/sudoers.d` : accès root indisponible.
- API Cloudflare (WAF, MFA, TLS minimum, cache rules) : accès root/API indisponible.
- Recherche web générale : indisponible (HTTP 402).
- Analyse de `seed.bi3lyx.com` : hors périmètre et service injoignable.
- Vérification de la provenance du code : aucun dépôt git.

---

## 10. Conclusion

L'architecture actuelle ne présente **aucune porte dérobée, aucun script suspect, aucune dépendance compromise et aucune vulnérabilité critique exploitable confirmée**. Les écarts relèvent de l'hygiène de patch et du durcissement, avec une exposition publique réduite par le tunnel Cloudflare.

**Aucune modification n'a été effectuée.** Toute application des correctifs listés en section 8 requiert une autorisation explicite.

---

*Rapport généré en lecture seule le 20 novembre 2026. Seul fichier créé : celui-ci.*
