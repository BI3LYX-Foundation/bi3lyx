# SECURITY AUDIT — BI3LYX Website

**Rapport complet et définitif — deuxième passe**
**Date** : 20 novembre 2026
**Cible** : `bi3lyx.com` / `www.bi3lyx.com` — projet `/home/khaled/BI3LYX-WEBSITE`
**Mode** : audit en lecture seule intégrale
**Statut** : aucun correctif appliqué

---

## 0. Cadre, garanties et limites

### 0.1 Garanties

| Engagement | État |
|---|---|
| Aucun fichier existant modifié | Respecté |
| Aucun code applicatif touché | Respecté |
| Aucune dépendance installée / supprimée / mise à jour | Respecté |
| Aucune configuration changée | Respecté |
| Aucun identifiant changé | Respecté |
| Aucun déploiement | Respecté |
| Aucun test d'exploitation ou d'intrusion | Respecté |
| Aucun secret affiché | Respecté |
| Aucune action sur le VPS, BI3LYX Core, la blockchain, `seed.bi3lyx.com` | Respecté |
| Aucune action sur les autres projets | Respecté |

Seuls des **documents de rapport** ont été créés, jamais de fichier de code.

### 0.2 Limites

| Limite | Effet sur l'audit |
|---|---|
| Pas d'accès root (`sudo` demande un mot de passe) | `/etc/sudoers.d` non lisible ; configuration Cloudflare (WAF, MFA, TLS minimum) non vérifiable via API |
| Recherche web indisponible (HTTP 402) | Analyse fondée sur OSV, registre npm, Debian Security Tracker, nodejs.org, GitHub API |
| Aucun dépôt git dans le projet | Provenance du code non traçable |
| Pas d'accès au VPS Contabo | Cause exacte de l'indisponibilité de `seed.bi3lyx.com` non déterminable |
| Pas d'accès à l'API Cloudflare | Règles de cache, WAF et TLS réelles non lisibles |
| Tests non intrusifs uniquement | Pas de confirmation par exploitation des CVE |

---

## 1. Synthèse exécutive

**Aucune porte dérobée, aucun script malveillant, aucune dépendance compromise, aucune vulnérabilité critique exploitable n'a été confirmée dans le périmètre applicatif.**

Le risque résiduel est un risque de **gestion de correctifs** et de **durcissement**, pas une faille applicative :

- Node.js `22.23.4` → `22.23.5` (14 CVE uniques) ;
- nginx `1.26.3-3+deb13u10` → `u11` (9 CVE) ;
- cloudflared `2026.11.0` → `2026.11.1` (`VULN-187395`) ;
- CSP `unsafe-inline`, HSTS `includeSubDomains`, privilèges, rate limiting.

| # | Anomalie | Gravité | Applicabilité réelle |
|---|---|---|---|
| 1 | Node.js 22.23.4 non patché | Moyenne | Faible (pas de HTTP/2 ni TLS Node exposés) |
| 2 | nginx u10 non patché | Moyenne | Nulle aujourd'hui (modules non utilisés) |
| 3 | cloudflared 2026.11.0 non patché | Faible/Moyenne | Faible |
| 4 | CSP `script-src 'unsafe-inline'` | Moyenne | Réelle (défense XSS) |
| 5 | HSTS `includeSubDomains` + `seed` | Moyenne | Réelle (sous-domaines) |
| 6 | cloudflared en root + compte dans `sudo` | Moyenne | Réelle (élévation locale) |
| 7 | Token tunnel en `$1` + doublon | Faible | Réelle (fuite via `ps`) |
| 8 | Absence de rate limiting API | Faible | Réelle (abus) |
| 9 | Cache HTML incohérent | Faible | Réelle (fraîcheur) |
| 10 | nginx `0.0.0.0:80` inutilisé | Faible | Latente |
| 11 | minimatch 10.2.6 / CVE-2026-118764 | Faible | **Non** (dev uniquement) |
| 12 | Paquets `extraneous` sharp WASM | Information | Nulle |
| 13 | Absence de dépôt git | Information | Gouvernance |

---

## 2. Versions installées et candidates

### 2.1 Applicatif et runtime

