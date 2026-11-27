# Rapport d'audit de sécurité — BI3LYX Website (version détaillée)

**Date** : 20 novembre 2026
**Périmètre** : `/home/khaled/BI3LYX-WEBSITE` — code, API, dépendances, runtime Node.js, cloudflared, nginx local, TLS public.
**Mode** : lecture seule intégrale.
**Fichier** : nouveau document, aucune modification de l'existant.

---

## 0. Garanties et limites

### 0.1 Ce qui n'a pas été fait

- Aucun fichier de code, de configuration ou de dépendance modifié.
- Aucune installation, suppression, mise à jour (`npm`, `apt`, `cloudflared update`).
- Aucune correction appliquée, aucun redémarrage de service.
- Aucun déploiement.
- Aucune action sur le VPS, BI3LYX Core, la blockchain, `seed.bi3lyx.com` ou les autres projets.
- Aucun secret, token ou clé privée affiché.
- Aucun test d'exploitation, fuzzing ou test d'intrusion actif.

### 0.2 Limites

| Limite | Conséquence |
|---|---|
| Pas d'accès root (`sudo` avec mot de passe) | `/etc/sudoers.d` non lisible ; config Cloudflare (WAF, MFA, TLS min.) non vérifiable |
| Recherche web indisponible (HTTP 402) | Analyse fondée sur OSV, npm, Debian Tracker, nodejs.org, GitHub API |
| Pas de dépôt git | Provenance du code non traçable |
| Pas d'accès au VPS Contabo | Cause exacte de l'indisponibilité de `seed` non déterminable |
| Pas d'accès à l'API Cloudflare | Règles de cache/WAF réelles non lisibles |

---

## 1. Synthèse

Aucune porte dérobée, aucun script malveillant, aucune dépendance compromise, aucune vulnérabilité critique exploitable **dans le périmètre applicatif**.

Le risque résiduel est un risque de **patch management** :

