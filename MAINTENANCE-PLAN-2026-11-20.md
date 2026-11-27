# Plan de maintenance — BI3LYX-WEBSITE

**Date de préparation** : 2026-11-20
**Périmètre** : BI3LYX-WEBSITE et ses logiciels associés uniquement
**Statut** : PLAN — aucune action exécutée
**Exécution** : en attente d'autorisation explicite

> Ce document est un plan. Aucune commande de ce document n'a été exécutée.
> Toutes les commandes sont fournies à titre de procédure, pour exécution
> ultérieure après autorisation.

---

## 0. Règles d'exécution et conventions

### 0.1 Périmètre autorisé

| Inclus | Exclu |
|---|---|
| Service `bi3lyx-website.service` | BI3LYX Core |
| Application Next.js dans `/home/khaled/BI3LYX-WEBSITE` | Blockchain / nœuds / wallets |
| Paquet `nodejs` (NodeSource 22.x) | Autres projets hébergés |
| Paquet `nginx` (Debian trixie) | Infrastructure générale Contabo |
| Paquet `cloudflared` (dépôt Cloudflare) | Règles réseau / pare-feu fournisseur |
| Configuration nginx du site | DNS, comptes Cloudflare |
| Configuration systemd des 2 unités liées | Certificats d'autres domaines |

### 0.2 Conventions de privilèges

| Marqueur | Signification |
|---|---|
| `[khaled]` | exécutable avec l'utilisateur `khaled` |
| `[root]` | exige `root` (ou `sudo`) |
| `[root+khaled]` | commandes des deux niveaux |

L'agent d'exécution ne dispose **pas** de `root`. Toute commande `[root]` doit
être lancée par l'opérateur habilité, ou l'autorisation doit inclure
explicitement l'élévation de privilèges.

### 0.3 Interdictions maintenues pendant toute la fenêtre