| Composant | Installé | Candidate / dernière | Écart | Source |
|---|---|---|---|---|
| Next.js | 16.4.6 | 16.4.6 | aucun | npm |
| React | 19.3.1 | 19.3.1 | aucun | npm |
| React DOM | 19.3.1 | 19.3.1 | aucun | npm |
| Bootstrap | 5.3.9 | 5.3.9 | aucun | npm |
| sharp | 0.35.5 | 0.35.5 | aucun | npm |
| Node.js | **22.23.4-1nodesource1** | **22.23.5-1nodesource1** | 1 patch | NodeSource |
| npm | 10.9.9 | 10.9.9 | aucun | NodeSource |

### 2.2 Système

| Paquet | Installé | Candidat | Origine |
|---|---|---|---|
| `nodejs` | **22.23.4-1nodesource1** | **22.23.5-1nodesource1** | NodeSource `node_22.x` |
| `nginx` | **1.26.3-3+deb13u10** | **1.26.3-3+deb13u11** | Debian-Security `trixie` |
| `nginx-common` | **1.26.3-3+deb13u10** | **1.26.3-3+deb13u11** | Debian-Security `trixie` |
| `cloudflared` | **2026.11.0** | **2026.11.1** | `pkg.cloudflare.com` |
| `openssl` | 3.5.7-1~deb13u3 | à jour | Debian |
| `libssl3t64` | 3.5.7-1~deb13u3 | à jour | Debian |
| `certbot` | 4.0.0-2+deb13u1 | à jour | Debian |

### 2.3 Dépendances

| Indicateur | Valeur |
|---|---|
| Lockfile | v3, 510 paquets |
| Intégrité | 510/510 avec `integrity` |
| Dépendances `git:`/`file:`/`link:` | 0 |
| Scripts d'installation | 1 (`fsevents`, optionnel macOS) |
| Paquets de production résolus | 33 |
| Avis OSV en production | **0** |
| `npm audit --omit=dev` | **0** |
| `npm audit` (complet) | **7 modérées, toutes dev** |

---

## 3. CVE Node.js — release 22.23.5

### 3.1 Cadrage

- Version installée : `22.23.4-1nodesource1` (LTS « Jod »).
- Version corrigée : `22.23.5`, publiée le **2026-11-11**, `security: true`.
- Autres lignes corrigées : `24.22.3`, `26.13.1`.
- Le changelog contient **16 lignes de correction** couvrant **14 CVE uniques** : `CVE-2026-123872` apparaît trois fois (trois correctifs TLS distincts).

> **Note de rigueur** : la page d'annonce mentionne aussi `CVE-2026-126051` (High) et `CVE-2026-106071` (Low), **absentes du changelog 22.23.5**. La première concerne 24.x/26.x ; la seconde semble déjà corrigée sur 22.x (release du 2026-10-20). Elles ne sont donc pas comptées dans les 16 correctifs.

### 3.2 Versions affectées / corrigées

| Ligne | Affectée | Corrigée |
|---|---|---|
| 22.x | `< 22.23.5` | `22.23.5` |
| 24.x | `< 24.22.3` | `24.22.3` |
| 26.x | `< 26.13.1` | `26.13.1` |

### 3.3 Liste des 14 CVE