- Node.js 22.23.4 → 22.23.5 (14 CVE uniques, dont 6 High sur la ligne 22.x selon l'annonce Node) ;
- nginx u10 → u11 (9 CVE, dont aucune applicable à la configuration actuelle) ;
- cloudflared 2026.11.0 → 2026.11.1 (`VULN-187395`) ;
- durcissements : CSP, HSTS/sous-domaines, privilèges, rate limiting.

| # | Anomalie | Gravité | Applicabilité réelle |
|---|---|---|---|
| 1 | Node.js 22.23.4 | Moyenne | Faible (pas de serveur HTTP/2/TLS Node exposé) |
| 2 | nginx u10 | Moyenne | Nulle aujourd'hui (modules non utilisés) |
| 3 | cloudflared 2026.11.0 | Faible/Moyenne | Faible |
| 4 | CSP `unsafe-inline` | Moyenne | Réelle (défense XSS) |
| 5 | HSTS `includeSubDomains` | Moyenne | Réelle (impact sous-domaines) |
| 6 | cloudflared root + user sudo | Moyenne | Réelle (élévation locale) |
| 7 | Token tunnel en `$1` | Faible | Réelle (fuite via `ps`) |
| 8 | Pas de rate limit API | Faible | Réelle (abus) |
| 9 | Cache HTML incohérent | Faible | Réelle (fraîcheur) |
| 10 | nginx `0.0.0.0:80` | Faible | Latente |
| 11 | minimatch 10.2.6 | Faible | **Non** (dev uniquement) |
| 12 | Paquets extraneous | Information | Nulle |
| 13 | Pas de git | Information | Gouvernance |

---

## 2. Inventaire

| Composant | Version | Dernière | Écart |
|---|---|---|---|
| Next.js | 16.4.6 | 16.4.6 | aucun |
| React / React DOM | 19.3.1 / 19.3.1 | 19.3.1 | aucun |
| Bootstrap | 5.3.9 | 5.3.9 | aucun |
| sharp | 0.35.5 | 0.35.5 | aucun |
| Node.js | 22.23.4 | 22.23.5 (ligne 22) | **1 patch** |
| npm | 10.9.9 | 10.9.9 | aucun |
| nginx / nginx-common | 1.26.3-3+deb13u10 | u11 | **1 révision** |
| cloudflared | 2026.11.0 | 2026.11.1 | **1 patch** |
| OpenSSL / libssl3t64 | 3.5.7-1~deb13u3 | à jour | aucun |
| certbot | 4.0.0-2+deb13u1 | à jour | aucun |
| Lockfile | v3, 510 paquets, 100 % `integrity` | — | — |

---

## 3. Node.js — les 16 correctifs de la 22.23.5

### 3.1 Cadrage

- Version installée : **22.23.4-1nodesource1** (NodeSource), ligne LTS « Jod ».
- Version corrigée : **22.23.5**, publiée le **2026-11-11**, marquée `security: true`.
- Autres lignes corrigées le même jour : **24.22.3** et **26.13.1**.
- Le changelog 22.23.5 contient **16 lignes de correction** couvrant **14 CVE uniques** : `CVE-2026-123872` apparaît trois fois (trois correctifs TLS distincts).

> **Précision importante** : la page d'annonce Node.js mentionne aussi `CVE-2026-126051` (High) et `CVE-2026-106071` (Low), **absentes du changelog 22.23.5**. La première concerne les lignes 24.x/26.x ; la seconde semble déjà corrigée sur 22.x (release du 2026-10-20). Elles ne sont donc pas comptées dans les 16 correctifs de la 22.23.5.

### 3.2 Tableau des 16 correctifs

| # | CVE | Sév. | Correctif | Lignes affectées (annonce) | Sujet |
|---|---|---|---|---|---|
| 1 | CVE-2026-123863 | High | 22.23.5 | 24.x, 26.x | HTTP/2 : fuite d'en-têtes à la suppression d'un stream (`~Http2Session` assertion) |
| 2 | CVE-2026-123864 | High | 22.23.5 | 22.x, 24.x, 26.x | TLS/HTTP : écriture TLS nulle réentrante dans `llhttp_execute()`, fuite de tas |
| 3 | CVE-2026-123865 | High | 22.23.5 | 22.x, 24.x, 26.x | HTTP/2 : sessions non nettoyées sur erreur de protocole |
| 4 | CVE-2026-123866 | High | 22.23.5 | 22.x, 24.x, 26.x | HTTP/2 : buffers libérés envoyés au pair (UAF) |
| 5 | CVE-2026-123872 | High | 22.23.5 | 22.x, 24.x, 26.x | TLS : resumption mTLS sans session id, renegotiation/HRR changeant le SNI, resumption changeant le SNI |
| 6 | CVE-2026-123874 | High | 22.23.5 | 24.x, 26.x | HTTP/2 : UAF de `Http2Stream` (`respondWithFile` reset) |
| 7 | CVE-2026-123828 | Medium | 22.23.5 | 24.x, 26.x | HTTP/2 : débordement de buffer ALTSVC (origine longue) |
| 8 | CVE-2026-123867 | Medium | 22.23.5 | 22.x, 24.x, 26.x | TLS : CA de contexte SNI appliquée sans certificat (fail-open mTLS) |
| 9 | CVE-2026-123868 | Medium | 22.23.5 | 24.x, 26.x | HTTP/2 : DATA entrant non imputé à `maxSessionMemory` |
| 10 | CVE-2026-123871 | Medium | 22.23.5 | 22.x, 24.x, 26.x | HTTP : identifiants proxy dans les messages d'erreur |
| 11 | CVE-2026-123875 | Medium | 22.23.5 | 22.x, 24.x, 26.x | HTTP/2 : déréférencement NULL à l'annulation d'un stream |
| 12 | CVE-2026-123877 | Medium | 22.23.5 | 22.x, 24.x, 26.x | HTTPS : contournement de validation via réutilisation de session inter-politiques |
| 13 | CVE-2026-123829 | Low | 22.23.5 | 22.x, 24.x, 26.x | Permission Model : fuite de noms de descendants refusés (`fs.watch`) |
| 14 | CVE-2026-123862 | Low | 22.23.5 | 22.x, 24.x, 26.x | zlib : `params()` puis `destroy()` → assertion non capturable |

### 3.3 Versions affectées / corrigées

| Ligne | Affectée | Corrigée |
|---|---|---|
| 22.x | `< 22.23.5` | `22.23.5` |
| 24.x | `< 24.22.3` | `24.22.3` |
| 26.x | `< 26.13.1` | `26.13.1` |

### 3.4 Applicabilité au site BI3LYX (analyse)

Faits de configuration :

- `bi3lyx-website.service` : `HOSTNAME=127.0.0.1`, `PORT=3001`, pas de certificat TLS.
- Le serveur Next.js standalone écoute donc en **HTTP/1.1 en clair sur loopback**.
- Le TLS public est terminé par **Cloudflare**, pas par Node.
- Aucun serveur `http2`, aucun `https.createServer`, aucun `tls` dans le code applicatif.
- Aucun client `https.Agent`, aucun proxy HTTP configuré, aucun usage du Permission Model, aucun `zlib.params()`.

Conséquences (hypothèses raisonnées, non exploitées) :

| CVE | Chemin d'exposition | Verdict |
|---|---|---|
| 123863, 123865, 123866, 123874, 123875, 123828, 123868 | Serveur HTTP/2 Node | **Non atteignable** (HTTP/1.1 seulement) |
| 123864 | Serveur HTTPS Node (écriture TLS nulle) | **Non atteignable** (pas de TLS Node) |
| 123872, 123867 | Serveur TLS/mTLS Node | **Non atteignable** |
| 123871 | Client proxy Node avec identifiants | **Non atteignable** (pas de proxy configuré) |
| 123877 | `https.Agent` sortant | **Non atteignable** (aucun appel sortant dans le code) |
| 123829 | Permission Model + `fs.watch` récursif | **Non utilisé** |
| 123862 | `zlib.params()` + `destroy()` | **Non utilisé** |

> **Conclusion** : aucune CVE Node de cette release n'est exploitable via la surface publique actuelle. Le patch reste recommandé (défense en profondeur, futures évolutions, autres consommateurs du runtime).

---

## 4. nginx — les 9 CVE de `1.26.3-3+deb13u11`

### 4.1 Source et versions

- Tracker Debian, paquet source `nginx`, release `trixie`.
- Version installée : `1.26.3-3+deb13u10`.
- Version corrigée : `1.26.3-3+deb13u11` (dépôt `trixie-security`).
- Le dépôt `trixie` de base pointe `1.26.3-3+deb13u7` ; c'est `trixie-security` qui fournit `u11`.

### 4.2 Tableau

| # | CVE | Condition d'exploitation | Impact | Applicable ici ? |
|---|---|---|---|---|
| 1 | CVE-2026-113425 | Configuration **mail proxy** | Use-after-free, crash, RCE si ASLR désactivé/contourné | **Non** (pas de bloc mail) |
| 2 | CVE-2026-118899 | `listen ... ssl` + **TLSv1.3** dans `http` | Boucle infinie du worker (DoS) | **Non** (aucun `listen ssl`) |
| 3 | CVE-2026-120967 | `ssl_verify_client on` sur un virtual server **stream** non défaut | Contournement de vérification de certificat client | **Non** (pas de stream, pas de mTLS) |
| 4 | CVE-2026-121810 | **HTTP/3** | Use-after-free, redémarrage, RCE potentiel | **Non** (pas de HTTP/3) |
| 5 | CVE-2026-123007 | **HTTP/2** | Débordement de tas, segfault | **Non** (HTTP/1.1 seulement) |
| 6 | CVE-2026-123633 | **HTTP/2** client + proxy, `worker_connections` bas | Use-after-free | **Non** |
| 7 | CVE-2026-123634 | Proxy avec nom de serveur à **variables** + SSI/mirror | Use-after-free | **Non** (proxy statique) |
| 8 | CVE-2026-123640 | `ngx_stream_ssl_preread_module` | Valeurs forgées, mauvaise sélection de virtual server | **Non** (pas de stream) |
| 9 | CVE-2026-125283 | `try_files` + `alias` + variable `map` | Segfault (DoS) | **Non** (pas de `try_files`/`alias`) |

### 4.3 Contexte

- La configuration active est un reverse-proxy HTTP/1.1 vers `127.0.0.1:3001`, avec `server_tokens off`.
- nginx **n'est pas dans le chemin public** : le tunnel Cloudflare pointe directement sur `127.0.0.1:3001`.
- Il écoute néanmoins sur `0.0.0.0:80` (voir §9).

> **Conclusion** : 0 CVE sur 9 est applicable à la configuration actuelle. La mise à jour reste recommandée pour éviter une régression si TLS/HTTP2/stream étaient activés plus tard.

---

## 5. GHSA-g3hv-75wg-m249 / CVE-2026-118764 — analyse complète

### 5.1 L'avis

| Champ | Valeur |
|---|---|
| Identifiants | `GHSA-g3hv-75wg-m249` / `CVE-2026-118764` |
| Titre | minimatch has potential denial of service via globparts amplification |
| Publié | 2026-10-30 |
| Sévérité | Modérée |
| CVSS v4 | `AV:N/AC:L/AT:N/PR:N/UI:N/VC:N/VI:N/VA:L` |
| Plage affectée | `>= 7.0.0, < 11.0.1` |
| Version corrigée | `11.0.1` |
| Rapporteur | Reid Downing (b1nv0id) |
| Fichiers | `src/index.ts` 690-770 et 780-796 |

### 5.2 Mécanisme

Dans `firstPhasePreProcess()`, lorsque `optimizationLevel >= 2`, la transformation `**/../` clone une entrée de `globParts` et ajoute le clone au même tableau :

```js
parts.splice(gs, 1)
const other = parts.slice(0)
other[gs] = '**'
globParts.push(other)
```

Cette opération est dans une boucle de point fixe `do…while (didSomething)`. Un motif contrôlé par l'attaquant provoque une croissance des `globParts`, puis un traitement quadratique en seconde phase → **déni de service par consommation CPU**.

### 5.3 Présence dans le projet

| Élément | Constat |
|---|---|
| Version vulnérable | `minimatch@10.2.6`, **imbriquée** sous `node_modules/@typescript-eslint/typescript-estree/node_modules/minimatch` |
| Chaîne | `eslint-config-next@16.4.6 → typescript-eslint@8.72.2 → @typescript-eslint/typescript-estree@8.72.2 → minimatch@10.2.6` |
| `minimatch` à la racine | `3.1.5` (hors plage affectée) |
| Imports dans le code | **0** (`grep` sur `app/`, `components/`, `lib/`, `next.config.ts`) |
| Présence en production | **Absente** de `.next/standalone` |
| `npm audit --omit=dev` | **0 vulnérabilité** |

### 5.4 Le projet est-il réellement concerné ?

**Non, pas en production.** Trois raisons cumulatives :

1. **Dépendance de développement uniquement** : `minimatch@10.2.6` n'existe que dans la chaîne ESLint/TypeScript-ESLint, absente du build standalone.
2. **Aucun chemin d'entrée réseau** : le motif glob provient de la configuration de lint, pas d'une requête HTTP. Aucune API n'expose de glob.
3. **Condition d'exploitation supplémentaire** : il faut `optimizationLevel >= 2`. Le réglage utilisé par `typescript-estree` n'a pas été vérifié (hypothèse : valeur par défaut), ce qui réduit encore la probabilité.

**Risque résiduel** : un développeur ou une CI qui lancerait `npm run lint` sur un motif malveillant pourrait subir un ralentissement local. Impact limité à la machine de développement.

**Correctif** : `typescript-eslint@8.73.0`, qui dépend de `minimatch ^11.0.1`. À appliquer hors production, sans urgence.

---

## 6. Tests HTTP — commandes et résultats bruts

Toutes les requêtes sont non intrusives (GET/HEAD/OPTIONS et méthodes invalides).

### 6.1 Page principale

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

### 6.2 Redirections

| URL | Code | Destination |
|---|---|---|
| `https://bi3lyx.com/` | 307 | `https://bi3lyx.com/en` |
| `https://www.bi3lyx.com/` | 301 | `https://bi3lyx.com/` |
| `http://bi3lyx.com/` | 301 | `https://bi3lyx.com/` |

Observation : la réponse 301 de `www` ne portait pas d'en-tête HSTS dans ce test (redirection probablement gérée par Cloudflare). Impact faible, à confirmer côté configuration Cloudflare.

### 6.3 API `/api/status`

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

Validation du paramètre `locale` :

| Requête | Code |
|---|---|
| `/api/status` | 200 |
| `?locale=fr` | 200 |
| `?locale=en` | 200 |
| `?locale=xx` | 400 |
| `?locale=fr&locale=xx` | 200 (première valeur) |

Aucun en-tête CORS (`Access-Control-*`) observé. Aucun rate limiting observé.

### 6.4 Erreurs, traversée et méthodes exotiques

| Test | Commande | Résultat |
|---|---|---|
| 404 | `curl --path-as-is https://bi3lyx.com/fr/page-inexistante` | `404`, 9 057 octets, pas de stack trace |
| Traversée encodée | `/fr/%2e%2e/%2e%2e/etc/passwd` | `400`, 155 octets |
| Traversée `_next` | `/_next/static/../../etc/passwd` | `404` |
| Traversée actualités | `/fr/actualites/../../etc/passwd` | `404` |
| TRACE | `curl -X TRACE` | `405` |
| TRACK | `curl -X TRACK` | `400` |
| CONNECT | `curl -X CONNECT` | `400` |

Recherche de fuite dans la page 404 : aucune occurrence de `stack`, `node_modules` ou `/home/khaled`.

### 6.5 Optimiseur d'images (SSRF)

| Requête | Code |
|---|---|
| `/_next/image?url=https%3A%2F%2Fexample.com%2Fx.png&w=64&q=75` | `400` |
| `/_next/image?url=%2Ficon.svg&w=64&q=75` | `400` |

Aucune récupération distante ni rendu SVG observé.

### 6.6 `robots.txt`

```
User-Agent: *
Allow: /
Disallow: /api/
Host: https://bi3lyx.com
```

---

## 7. Tests TLS — commandes et résultats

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

Ciphers négociés :

| Version | Cipher |
|---|---|
| TLS 1.2 | `ECDHE-ECDSA-CHACHA20-POLY1305` |
| TLS 1.3 | `TLS_AES_256_GCM_SHA384` |

Certificat :

```
subject = CN=bi3lyx.com
issuer  = C=US, O=Let's Encrypt, CN=YE2
notBefore = Nov 13 10:19:17 2026 GMT
notAfter  = Feb 11 10:19:16 2027 GMT
SAN = DNS:*.bi3lyx.com, DNS:bi3lyx.com
```

Conclusion : TLS moderne, PFS, pas de protocoles obsolètes, certificat valide et couvrant apex + wildcard.

---

## 8. En-têtes de sécurité — évaluation

| En-tête | Valeur | Évaluation |
|---|---|---|
| `Content-Security-Policy` | `default-src 'self'` ; `script-src 'self' 'unsafe-inline'` ; `style-src 'self' 'unsafe-inline'` ; `object-src 'none'` ; `frame-ancestors 'none'` ; `base-uri 'self'` ; `form-action 'self'` ; `img-src 'self' data: blob:` ; `font-src 'self' data:` ; `connect-src 'self'` ; `manifest-src 'self'` | Bonne base ; **`unsafe-inline` sur les scripts** affaiblit la protection XSS |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | Bon ; `preload` absent ; `includeSubDomains` à valider |
| `X-Frame-Options` | `DENY` | Bon (redondant avec `frame-ancestors`) |
| `X-Content-Type-Options` | `nosniff` | Bon |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Bon |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` | Bon |
| `Cross-Origin-Opener-Policy` | `same-origin` | Bon |
| `Cross-Origin-Resource-Policy` | `same-origin` | Bon |
| `Server` | `cloudflare` | Pas de fuite de version applicative |
| `X-Powered-By` | absent | Bon (`poweredByHeader: false`) |
| `Alt-Svc` | `h3=":443"` | HTTP/3 proposé par Cloudflare |

---

## 9. `seed.bi3lyx.com` — pourquoi il ne répond pas

### 9.1 Constats

| Test | Commande | Résultat |
|---|---|---|
| Résolution | `getent ahostsv4 seed.bi3lyx.com` | `92.119.129.173` |
| Résolution apex | `getent ahostsv4 bi3lyx.com` | `104.21.22.48`, `172.67.202.239` (Cloudflare) |
| Résolution www | `getent ahostsv4 www.bi3lyx.com` | idem Cloudflare |
| ICMP | `ping -c 2 -W 2 92.119.129.173` | **2/2 réponses**, RTT ~15 ms |
| TCP 80 | `/dev/tcp/92.119.129.173/80` (timeout 6 s) | **timeout** |
| TCP 443 | `/dev/tcp/92.119.129.173/443` (timeout 6 s) | **timeout** |
| HTTP | `curl http://seed.bi3lyx.com/` | `000` après 15 s (timeout) |
| HTTPS | `curl https://seed.bi3lyx.com/` | `000` après 12 s (exit 28) |
| TLS | `openssl s_client -connect seed.bi3lyx.com:443` | aucun handshake |

### 9.2 Interprétation

- `seed` **ne passe pas par Cloudflare** : il résout vers une IP propre (`92.119.129.173`), contrairement à l'apex et à `www`.
- La machine **répond à l'ICMP** : l'hôte est joignable au niveau réseau.
- Les ports **80 et 443 ne répondent pas du tout** (timeout, pas de `RST`) : les paquets sont silencieusement ignorés.
- Aucun handshake TLS n'est possible.

### 9.3 Causes possibles, par ordre de probabilité

1. **Pare-feu qui `DROP`** sur 80/443 (le timeout sans RST est typique d'un `DROP` iptables/nftables ou d'un security group).
2. **Aucun service en écoute** sur ces ports, avec un pare-feu qui bloque quand même les rejets.
3. **Service arrêté** (conteneur, unité systemd) et politique par défaut en `DROP`.
4. **Filtrage amont** par le fournisseur (moins probable, l'ICMP passe).

### 9.4 Ce que l'on ne peut pas conclure

Sans accès au VPS ou à `seed`, il est **impossible de distinguer** un pare-feu d'un service absent, ni de savoir si le service était censé tourner. Aucun test intrusif (scan de ports, fingerprinting) n'a été effectué.

### 9.5 Conséquence HSTS

Le site principal envoie `includeSubDomains`. Si `seed` était un jour servi en HTTP, les navigateurs ayant déjà vu l'en-tête refuseraient la connexion en clair. Aujourd'hui, l'impact est nul (service injoignable), mais la combinaison doit être validée avec le propriétaire avant d'ajouter `preload`.

---

## 10. Paquets APT en attente

```bash
apt-cache policy nodejs nginx nginx-common cloudflared
apt-get -s upgrade
```

| Paquet | Installé | Candidat | Origine |
|---|---|---|---|
| `nodejs` | `22.23.4-1nodesource1` | `22.23.5-1nodesource1` | NodeSource `node_22.x` |
| `nginx` | `1.26.3-3+deb13u10` | `1.26.3-3+deb13u11` | Debian-Security `trixie` |
| `nginx-common` | `1.26.3-3+deb13u10` | `1.26.3-3+deb13u11` | Debian-Security `trixie` |
| `cloudflared` | `2026.11.0` | `2026.11.1` | `pkg.cloudflare.com` |

Aucune mise à jour n'a été appliquée. `apt-get -s upgrade` est une simulation (`-s`).

---

## 11. Journal complet des tests

### 11.1 Local (lecture seule)

| Test | Commande | Résultat | Limitation |
|---|---|---|---|
| Arborescence | `find app components lib deploy` | 1 route API, 0 server action, 0 middleware | — |
| Versions | `node -v`, `npm -v`, `nginx -v`, `cloudflared --version` | 22.23.4 / 10.9.9 / 1.26.3 / 2026.11.0 | — |
| Audit npm | `npm audit --json` | 7 moderate (dev) | Base npm uniquement |
| Audit prod | `npm audit --omit=dev --json` | 0 | — |
| Arbre prod | `npm ls --omit=dev --all --json` | 33 paquets | — |
| OSV batch | `POST api.osv.dev/v1/querybatch` | 0 avis / 33 | OSV uniquement |
| OSV unitaire | `GET /v1/vulns/GHSA-g3hv-75wg-m249` | CVSS v4, fix 11.0.1 | — |
| Lockfile | script Python | 510 paquets, 0 sans `integrity` | — |
| Scripts install | `hasInstallScript` | `fsevents` seul (macOS) | — |
| Secrets | grep motifs | aucun | Motifs connus seulement |
| Code dangereux | grep `eval`/`atob`/`exec` | aucun | Analyse statique |
| Dépendances git/file | script Python | aucune | — |
| SUID/world-writable | `find -perm` | aucun | — |
| Source maps | `find .next/static -name '*.map'` | 0 | — |
| DevDeps standalone | `test -e` | absentes | — |
| Timers | `systemctl list-timers` | standards | — |
| Cron | `crontab -l` | aucun | — |

### 11.2 Réseau

| Test | Commande | Résultat | Limitation |
|---|---|---|---|
| En-têtes HTML | `curl -D -` | voir §6.1 | Point de vue externe |
| API méthodes | `curl -X` | 200/405/204 | — |
| API locale | `curl "?locale="` | 400 sur `xx` | — |
| 404 | `curl` | 404, 9 057 o | — |
| Traversée | `curl --path-as-is` | 400/404 | Tests basiques |
| TRACE/TRACK/CONNECT | `curl -X` | 405/400/400 | — |
| Image optimizer | `curl /_next/image` | 400/400 | — |
| Redirections | `curl -w '%{redirect_url}'` | 307/301/301 | — |
| TLS | `openssl s_client` | 1.2/1.3 seulement | Cloudflare edge |
| Certificat | `openssl x509` | LE, 2027-02-11 | — |
| `seed` DNS | `getent` | 92.119.129.173 | — |
| `seed` ICMP | `ping` | OK | — |
| `seed` TCP | `/dev/tcp` | timeout 80/443 | Pas de scan complet |
| `seed` HTTP(S) | `curl` | timeout | — |

### 11.3 Externe

| Test | Source | Résultat |
|---|---|---|
| CVE nginx | Debian Security Tracker (`data/json`) | 9 CVE pour u11 |
| CVE Node | `nodejs.org/en/blog/release/v22.23.5` | 16 correctifs, 14 CVE |
| Lignes affectées | `nodejs.org/en/blog/vulnerability/november-2026-security-releases` | 22.x/24.x/26.x selon CVE |
| cloudflared | GitHub API `releases/tag/2026.11.1` + `compare` | 5 commits, `VULN-187395` |
| APT | `apt-cache policy`, `apt-get -s upgrade` | 4 paquets |

### 11.4 Non testé

- Exploitation réelle des CVE, fuzzing, tests d'intrusion.
- Scan de ports étendu du VPS.
- `/etc/sudoers.d` (root requis).
- API Cloudflare (WAF, MFA, TLS minimum, cache rules).
- Recherche web (HTTP 402).
- Contenu de `seed.bi3lyx.com` (hors périmètre, injoignable).
- Provenance git (aucun dépôt).

---

## 12. Faits vs hypothèses

**Faits** : versions, CVE, plages corrigées, absence d'avis OSV en prod, absence de secrets/scripts suspects, codes HTTP, en-têtes, TLS, traversée bloquée, rate limit absent, token en `$1`, cloudflared root, nginx hors chemin public, `seed` joignable en ICMP mais pas en TCP, `cf-cache-status: DYNAMIC`.

**Hypothèses** :

- Non-exploitabilité des CVE Node : déduite de la configuration (HTTP/1.1 loopback, pas de TLS Node). Non testée par exploitation.
- `optimizationLevel >= 2` non vérifié dans `typescript-estree`.
- Cause exacte de l'indisponibilité de `seed` : pare-feu `DROP` le plus probable, non confirmé.
- Config Cloudflare réelle (WAF/MFA/cache) non lue.
- Politique `unattended-upgrades` non confirmée.

---

## 13. Correctifs recommandés (aucun appliqué)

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

## 14. Conclusion

Le site BI3LYX ne présente **aucune compromission, porte dérobée ou vulnérabilité critique exploitable** dans son périmètre applicatif. Les 14 CVE Node et les 9 CVE nginx sont réelles mais **non atteignables** par la surface actuelle (HTTP/1.1 loopback, pas de TLS Node, nginx hors chemin public). La CVE minimatch est **strictement de développement**.

Les actions utiles sont donc : appliquer les trois patches système, durcir la CSP, trancher le cas `seed`, et réduire les privilèges.

**Aucune modification n'a été effectuée. Toute application nécessite une autorisation explicite.**

---

*Sources : code local, `package-lock.json`, npm audit, api.osv.dev, security-tracker.debian.org, nodejs.org (blog release + vulnerability), api.github.com (cloudflared), tests curl/openssl.*