- Ne pas modifier d'identifiant (utilisateur, token, tunnel, certificat, DNS).
- Ne pas toucher à `/etc/cloudflared/token` ni à `/etc/cloudflared/config.yml`.
- Ne pas modifier `/etc/nginx/sites-available/bi3lyx.conf` (le paquet n'y touche pas).
- Ne pas modifier les drop-ins systemd existants (`10-http2.conf`).
- Ne pas installer de nouveau paquet non listé en §1.
- Ne pas modifier la CSP, les en-têtes, ni le code applicatif pendant cette fenêtre.

---

## 1. Inventaire exact des versions

### 1.1 Versions actuelles constatées

| Composant | Version actuelle | Source de la constatation | Emplacement |
|---|---|---|---|
| Node.js | `22.23.4-1nodesource1` | `apt-cache policy nodejs`, `node -v` | `/usr/bin/node` |
| npm | fourni avec Node 22.23.4 | `npm -v` | `/usr/bin/npm` |
| nginx | `1.26.3-3+deb13u10` | `dpkg -l nginx`, `apt-cache policy nginx` | `/usr/sbin/nginx` |
| nginx-common | `1.26.3-3+deb13u10` | `dpkg -l nginx-common` | `/etc/nginx` |
| cloudflared | `2026.11.0` | `cloudflared --version`, `apt-cache policy` | `/usr/bin/cloudflared` |
| Next.js | `16.4.6` | `node -p require('next/package.json').version` | `node_modules/next` |
| React | `19.3.1` | `node -p require('react/package.json').version` | `node_modules/react` |
| sharp | `0.35.5` (libvips 8.18.7) | `node -e require('sharp').versions` | `node_modules/sharp` |
| ABI Node | `127` | `node -p process.versions.modules` | runtime |
| OS | Debian 13 (trixie) | `/etc/os-release` | — |

### 1.2 Versions cibles

| Composant | Version cible | Dépôt / provenance | Nature |
|---|---|---|---|
| Node.js | `22.23.5-1nodesource1` | `deb.nodesource.com/node_22.x` | Patch sécurité |
| nginx | `1.26.3-3+deb13u11` | `trixie-security` (Debian) | Révision sécurité (backport) |
| nginx-common | `1.26.3-3+deb13u11` | `trixie-security` (Debian) | Révision sécurité |
| cloudflared | `2026.11.1` | `pkg.cloudflare.com/cloudflared` | Patch sécurité |

**Aucune autre mise à jour n'est incluse dans cette fenêtre.**

### 1.3 Hors périmètre de cette fenêtre (décision explicite)

| Élément | Décision | Motif |
|---|---|---|
| `minimatch` / `typescript-eslint` (avis npm) | **Non appliqué** | Dépendances de développement, absentes du build `standalone` déployé |
| CSP `unsafe-inline` → nonce | **Reporté** | Exige `proxy.ts` + rendu dynamique = changement d'architecture |
| HSTS / `seed` | **Reporté** | Sujet distinct, non lié aux correctifs de sécurité ci-dessus |
| Mise à jour majeure Next/React | **Non planifiée** | Aucune CVE critique ; hors fenêtre de patch |

### 1.4 Justification des cibles

| Composant | Correctifs |
|---|---|
| Node 22.23.5 | 16 correctifs, **14 CVE uniques** (release sécurité du 2026-11-11) |
| nginx u11 | **9 CVE** (113425, 118899, 120967, 121810, 123007, 123633, 123634, 123640, 125283) |
| cloudflared 2026.11.1 | `CVE-2026-128085` / `GHSA-q7gw-24fr-5p69` (OTel Go SDK < 1.47.0, CVSS 3.1 modéré) |

---

## 2. Vérification documentaire de compatibilité

### 2.1 Node.js 22.23.4 → 22.23.5

| Contrôle | Résultat | Preuve |
|---|---|---|
| Contrainte projet | `engines.node >= 22.0.0` | `package.json` |
| Contrainte Next 16.4.6 | `engines.node >= 20.9.0` | `node_modules/next/package.json` |
| Fichier de version | `.nvmrc` = `22` | `.nvmrc` |
| ABI | `127` inchangée (patch dans la même mineure) | `process.versions.modules` |
| Modules natifs | `sharp` en **N-API**, binaires préconstruits présents (`@img/sharp-linux-x64`) | `node_modules/@img` |
| Recompilation | **Non nécessaire** | N-API stable |
| Dépendances prod | `npm ls --omit=dev` → exit `0`, aucun conflit de peer | exécuté |
| Type de changement | Patch `22.23.4 → 22.23.5` | même branche LTS « Jod » |

**Conclusion** : compatible, sans recompilation, sans changement de build.

### 2.2 nginx `u10` → `u11`

| Contrôle | Résultat | Preuve |
|---|---|---|
| Version amont | `1.26.3` **inchangée** | `apt-cache show` |
| Nature | Révision Debian (backport sécurité) | `deb13u10 → deb13u11` |
| Dépendances | 2 paquets montés, **0 ajouté, 0 supprimé** | `apt-get -s install` |
| Syntaxe config | `syntax is ok` | `/usr/sbin/nginx -t` |
| Échec résiduel | uniquement `open() "/run/nginx.pid"` → **droits**, pas config | `nginx -t` |
| Modules concernés par les CVE | mail, stream, TLS 1.3, HTTP/2, HTTP/3, `alias` | `nginx -V` |
| Modules **actifs** dans ce site | HTTP/1.1 + `proxy_pass` loopback, **aucun** TLS/mail/stream/HTTP2/HTTP3 | `sites-available/bi3lyx.conf` |
| Configuration modifiée par le paquet | **non** (`sites-available` = fichier local) | politique Debian |

**Conclusion** : compatible ; les CVE corrigées ne sont pas atteignables par la configuration active, la mise à jour est néanmoins justifiée en profondeur.

### 2.3 cloudflared `2026.11.0` → `2026.11.1`

| Contrôle | Résultat | Preuve |
|---|---|---|
| Schéma de version | identique (`2026.11.x`) | `apt-cache madison` |
| Interface CLI utilisée | `--no-autoupdate --protocol http2 --edge-ip-version 4 --token-file` | `systemctl cat cloudflared.service` |
| Fichier de configuration | `/etc/cloudflared/token` (600 root), **non modifié** | `ls -l` |
| `config.yml` | présent mais **non référencé** par l'unité | `systemctl cat` |
| Dépendances paquet | 1 paquet monté, 0 ajouté, 0 supprimé | `apt-get -s install` |
| Compatibilité config | options CLI stables entre patchs | comparaison des unités |

**Conclusion** : compatible par version. La validation complète de la configuration
du tunnel reste **impossible sans root** (`config.yml` illisible).

### 2.4 Matrice de compatibilité croisée

| | Node 22.23.5 | nginx u11 | cloudflared 2026.11.1 |
|---|---|---|---|
| **Application Next 16.4.6** | OK | OK (non dans le chemin public) | OK |
| **Système Debian 13** | OK (NodeSource) | OK (trixie-security) | OK (dépôt Cloudflare) |
| **Entre elles** | indépendantes | indépendantes | indépendantes |

Aucune contrainte croisée : les trois mises à jour sont **découplées** et peuvent
être validées/annulées séparément.

---

## 3. Fichiers et configurations à sauvegarder

### 3.1 Inventaire

| # | Chemin | Propriétaire | Taille approx. | Criticité | Restaurable par |
|---|---|---|---|---|---|
| 1 | `/home/khaled/BI3LYX-WEBSITE` (hors `node_modules`, `.next`) | khaled | ~2 Mo (source) | **Critique** | archive |
| 2 | `/home/khaled/BI3LYX-WEBSITE/package.json` + `package-lock.json` | khaled | ~600 Ko | **Critique** | archive |
| 3 | `/home/khaled/BI3LYX-WEBSITE/.next/standalone` | khaled | 138 Mo | **Critique** | archive |
| 4 | `/home/khaled/BI3LYX-WEBSITE/.next/static` | khaled | 6,6 Mo | Important | archive |
| 5 | `/home/khaled/BI3LYX-WEBSITE/next.config.ts` | khaled | 2 Ko | Important | archive |
| 6 | `/etc/systemd/system/bi3lyx-website.service` | root | 1,6 Ko | **Critique** | archive |
| 7 | `/etc/systemd/system/cloudflared.service` | root | ~700 o | **Critique** | archive |
| 8 | `/etc/systemd/system/cloudflared.service.d/10-http2.conf` | root | ~300 o | **Critique** | archive |
| 9 | `/etc/nginx/sites-available/bi3lyx.conf` | root | 1 232 o | **Critique** | archive |
| 10 | `/etc/nginx/nginx.conf` | root | ~2 Ko | Important | archive |
| 11 | `/etc/nginx/conf.d/` + `/etc/nginx/modules-enabled/` | root | variable | Important | archive |
| 12 | `/etc/cloudflared/token` | root 600 | 249 o | **Critique / secret** | coffre chiffré |
| 13 | `/etc/cloudflared/config.yml` | root 600 | 162 o | Important | coffre chiffré |
| 14 | `/etc/letsencrypt/renewal/` | root | variable | Important | archive root |
| 15 | `/var/www/certbot/` | root | variable | Faible | archive root |
| 16 | Liste des paquets + versions | — | ~50 Ko | Important | `dpkg --get-selections` |

**Non sauvegardé volontairement** : `node_modules` (714 Mo, reconstituable par
`npm ci`) et le reste de `.next` (305 Mo, reconstituable par `npm run build`).

### 3.2 Points d'attention

- **Aucun `.env.local`** n'existe : l'unité le référence en `-` (optionnel). Rien à sauvegarder, mais à revérifier avant la fenêtre.
- `/etc/cloudflared/token` est un **secret** : ne jamais l'afficher, ne jamais le committer, ne jamais le copier en clair hors coffre.
- `/etc/letsencrypt/live/` est **absent** (aucun certificat émis) : seul `renewal/` existe.
- Le certificat n'est pas dans le chemin public (TLS terminé par Cloudflare) : son absence n'est pas bloquante.

---

## 4. Procédure de sauvegarde et de restauration

### 4.1 Préparation

```bash
# [khaled]
STAMP=$(date +%Y%m%d-%H%M%S)
BK=/home/khaled/backups/bi3lyx-$STAMP
mkdir -p "$BK"/{etc,project,meta}
echo "Sauvegarde dans : $BK"
```

Espace requis estimé : **< 200 Mo** (vs 233 Go libres sur `/`) — largement suffisant.

### 4.2 Sauvegarde applicative `[khaled]`

```bash
cd /home/khaled/BI3LYX-WEBSITE

# Source + build déployé, sans node_modules ni le reste de .next
tar -czf "$BK/project/project-source.tar.gz" \
  --exclude='./node_modules' \
  --exclude='./.next/cache' \
  --exclude='./.next/trace' \
  .

# Build standalone + static explicitement (redondance volontaire)
tar -czf "$BK/project/next-standalone.tar.gz" .next/standalone
tar -czf "$BK/project/next-static.tar.gz" .next/static
```

### 4.3 Sauvegarde système `[root]`

```bash
# [root]
tar -czf "$BK/etc/systemd.tar.gz" \
  /etc/systemd/system/bi3lyx-website.service \
  /etc/systemd/system/cloudflared.service \
  /etc/systemd/system/cloudflared.service.d/

tar -czf "$BK/etc/nginx.tar.gz" \
  /etc/nginx/nginx.conf \
  /etc/nginx/sites-available/ \
  /etc/nginx/sites-enabled/ \
  /etc/nginx/conf.d/ \
  /etc/nginx/modules-enabled/

tar -czf "$BK/etc/letsencrypt-renewal.tar.gz" /etc/letsencrypt/renewal/ 2>/dev/null || true
tar -czf "$BK/etc/certbot-www.tar.gz" /var/www/certbot/ 2>/dev/null || true

# Secret : coffre chiffré uniquement
tar -czf - /etc/cloudflared/token /etc/cloudflared/config.yml \
  | gpg --symmetric --cipher-algo AES256 -o "$BK/etc/cloudflared-secret.tar.gz.gpg"

# État des paquets
dpkg --get-selections > "$BK/meta/dpkg-selections.txt"
dpkg -l nodejs nginx nginx-common cloudflared > "$BK/meta/packages-versions.txt"
apt-cache policy nodejs nginx cloudflared > "$BK/meta/apt-policy.txt"

chown -R khaled:khaled "$BK"
chmod 700 "$BK"
chmod 600 "$BK/etc/cloudflared-secret.tar.gz.gpg"
```

### 4.4 Sauvegarde des binaires de retour arrière `[root]`

Les `.deb` des versions **actuelles** sont absents du cache APT. Pour garantir un
retour arrière hors-ligne :

```bash
# [root]
# Télécharger SANS installer les .deb des versions actuellement en service
cd "$BK" && mkdir -p debs && cd debs
apt-get download nodejs=22.23.4-1nodesource1
apt-get download nginx=1.26.3-3+deb13u10 nginx-common=1.26.3-3+deb13u10 || \
  echo "ATTENTION: nginx u10 absent du dépôt — prévoir snapshot Debian"
# cloudflared 2026.11.0 : absent du dépôt (seul 2026.11.1 est publié)
# → récupérer depuis GitHub Releases et vérifier le SHA-256 officiel
```

> **Point bloquant identifié** : `nginx 1.26.3-3+deb13u10` **n'est plus proposé**
> par `trixie-security` (seul `u11` l'est) et `trixie/main` est en `u7`.
> Le retour arrière nginx exige soit un `.deb` sauvegardé **maintenant**,
> soit un snapshot Debian (`snapshot.debian.org`).

### 4.5 Manifeste d'intégrité `[khaled]`

```bash
cd "$BK"
find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS
sha256sum -c SHA256SUMS --quiet && echo "Manifeste OK"
```

### 4.6 Procédure de restauration

#### 4.6.1 Restauration applicative

```bash
# [khaled]
systemctl --user status bi3lyx-website 2>/dev/null || true   # information

# [root] — arrêt avant écrasement
systemctl stop bi3lyx-website

# [khaled] — restauration
cd /home/khaled/BI3LYX-WEBSITE
tar -xzf "$BK/project/next-standalone.tar.gz"
tar -xzf "$BK/project/next-static.tar.gz"
tar -xzf "$BK/project/project-source.tar.gz"

# [root]
systemctl start bi3lyx-website
```

#### 4.6.2 Restauration nginx

```bash
# [root]
tar -xzf "$BK/etc/nginx.tar.gz" -C /
/usr/sbin/nginx -t && systemctl reload nginx
```

#### 4.6.3 Restauration systemd / cloudflared

```bash
# [root]
tar -xzf "$BK/etc/systemd.tar.gz" -C /
gpg -d "$BK/etc/cloudflared-secret.tar.gz.gpg" | tar -xz -C /
systemctl daemon-reload
systemctl restart cloudflared
```

#### 4.6.4 Restauration des paquets

```bash
# [root] — Node
apt-get install --allow-downgrades nodejs=22.23.4-1nodesource1

# [root] — nginx (si .deb sauvegardé)
dpkg -i "$BK/debs/nginx_1.26.3-3+deb13u10_amd64.deb" \
        "$BK/debs/nginx-common_1.26.3-3+deb13u10_all.deb"

# [root] — cloudflared (binaire GitHub)
dpkg -i "$BK/debs/cloudflared-linux-amd64.deb"   # version 2026.11.0
```

### 4.7 Validation de la sauvegarde (obligatoire avant toute mise à jour)

| Test | Critère |
|---|---|
| `sha256sum -c SHA256SUMS` | tous les fichiers `OK` |
| `tar -tzf` sur chaque archive | aucune erreur, arborescence cohérente |
| Déchiffrement GPG | `gpg -d … \| tar -tz` liste `token` et `config.yml` |
| Présence `server.js` | dans `next-standalone.tar.gz` |
| Taille totale | cohérente avec §3.1 |
| `.deb` de retour arrière | présents **ou** solution snapshot documentée |

**Sans ces 6 validations, la fenêtre ne démarre pas.**

---

## 5. Ordre précis des mises à jour

Ordre retenu : **nginx → Node → cloudflared**, du plus faible impact au plus sensible.

| # | Étape | Impact public | Durée estimée | Validation |
|---|---|---|---|---|
| 0 | Sauvegardes + manifeste | aucun | 10 min | §4.7 |
| 1 | **nginx u10 → u11** | **nul** (hors chemin public) | 5 min | §6.3 |
| 2 | **Node 22.23.4 → 22.23.5** | redémarrage app | 10 min | §6.4 |
| 3 | **cloudflared 2026.11.0 → 2026.11.1** | point d'entrée public | 10 min | §6.5 |
| 4 | Validation finale + clôture | aucun | 5 min | §6.6 |

**Fenêtre totale estimée** : 40 min, avec 60 min réservées.

### 5.1 Étape 0 — Sauvegardes

Exécuter §4.1 à §4.5, valider §4.7. **Point de non-retour** : ne pas continuer si une validation échoue.

### 5.2 Étape 1 — nginx

```bash
# [root]
apt-get update
apt-get install --no-install-recommends nginx nginx-common
/usr/sbin/nginx -t
systemctl reload nginx
```

Justification de l'ordre : nginx n'est **pas** dans le chemin public
(`cloudflare → origine 3001`). Un échec ici n'affecte pas le site.

### 5.3 Étape 2 — Node.js

```bash
# [root]
apt-get install --no-install-recommends nodejs
node -v                      # attendu : v22.23.5
node -p process.versions.modules   # attendu : 127

# [root]
systemctl restart bi3lyx-website
```

**Aucun rebuild n'est nécessaire** : le build `standalone` est déjà produit,
`sharp` est en N-API et l'ABI reste `127`.

> Si un rebuild s'avérait nécessaire (non prévu) : `[khaled] npm ci && npm run build`
> puis redémarrage — ce scénario est un **critère d'arrêt** (§7.3).

### 5.4 Étape 3 — cloudflared

```bash
# [root]
apt-get install --no-install-recommends cloudflared
cloudflared --version         # attendu : 2026.11.1
systemctl restart cloudflared
```

Justification du placement en dernier : c'est le **point d'entrée public**.
Le retour arrière est rapide (paquet + `restart`), mais l'indisponibilité est
réelle pendant la reconnexion du tunnel.

### 5.5 Ce qui n'est PAS modifié

- `/etc/cloudflared/token` et `config.yml`
- `10-http2.conf` et les options CLI du tunnel
- `/etc/nginx/sites-available/bi3lyx.conf`
- `bi3lyx-website.service` (aucune ligne modifiée)
- `next.config.ts`, CSP, code applicatif
- DNS, certificats, identifiants

---

## 6. Tests avant et après maintenance

### 6.1 Référence « avant » (à capturer et archiver)

```bash
# [khaled]
REF=$BK/meta/baseline
mkdir -p "$REF"

# Versions
{ node -v; npm -v; /usr/sbin/nginx -v; cloudflared --version; } > "$REF/versions.txt" 2>&1
dpkg -l nodejs nginx nginx-common cloudflared > "$REF/dpkg.txt"

# Service applicatif
systemctl status bi3lyx-website --no-pager > "$REF/service.txt" 2>&1
systemctl status nginx --no-pager > "$REF/nginx-service.txt" 2>&1
systemctl status cloudflared --no-pager > "$REF/cloudflared-service.txt" 2>&1

# Réponses HTTP
curl -sS -o /dev/null -w 'local:%{http_code} time:%{time_total}\n' \
  -H 'Host: bi3lyx.com' http://127.0.0.1/ > "$REF/http-local.txt" 2>&1
curl -sS -D - -o /dev/null --max-time 15 https://bi3lyx.com/ > "$REF/http-public.txt" 2>&1
curl -sS -D - -o /dev/null --max-time 15 https://bi3lyx.com/fr > "$REF/http-public-fr.txt" 2>&1
curl -sS -o /dev/null -w '%{http_code}\n' --max-time 15 https://bi3lyx.com/sitemap.xml > "$REF/http-sitemap.txt" 2>&1

# Sockets et tunnel
ss -ltnp > "$REF/sockets.txt" 2>&1
systemctl show cloudflared -p ActiveState -p SubState -p NRestarts > "$REF/tunnel-state.txt"
```

### 6.2 Tests fonctionnels (identiques avant et après)

| # | Test | Commande | Attendu |
|---|---|---|---|
| T1 | App écoute | `ss -ltnp 'sport = :3001'` | `127.0.0.1:3001` |
| T2 | Réponse locale | `curl -H 'Host: bi3lyx.com' http://127.0.0.1/` | `307` (redirection locale) |
| T3 | Page d'accueil publique | `curl -sI https://bi3lyx.com/` | `200`/`3xx`, `server: cloudflare` |
| T4 | Page FR | `curl -sI https://bi3lyx.com/fr` | `200` |
| T5 | En-têtes sécurité | `curl -sI https://bi3lyx.com/ \| grep -iE 'content-security\|x-frame\|x-content'` | CSP, `DENY`, `nosniff` |
| T6 | Assets statiques | `curl -sI https://bi3lyx.com/_next/static/chunks/turbopack-*.js` | `200`, `content-type: javascript` |
| T7 | Sitemap | `curl -s -o /dev/null -w '%{http_code}' https://bi3lyx.com/sitemap.xml` | `200` |
| T8 | Challenge ACME | `curl -s -o /dev/null -w '%{http_code}' -H 'Host: bi3lyx.com' http://127.0.0.1/.well-known/acme-challenge/test` | `404` (route servie, pas 502) |
| T9 | Tunnel connecté | `systemctl is-active cloudflared` | `active` |
| T10 | Stabilité tunnel | `journalctl -u cloudflared --since '-5min'` | aucune boucle de reconnexion |
| T11 | Absence d'erreur app | `journalctl -u bi3lyx-website --since '-5min' -p err` | vide |
| T12 | npm prod | `npm ls --omit=dev` | exit `0` |

### 6.3 Validation après nginx

- `dpkg -l nginx` → `u11`
- `/usr/sbin/nginx -t` → `syntax is ok`
- `systemctl is-active nginx` → `active`
- T2, T8 → inchangés
- **Aucun test public requis** (nginx hors chemin public)

### 6.4 Validation après Node

- `node -v` → `v22.23.5`
- `node -p process.versions.modules` → `127`
- `systemctl is-active bi3lyx-website` → `active`
- T1, T2, T11 → conformes
- T3, T4, T6 → `200`
- Temps de démarrage du service < 30 s

### 6.5 Validation après cloudflared

- `cloudflared --version` → `2026.11.1`
- `systemctl is-active cloudflared` → `active`
- T3, T4, T5, T7, T9, T10 → conformes
- **3 tests publics depuis 3 nœuds externes** (`check-host.net` ou équivalent)
- Absence de `502`/`1033` sur 5 requêtes consécutives espacées de 30 s

### 6.6 Validation finale

- Comparaison `$REF` (avant) vs après : **diff nul attendu** sur versions applicatives, en-têtes, codes HTTP
- T1–T12 tous conformes
- `journalctl` : aucune erreur nouvelle sur les 2 unités
- Manifeste de sauvegarde toujours vérifiable

---

## 7. Conditions d'arrêt et retour arrière

### 7.1 Conditions d'arrêt immédiat (STOP)

| # | Condition | Action |
|---|---|---|
| S1 | Une validation de sauvegarde (§4.7) échoue | **Arrêt avant étape 1** |
| S2 | `nginx -t` échoue après mise à jour | Retour arrière nginx (§7.4) |
| S3 | `nginx` ne redémarre pas / `is-active ≠ active` | Retour arrière nginx |
| S4 | `node -v` ≠ `v22.23.5` après installation | Retour arrière Node |
| S5 | `bi3lyx-website` ne devient pas `active` en **60 s** | Retour arrière Node |
| S6 | T2 (réponse locale) échoue après Node | Retour arrière Node |
| S7 | T3/T4 renvoient `5xx` après Node | Retour arrière Node |
| S8 | `cloudflared` ne devient pas `active` en **90 s** | Retour arrière cloudflared |
| S9 | Tunnel non connecté en **2 min** (T10 en boucle) | Retour arrière cloudflared |
| S10 | Site public `5xx`/`1033` > **60 s** cumulées | Retour arrière cloudflared |
| S11 | Rebuild applicatif nécessaire (non prévu) | **Arrêt total**, analyse hors fenêtre |
| S12 | Toute erreur non documentée dans ce plan | **Arrêt total**, analyse |

### 7.2 Principe de retour arrière

- **Granularité** : par composant, jamais globale par défaut.
- **Séquence** : toujours dans l'ordre **inverse** de la mise à jour.
- **Données** : aucune migration de données n'est impliquée → pas de perte.
- **Identifiants** : aucun changement → aucun impact tunnel/DNS.

### 7.3 Retour arrière nginx

```bash
# [root]
dpkg -i "$BK/debs/nginx_1.26.3-3+deb13u10_amd64.deb" \
        "$BK/debs/nginx-common_1.26.3-3+deb13u10_all.deb"
/usr/sbin/nginx -t && systemctl reload nginx
dpkg -l nginx | tail -1     # attendu : u10
```

**Si les `.deb` u10 ne sont pas disponibles** → restauration snapshot Debian
**hors fenêtre**, ou maintien en `u11` avec documentation du risque résiduel
(configuration non exposée aux CVE concernées).

### 7.4 Retour arrière Node

```bash
# [root]
apt-get install --allow-downgrades nodejs=22.23.4-1nodesource1
node -v                      # attendu : v22.23.4
systemctl restart bi3lyx-website
systemctl is-active bi3lyx-website
```

Le build `standalone` existant reste valide (ABI `127` identique) : **aucun rebuild**.

### 7.5 Retour arrière cloudflared

```bash
# [root]
dpkg -i "$BK/debs/cloudflared-linux-amd64.deb"   # 2026.11.0
cloudflared --version
systemctl restart cloudflared
systemctl is-active cloudflared
```

Si le `.deb` n'a pas été pré-téléchargé : récupérer la release `2026.11.0`
depuis GitHub, **vérifier le SHA-256 officiel** avant installation.

### 7.6 Délais de décision

| Situation | Délai max avant décision |
|---|---|
| Service ne démarre pas | 60 s → rollback |
| Tunnel non connecté | 120 s → rollback |
| Site public en erreur | 60 s cumulées → rollback |
| Erreur inconnue | immédiat → arrêt total |

**Règle** : aucun diagnostic approfondi pendant la fenêtre. On rollback d'abord,
on analyse ensuite.

---

## 8. Risques et indisponibilité

### 8.1 Estimation d'indisponibilité

| Étape | Indisponibilité publique | Détail |
|---|---|---|
| Sauvegardes | **0 s** | lecture seule |
| nginx | **0 s** | hors chemin public, `reload` gracieux |
| Node | **5–20 s** | redémarrage du service applicatif |
| cloudflared | **10–45 s** | reconnexion du tunnel au réseau Cloudflare |
| **Cumul** | **15–65 s** | si enchaînement sans incident |
| **Scénario dégradé** | **≤ 5 min** | avec un rollback |

Fenêtre recommandée : **créneau de 60 min**, hors pointe de trafic.

### 8.2 Matrice des risques

| # | Risque | Probabilité | Impact | Mitigation |
|---|---|---|---|---|
| R1 | nginx `u11` casse la config locale | **Très faible** | Nul (public) | `nginx -t` avant reload ; `.deb` u10 |
| R2 | Node ne redémarre pas | **Faible** | Site indisponible | Rollback 22.23.4 en 1 commande |
| R3 | Module natif incompatible | **Très faible** | Site indisponible | `sharp` N-API, ABI 127 inchangée |
| R4 | Tunnel ne se reconnecte pas | **Faible** | Site injoignable | Rollback cloudflared + `restart` |
| R5 | Token/config cloudflared altéré | **Très faible** | Site injoignable | Fichiers **non modifiés** ; sauvegarde chiffrée |
| R6 | Perte de la sauvegarde | **Très faible** | Pas de rollback | Manifeste + vérification §4.7 |
| R7 | `.deb` de rollback indisponible | **Moyenne (nginx)** | Rollback retardé | Téléchargement préalable §4.4 |
| R8 | Régression fonctionnelle silencieuse | **Faible** | Dégradation | Tests T1–T12 avant/après |
| R9 | Panne fournisseur pendant la fenêtre | **Très faible** | Confusion diagnostic | Baseline horodatée, contrôle port 22 |
| R10 | Rebuild nécessaire | **Très faible** | Fenêtre prolongée | Critère d'arrêt S11 |

### 8.3 Risque résiduel après maintenance

| Élément | Statut |
|---|---|
| Patch management Node/nginx/cloudflared | **Corrigé** |
| CSP `unsafe-inline` | **Non corrigé** (reporté, décision explicite) |
| HSTS / `seed` | **Non corrigé** (reporté) |
| Pare-feu hôte absent | **Inchangé** (filtrage amont, hors périmètre) |
| nginx écoutant `0.0.0.0:80` | **Inchangé** (non exposé publiquement) |
| Dépendances dev npm | **Non corrigées** (hors build déployé) |

### 8.4 Ce que cette maintenance ne fait pas

- Elle ne réduit pas la surface d'attaque applicative (CSP).
- Elle ne modifie pas l'architecture réseau.
- Elle ne corrige pas les dépendances de développement.
- Elle ne traite pas le durcissement système général (hors périmètre).

---

## 9. Journal d'exécution (à remplir le jour J)

| Étape | Heure début | Heure fin | Résultat | Validé par |
|---|---|---|---|---|
| 0 — Sauvegardes | | | | |
| 1 — nginx u11 | | | | |
| 2 — Node 22.23.5 | | | | |
| 3 — cloudflared 2026.11.1 | | | | |
| 4 — Validation finale | | | | |

**Décision finale** : ☐ Clôture nominale ☐ Rollback partiel ☐ Rollback total

**Chemin de sauvegarde utilisé** : `__________________________`

**Empreinte du manifeste** : `__________________________`

---

## 10. Checklist de démarrage (à cocher avant la fenêtre)

- [ ] Autorisation explicite obtenue
- [ ] Créneau confirmé (60 min, hors pointe)
- [ ] Accès `root` disponible pour l'opérateur
- [ ] Sauvegardes §4.1–§4.5 réalisées
- [ ] Validation §4.7 : **6/6**
- [ ] `.deb` de retour arrière présents (ou solution snapshot documentée)
- [ ] Baseline §6.1 capturée et archivée
- [ ] Aucun déploiement applicatif en cours
- [ ] Aucun autre projet impacté
- [ ] Journal §9 ouvert

---

## Synthèse

| | Valeur |
|---|---|
| **Mises à jour** | 3 (Node, nginx, cloudflared) |
| **Ordre** | nginx → Node → cloudflared |
| **Indisponibilité attendue** | 15–65 s |
| **Fenêtre recommandée** | 60 min |
| **Risque global** | **Faible** |
| **Retour arrière** | Par composant, ≤ 5 min |
| **Rebuild applicatif** | Non requis |
| **Identifiants modifiés** | **Aucun** |
| **Périmètre hors BI3LYX-WEBSITE** | **Aucune action** |

**Point de vigilance principal** : le retour arrière nginx dépend de `.deb`
`u10` **qui ne sont plus dans le dépôt**. La sauvegarde préalable (§4.4) est
donc **obligatoire**, pas optionnelle.

---

*Document de planification. Aucune action n'a été exécutée. En attente d'autorisation explicite.*