| # | CVE | Sév. | Lignes affectées | Sujet |
|---|---|---|---|---|
| 1 | CVE-2026-123863 | High | 24.x, 26.x | HTTP/2 : en-têtes non libérés à la suppression d'un stream (`~Http2Session` assertion) |
| 2 | CVE-2026-123864 | High | 22.x, 24.x, 26.x | TLS/HTTP : écriture TLS nulle réentrante dans `llhttp_execute()`, fuite de tas |
| 3 | CVE-2026-123865 | High | 22.x, 24.x, 26.x | HTTP/2 : sessions non nettoyées sur erreur de protocole |
| 4 | CVE-2026-123866 | High | 22.x, 24.x, 26.x | HTTP/2 : buffers libérés envoyés au pair (UAF) |
| 5 | CVE-2026-123872 | High | 22.x, 24.x, 26.x | TLS : resumption mTLS sans session id, renegotiation/HRR et resumption changeant le SNI |
| 6 | CVE-2026-123874 | High | 24.x, 26.x | HTTP/2 : UAF de `Http2Stream` (`respondWithFile` reset) |
| 7 | CVE-2026-123828 | Medium | 24.x, 26.x | HTTP/2 : débordement de buffer ALTSVC (origine longue) |
| 8 | CVE-2026-123867 | Medium | 22.x, 24.x, 26.x | TLS : CA de contexte SNI appliquée sans certificat (fail-open mTLS) |
| 9 | CVE-2026-123868 | Medium | 24.x, 26.x | HTTP/2 : DATA entrant non imputé à `maxSessionMemory` |
| 10 | CVE-2026-123871 | Medium | 22.x, 24.x, 26.x | HTTP : identifiants proxy dans les messages d'erreur |
| 11 | CVE-2026-123875 | Medium | 22.x, 24.x, 26.x | HTTP/2 : déréférencement NULL à l'annulation d'un stream |
| 12 | CVE-2026-123877 | Medium | 22.x, 24.x, 26.x | HTTPS : contournement de validation via réutilisation de session inter-politiques |
| 13 | CVE-2026-123829 | Low | 22.x, 24.x, 26.x | Permission Model : fuite de noms de descendants refusés (`fs.watch`) |
| 14 | CVE-2026-123862 | Low | 22.x, 24.x, 26.x | zlib : `params()` puis `destroy()` → assertion non capturable |

### 3.4 Applicabilité au site

Faits de configuration :

- `bi3lyx-website.service` : `HOSTNAME=127.0.0.1`, `PORT=3001`, pas de certificat TLS.
- Le serveur Next.js standalone écoute en **HTTP/1.1 en clair sur loopback**.
- Le TLS public est terminé par **Cloudflare**.
- Aucun `http2`, `https.createServer`, `tls` dans le code.
- Aucun `https.Agent` sortant, aucun proxy HTTP, aucun Permission Model, aucun `zlib.params()`.

| CVE | Chemin d'exposition | Verdict |
|---|---|---|
| 123863, 123865, 123866, 123874, 123875, 123828, 123868 | Serveur HTTP/2 Node | **Non atteignable** (HTTP/1.1) |
| 123864 | Serveur HTTPS Node | **Non atteignable** (pas de TLS Node) |
| 123872, 123867 | Serveur TLS/mTLS Node | **Non atteignable** |
| 123871 | Client proxy Node avec identifiants | **Non atteignable** |
| 123877 | `https.Agent` sortant | **Non atteignable** |
| 123829 | Permission Model + `fs.watch` | **Non utilisé** |
| 123862 | `zlib.params()` + `destroy()` | **Non utilisé** |

> **Conclusion** : aucune CVE Node de cette release n'est exploitable via la surface publique actuelle. Patch recommandé en défense en profondeur.

---

## 4. CVE nginx — `1.26.3-3+deb13u11`

### 4.1 Cadrage

- Source : Debian Security Tracker, paquet `nginx`, release `trixie`.
- Installé : `1.26.3-3+deb13u10`.
- Corrigé : `1.26.3-3+deb13u11` (`trixie-security`).
- Le dépôt `trixie` de base pointe `u7` ; c'est `trixie-security` qui fournit `u11`.

### 4.2 Liste des 9 CVE

| # | CVE | Condition | Impact | Applicable |
|---|---|---|---|---|
| 1 | CVE-2026-113425 | **mail proxy** | Use-after-free, crash, RCE si ASLR désactivé/contourné | **Non** |
| 2 | CVE-2026-118899 | `listen ssl` + **TLSv1.3** | Boucle infinie du worker (DoS) | **Non** |
| 3 | CVE-2026-120967 | `ssl_verify_client on` + **stream** non défaut | Contournement de vérification client | **Non** |
| 4 | CVE-2026-121810 | **HTTP/3** | Use-after-free, redémarrage, RCE potentiel | **Non** |
| 5 | CVE-2026-123007 | **HTTP/2** | Débordement de tas, segfault | **Non** |
| 6 | CVE-2026-123633 | **HTTP/2** + proxy, `worker_connections` bas | Use-after-free | **Non** |
| 7 | CVE-2026-123634 | Proxy + **variables** + SSI/mirror | Use-after-free | **Non** |
| 8 | CVE-2026-123640 | `ngx_stream_ssl_preread_module` | Valeurs forgées, mauvaise sélection | **Non** |
| 9 | CVE-2026-125283 | `try_files` + `alias` + `map` | Segfault (DoS) | **Non** |

### 4.3 Contexte

- Configuration active : reverse-proxy HTTP/1.1 vers `127.0.0.1:3001`, `server_tokens off`.
- nginx **n'est pas dans le chemin public** : le tunnel pointe directement sur `127.0.0.1:3001`.
- Il écoute néanmoins sur `0.0.0.0:80`.

> **Conclusion** : 0 CVE sur 9 applicable à la configuration actuelle. Mise à jour recommandée par précaution.

---

## 5. GHSA-g3hv-75wg-m249 / CVE-2026-118764

### 5.1 Avis

| Champ | Valeur |
|---|---|
| Identifiants | `GHSA-g3hv-75wg-m249` / `CVE-2026-118764` |
| Titre | minimatch has potential denial of service via globparts amplification |
| Publication | 2026-10-30 |
| Sévérité | Modérée |
| CVSS v4 | `AV:N/AC:L/AT:N/PR:N/UI:N/VC:N/VI:N/VA:L` |
| Plage affectée | `>= 7.0.0, < 11.0.1` |
| Version corrigée | `11.0.1` |
| Rapporteur | Reid Downing (b1nv0id) |

### 5.2 Mécanisme

Dans `firstPhasePreProcess()`, avec `optimizationLevel >= 2`, la transformation `**/../` clone une entrée de `globParts` et l'ajoute au même tableau :

```js
parts.splice(gs, 1)
const other = parts.slice(0)
other[gs] = '**'
globParts.push(other)
```

Cette opération est dans une boucle de point fixe `do…while (didSomething)`. Un motif contrôlé par l'attaquant fait croître `globParts`, puis provoque un traitement quadratique en seconde phase → **déni de service CPU**.

### 5.3 Présence dans le projet

| Élément | Constat |
|---|---|
| Version vulnérable | `minimatch@10.2.6`, **imbriquée** sous `node_modules/@typescript-eslint/typescript-estree/node_modules/minimatch` |
| Chaîne | `eslint-config-next@16.4.6 → typescript-eslint@8.72.2 → @typescript-eslint/typescript-estree@8.72.2 → minimatch@10.2.6` |
| `minimatch` racine | `3.1.5` (hors plage affectée) |
| Imports dans le code | **0** |
| Présence dans `.next/standalone` | **Absente** |
| `npm audit --omit=dev` | **0** |

### 5.4 Le projet est-il concerné ?

**Non, pas en production.** Trois raisons cumulatives :

1. **Dev uniquement** : la chaîne ESLint/TypeScript-ESLint est absente du build standalone.
2. **Aucun chemin réseau** : le glob provient de la configuration de lint, pas d'une requête HTTP.
3. **Condition supplémentaire** : `optimizationLevel >= 2` ; le réglage de `typescript-estree` n'a pas été vérifié (hypothèse : valeur par défaut).

**Risque résiduel** : ralentissement local d'un développeur ou d'une CI si un motif malveillant est linté. Impact limité à la machine de développement.

**Correctif** : `typescript-eslint@8.73.0` (dépend de `minimatch ^11.0.1`). Non urgent.

---

## 6. Scripts et fichiers suspects

**Aucun élément malveillant confirmé.**

| Contrôle | Résultat |
|---|---|
| `eval`, `new Function`, `child_process`, `exec`/`spawn` | aucun |
| `atob`, `Buffer.from(..., 'base64')`, `fromCharCode` | aucun |
| Obfuscation | aucune |
| Secrets (PEM, `eyJ`, `AKIA`, `ghp_`, `sk-`, mots de passe) | aucun |
| Dépendances `git:`/`file:`/`link:` | aucune |
| Intégrité lockfile | 510/510 |
| Scripts d'installation | `fsevents` seul (macOS) |
| `.npmrc`, `.env.local` | absents |
| SUID / world-writable | aucun |
| Source maps en production | 0 dans `.next/static` |
| `dangerouslySetInnerHTML` | JSON-LD statique uniquement |
| Entrées utilisateur persistées | aucune |
| Slugs | validés par tables |
| Redirection locale | validée par `isLocale` |

Points d'attention non malveillants :

- `setup-cloudflare-tunnel.sh` accepte le token en `$1` (visible via `ps`/historique).
- `enable-https.sh` : `certbot --register-unsafely-without-email`.
- `cloudflared-update.timer` : `cloudflared update` en root quotidien.
- Paquets `extraneous` : `@emnapi/runtime@1.11.3`, `@img/sharp-wasm32@0.35.5`.

---

## 7. Tests HTTP — commandes et résultats

### 7.1 Page principale

```bash
curl -sS -D - -o /dev/null --max-time 20 https://bi3lyx.com/fr
```

```
HTTP/2 200
content-type: text/html; charset=utf-8
cache-control: s-maxage=31536000
content-security-policy: default-src 'self'; base-uri 'self'; object-src 'none';
  frame-ancestors 'none'; form-action 'self'; script-src 'self' 'unsafe-inline';
  style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:;
  connect-src 'self'; manifest-src 'self'
cross-origin-opener-policy: same-origin
cross-origin-resource-policy: same-origin
permissions-policy: camera=(), microphone=(), geolocation=(), payment=()
referrer-policy: strict-origin-when-cross-origin
strict-transport-security: max-age=31536000; includeSubDomains
x-content-type-options: nosniff
x-frame-options: DENY
x-nextjs-cache: HIT
x-nextjs-prerender: 1
cf-cache-status: DYNAMIC
server: cloudflare
alt-svc: h3=":443"; ma=86400
```

### 7.2 Redirections

| URL | Code | Destination |
|---|---|---|
| `https://bi3lyx.com/` | 307 | `https://bi3lyx.com/en` |
| `https://www.bi3lyx.com/` | 301 | `https://bi3lyx.com/` |
| `http://bi3lyx.com/` | 301 | `https://bi3lyx.com/` |

### 7.3 API `/api/status`

```bash
curl -sS -D - -o /dev/null --max-time 20 https://bi3lyx.com/api/status
```

```
HTTP/2 200
content-type: application/json
cache-control: no-store
x-content-type-options: nosniff
content-security-policy: ...
cross-origin-opener-policy: same-origin
referrer-policy: strict-origin-when-cross-origin
strict-transport-security: max-age=31536000; includeSubDomains
x-frame-options: DENY
cf-cache-status: DYNAMIC
server: cloudflare
```

Méthodes :

| Méthode | Code |
|---|---|
| GET | 200 |
| HEAD | 200 |
| POST | 405 |
| PUT | 405 |
| DELETE | 405 |
| PATCH | 405 |
| OPTIONS | 204 |

Validation `locale` :

| Requête | Code |
|---|---|
| `/api/status` | 200 |
| `?locale=fr` | 200 |
| `?locale=en` | 200 |
| `?locale=xx` | 400 |
| `?locale=fr&locale=xx` | 200 (première valeur) |

Aucun en-tête CORS. Aucun rate limiting observé.

### 7.4 Erreurs, traversée, méthodes exotiques

| Test | Résultat |
|---|---|
| `/fr/page-inexistante` | `404`, 9 057 octets, pas de stack trace |
| `/fr/%2e%2e/%2e%2e/etc/passwd` | `400`, 155 octets |
| `/_next/static/../../etc/passwd` | `404` |
| `/fr/actualites/../../etc/passwd` | `404` |
| `TRACE` | `405` |
| `TRACK` | `400` |
| `CONNECT` | `400` |

Aucune occurrence de `stack`, `node_modules` ou `/home/khaled` dans la page 404.

### 7.5 Optimiseur d'images

| Requête | Code |
|---|---|
| `/_next/image?url=https%3A%2F%2Fexample.com%2Fx.png&w=64&q=75` | `400` |
| `/_next/image?url=%2Ficon.svg&w=64&q=75` | `400` |

Aucune récupération distante ni rendu SVG observé.

### 7.6 `robots.txt`

```
User-Agent: *
Allow: /
Disallow: /api/
Host: https://bi3lyx.com
```

---

## 8. Tests TLS — commandes et résultats

```bash
for v in tls1 tls1_1 tls1_2 tls1_3; do
  openssl s_client -connect bi3lyx.com:443 -servername bi3lyx.com -"$v" </dev/null
done
```

| Version | Résultat |
|---|---|
| TLS 1.0 | refusé |
| TLS 1.1 | refusé |
| TLS 1.2 | accepté |
| TLS 1.3 | accepté |

| Version | Cipher négocié |
|---|---|
| TLS 1.2 | `ECDHE-ECDSA-CHACHA20-POLY1305` |
| TLS 1.3 | `TLS_AES_256_GCM_SHA384` |

Certificat :

```
subject   = CN=bi3lyx.com
issuer    = C=US, O=Let's Encrypt, CN=YE2
notBefore = Nov 13 10:19:17 2026 GMT
notAfter  = Feb 11 10:19:16 2027 GMT
SAN       = DNS:*.bi3lyx.com, DNS:bi3lyx.com
```

---

## 9. En-têtes de sécurité — évaluation

| En-tête | Valeur | Évaluation |
|---|---|---|
| `Content-Security-Policy` | `default-src 'self'` ; `script-src 'self' 'unsafe-inline'` ; `object-src 'none'` ; `frame-ancestors 'none'` ; `base-uri 'self'` ; `form-action 'self'` ; `connect-src 'self'` | Bonne base ; **`unsafe-inline`** affaiblit la protection XSS |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | Bon ; `preload` absent ; sous-domaines à valider |
| `X-Frame-Options` | `DENY` | Bon |
| `X-Content-Type-Options` | `nosniff` | Bon |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Bon |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` | Bon |
| `Cross-Origin-Opener-Policy` | `same-origin` | Bon |
| `Cross-Origin-Resource-Policy` | `same-origin` | Bon |
| `Server` | `cloudflare` | Pas de version applicative |
| `X-Powered-By` | absent | Bon |
| `Alt-Svc` | `h3=":443"` | HTTP/3 via Cloudflare |

---

## 10. `seed.bi3lyx.com` — analyse

### 10.1 Constats

| Test | Commande | Résultat |
|---|---|---|
| Résolution | `getent ahostsv4 seed.bi3lyx.com` | `92.119.129.173` |
| Apex | `getent ahostsv4 bi3lyx.com` | `104.21.22.48`, `172.67.202.239` (Cloudflare) |
| `www` | `getent ahostsv4 www.bi3lyx.com` | idem Cloudflare |
| ICMP | `ping -c 2 -W 2 92.119.129.173` | 2/2 réponses, RTT ~15 ms |
| TCP 80 | `/dev/tcp/92.119.129.173/80` | **timeout** |
| TCP 443 | `/dev/tcp/92.119.129.173/443` | **timeout** |
| HTTP | `curl http://seed.bi3lyx.com/` | `000` après 15 s |
| HTTPS | `curl https://seed.bi3lyx.com/` | `000` après 12 s (exit 28) |
| TLS | `openssl s_client -connect seed.bi3lyx.com:443` | aucun handshake |

### 10.2 Interprétation

- `seed` **ne passe pas par Cloudflare** (IP propre).
- La machine **répond à l'ICMP** : hôte joignable.
- Les ports **80/443 timeout sans RST** : paquets silencieusement ignorés.
- Aucun handshake TLS possible.

### 10.3 Causes possibles

1. **Pare-feu `DROP`** sur 80/443 (le plus probable : timeout sans RST).
2. **Aucun service en écoute**, avec politique par défaut en `DROP`.
3. **Service arrêté** (conteneur, unité systemd).
4. **Filtrage amont** du fournisseur (moins probable, ICMP passe).

### 10.4 Non conclu

Sans accès au VPS ou à `seed`, impossible de distinguer pare-feu et service absent. Aucun scan intrusif effectué.

### 10.5 Conséquence HSTS

`includeSubDomains` est envoyé par le site principal. Si `seed` était servi en HTTP, les navigateurs ayant vu l'en-tête refuseraient la connexion en clair. Impact nul aujourd'hui (service injoignable), mais à valider avant `preload`.

---

## 11. Paquets APT en attente

```bash
apt-cache policy nodejs nginx nginx-common cloudflared
apt-get -s upgrade
```

| Paquet | Installé | Candidat |
|---|---|---|
| `nodejs` | `22.23.4-1nodesource1` | `22.23.5-1nodesource1` |
| `nginx` | `1.26.3-3+deb13u10` | `1.26.3-3+deb13u11` |
| `nginx-common` | `1.26.3-3+deb13u10` | `1.26.3-3+deb13u11` |
| `cloudflared` | `2026.11.0` | `2026.11.1` |

Aucune mise à jour appliquée. `apt-get -s` est une simulation.

---

## 12. Journal complet des tests

### 12.1 Local (lecture seule)

| Test | Commande | Résultat | Limitation |
|---|---|---|---|
| Arborescence | `find app components lib deploy` | 1 route API, 0 server action, 0 middleware | — |
| Versions | `node -v`, `npm -v`, `nginx -v`, `cloudflared --version`, `openssl version` | 22.23.4 / 10.9.9 / 1.26.3 / 2026.11.0 / 3.5.7 | — |
| Audit npm | `npm audit --json` | 7 moderate (dev) | Base npm |
| Audit prod | `npm audit --omit=dev --json` | 0 | — |
| Arbre prod | `npm ls --omit=dev --all --json` | 33 paquets | — |
| OSV batch | `POST api.osv.dev/v1/querybatch` | 0 avis / 33 | OSV |
| OSV unitaire | `GET /v1/vulns/GHSA-g3hv-75wg-m249` | CVSS v4, fix 11.0.1 | — |
| Lockfile | script Python | 510 paquets, 0 sans `integrity` | — |
| Scripts install | `hasInstallScript` | `fsevents` seul | — |
| Secrets | grep motifs | aucun | Motifs connus |
| Code dangereux | grep `eval`/`atob`/`exec` | aucun | Statique |
| Deps git/file | script Python | aucune | — |
| SUID/world-writable | `find -perm` | aucun | — |
| Source maps | `find .next/static -name '*.map'` | 0 | — |
| DevDeps standalone | `test -e` | absentes | — |
| Timers | `systemctl list-timers` | standards | — |
| Cron | `crontab -l` | aucun | — |
| Paquets extraneous | `npm ls --depth=0` | 2 (`@emnapi/runtime`, `@img/sharp-wasm32`) | — |

### 12.2 Réseau

| Test | Commande | Résultat | Limitation |
|---|---|---|---|
| En-têtes HTML | `curl -D -` | voir §7.1 | Point de vue externe |
| API méthodes | `curl -X` | 200/405/204 | — |
| API locale | `curl "?locale="` | 400 sur `xx` | — |
| 404 | `curl` | 404, 9 057 o | — |
| Traversée | `curl --path-as-is` | 400/404 | Tests basiques |
| TRACE/TRACK/CONNECT | `curl -X` | 405/400/400 | — |
| Image optimizer | `curl /_next/image` | 400/400 | — |
| Redirections | `curl -w '%{redirect_url}'` | 307/301/301 | — |
| TLS | `openssl s_client` | 1.2/1.3 seulement | Edge Cloudflare |
| Certificat | `openssl x509` | LE, 2027-02-11 | — |
| `seed` DNS | `getent` | 92.119.129.173 | — |
| `seed` ICMP | `ping` | OK | — |
| `seed` TCP | `/dev/tcp` | timeout 80/443 | Pas de scan complet |
| `seed` HTTP(S) | `curl` | timeout | — |

### 12.3 Externe

| Test | Source | Résultat |
|---|---|---|
| CVE nginx | Debian Security Tracker (`data/json`) | 9 CVE pour u11 |
| CVE Node | `nodejs.org/en/blog/release/v22.23.5` | 16 correctifs, 14 CVE |
| Lignes affectées | `nodejs.org/en/blog/vulnerability/november-2026-security-releases` | 22.x/24.x/26.x selon CVE |
| cloudflared | GitHub API `releases/tag/2026.11.1` + `compare` | 5 commits, `VULN-187395` |
| APT | `apt-cache policy`, `apt-get -s upgrade` | 4 paquets |

### 12.4 Non testé

- Exploitation réelle des CVE, fuzzing, tests d'intrusion.
- Scan de ports étendu du VPS.
- `/etc/sudoers.d` (root requis).
- API Cloudflare (WAF, MFA, TLS minimum, cache rules).
- Recherche web (HTTP 402).
- Contenu de `seed.bi3lyx.com` (hors périmètre, injoignable).
- Provenance git (aucun dépôt).

---

## 13. Faits vs hypothèses

**Faits confirmés** :

- Versions installées et candidates ; CVE et plages corrigées.
- Absence d'avis OSV sur les 33 paquets de production.
- Absence de secrets, scripts suspects, obfuscation, dépendances git/file.
- Codes HTTP, en-têtes, méthodes, validation locale.
- TLS 1.0/1.1 refusés, 1.2/1.3 acceptés ; certificat valide.
- Traversée bloquée ; 404 sans stack trace ; source maps absentes.
- Rate limiting absent ; token en `$1` ; cloudflared root ; nginx hors chemin public.
- `seed` joignable en ICMP mais pas en TCP ; `cf-cache-status: DYNAMIC`.

**Hypothèses** :

- Non-exploitabilité des CVE Node : déduite de la configuration, non testée par exploitation.
- `optimizationLevel >= 2` non vérifié dans `typescript-estree`.
- Cause exacte de l'indisponibilité de `seed` : pare-feu `DROP` le plus probable, non confirmé.
- Configuration Cloudflare réelle non lue.
- Politique `unattended-upgrades` non confirmée.

---

## 14. Correctifs recommandés (aucun appliqué)

| Priorité | Action | Référence |
|---|---|---|
| 1 | Node.js `22.23.4 → 22.23.5` | 14 CVE, release 2026-11-11 |
| 2 | nginx `u10 → u11` | 9 CVE |
| 3 | cloudflared `2026.11.0 → 2026.11.1` | `VULN-187395` |
| 4 | CSP : nonce/hash au lieu de `unsafe-inline` | `next.config.ts` |
| 5 | Valider `seed` avant `includeSubDomains`/`preload` | HSTS |
| 6 | Utilisateur dédié pour cloudflared ; revoir `sudo` | systemd |
| 7 | Token tunnel via fichier/stdin, supprimer le doublon | scripts |
| 8 | Rate limiting sur `/api/status` | Cloudflare/middleware |
| 9 | Aligner `Cache-Control` HTML | en-têtes |
| 10 | Restreindre nginx `0.0.0.0:80` | nginx |
| 11 | `typescript-eslint@8.73.0` (dev) | CVE-2026-118764 |
| 12 | Nettoyer les paquets extraneous | hygiène |
| 13 | Initialiser git | gouvernance |

---

## 15. Vérification de complétude du rapport

| Exigence | Section | État |
|---|---|---|
| Toutes les CVE Node.js (14 uniques, 16 correctifs) | §3.3 | ✅ |
| Versions affectées et corrigées Node | §3.2 | ✅ |
| Les 9 CVE nginx `deb13u11` | §4.2 | ✅ |
| Analyse GHSA-g3hv-75wg-m249 / CVE-2026-118764 | §5 | ✅ |
| Conclusion sur la concernance réelle du projet | §5.4 | ✅ |
| Résultats HTTP détaillés | §7 | ✅ |
| Résultats TLS détaillés | §8 | ✅ |
| En-têtes de sécurité | §9 | ✅ |
| Explication `seed.bi3lyx.com` | §10 | ✅ |
| Les 4 paquets APT en attente | §11 | ✅ |
| Commandes exécutées | §12 | ✅ |
| Résultats des commandes | §12 + §7-§11 | ✅ |
| Limitations | §0.2 + §12.4 | ✅ |
| Faits vs hypothèses | §13 | ✅ |
| Versions installées et candidates | §2 | ✅ |
| Absence de modification | §0.1 | ✅ |

---

## 16. Conclusion

Le site BI3LYX ne présente **aucune compromission, porte dérobée ou vulnérabilité critique exploitable** dans son périmètre applicatif. Les 14 CVE Node et les 9 CVE nginx sont réelles mais **non atteignables** par la surface actuelle (HTTP/1.1 loopback, pas de TLS Node, nginx hors chemin public). La CVE minimatch est **strictement de développement**.

Actions utiles : appliquer les trois patches système, durcir la CSP, trancher le cas `seed`, réduire les privilèges.

**Aucune modification n'a été effectuée. Toute application nécessite une autorisation explicite.**

---

*Sources : code local, `package-lock.json`, `npm audit`, `api.osv.dev`, `security-tracker.debian.org`, `nodejs.org` (blog release + vulnerability), `api.github.com` (cloudflared), tests `curl`/`openssl`.*
