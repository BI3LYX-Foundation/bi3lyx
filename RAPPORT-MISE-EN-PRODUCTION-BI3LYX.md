# Rapport — Mise en production BI3LYX

**Date de finalisation :** 13 novembre 2026, 19:15 CET
**Serveur :** Contabo `vmi3740181` — `185.176.252.236` (Debian 13 trixie, x86_64)
**Projet :** `/home/khaled/BI3LYX-WEBSITE`
**Domaines :** `bi3lyx.com`, `www.bi3lyx.com`
**Build en production :** `2aXE87OE7BJ2I30qUGXwH` (13/11/2026 13:16)

---

## 1. Résumé exécutif

Le site est **en ligne et fonctionnel en HTTPS** sur les deux domaines :

- https://bi3lyx.com
- https://www.bi3lyx.com

Il est servi par l'application Next.js (`127.0.0.1:3001`) via un **Cloudflare Tunnel**
sortant, sans aucun port entrant ouvert sur le serveur. Le service applicatif est une
unité **systemd système**, activée au démarrage et relancée automatiquement en cas de
crash. La redirection HTTP → HTTPS est active (301).

Les tests réels (7 langues, sitemap, assets, en-têtes, TLS, redirections, crash simulé,
redémarrage du tunnel) sont tous passés. Voir section 4.

---

## 2. Architecture finale

```
Internet
   │  HTTPS 443 (TLS terminé par Cloudflare)
   ▼
Cloudflare Edge  (DNS proxied : CNAME → a37492e6-….cfargotunnel.com)
   │  tunnel sortant HTTP/2 (aucun port entrant)
   ▼
cloudflared.service  (systemd, HTTP/2, edge IPv4)
   │  http://127.0.0.1:3001
   ▼
bi3lyx-website.service  (Next.js standalone, User=khaled, 127.0.0.1:3001)
```

Nginx est installé et opérationnel en local (`0.0.0.0:80` → `127.0.0.1:3001`) mais
**n'est pas dans le chemin public**, conformément à la demande de faire pointer les
public hostnames du tunnel directement vers `http://127.0.0.1:3001`. Il reste
disponible comme solution de repli si les ports 80/443 étaient un jour ouverts.

---

## 3. Configurations réalisées

### 3.1 Service applicatif (systemd système)

- Fichier : `/etc/systemd/system/bi3lyx-website.service`
- Copie de référence : `deploy/systemd/bi3lyx-website.service.system`
- Utilisateur : `khaled` — `WorkingDirectory=/home/khaled/BI3LYX-WEBSITE`
- Commande : `node .next/standalone/server.js`
- `PORT=3001`, `HOSTNAME=127.0.0.1`, `NODE_ENV=production`,
  `NEXT_PUBLIC_SITE_URL=https://bi3lyx.com`
- `Restart=always`, `RestartSec=5`, `StartLimitIntervalSec=0`
- `WantedBy=multi-user.target` → démarrage au boot
- Durcissement : `NoNewPrivileges`, `PrivateTmp`, `ProtectSystem=full`,
  `ProtectKernelTunables`, `ProtectKernelModules`, `ProtectControlGroups`,
  `RestrictSUIDSGID`, `LockPersonality`

L'ancienne unité **utilisateur** est arrêtée et désactivée (fichier conservé) pour
éviter tout conflit de port. Aucun drop-in résiduel : l'application n'écoute que sur
`127.0.0.1:3001` (l'exposition publique temporaire `0.0.0.0:3001` a été retirée, le
fichier est sauvegardé).

### 3.2 Cloudflare Tunnel

- Paquet : `cloudflared 2026.11.0` (dépôt officiel Cloudflare)
- Service : `/etc/systemd/system/cloudflared.service`
- Drop-in : `/etc/systemd/system/cloudflared.service.d/10-http2.conf`
- Tunnel ID : `a37492e6-4b0b-464e-9636-940dbba470e9`
- Token : `/etc/cloudflared/token` et `/root/cloudflared-token` (mode `600`, root)
- Paramètres de démarrage :
  - `--protocol http2` — **obligatoire** : QUIC/UDP 7844 est bloqué par le réseau Contabo ;
  - `--edge-ip-version 4` — évite les reconnexions liées à l'IPv6 ;
  - `--dns-resolver-addrs 8.8.8.8:53 --dns-resolver-addrs 8.8.4.4:53` —
    les résolveurs Contabo (`195.179.224.53`, `209.126.15.53`) provoquaient des
    `i/o timeout` sur `region1/region2.v2.argotunnel.com` ; `1.1.1.1` et `9.9.9.9`
    sont filtrés sur ce réseau, `8.8.8.8`/`8.8.4.4` répondent.
- `Type=simple`, `TimeoutStartSec=0`, `Restart=always`, `RestartSec=5s`
- Public hostnames (gérés côté Cloudflare, donc ingress distant) :
  - `bi3lyx.com` → `http://127.0.0.1:3001`
  - `www.bi3lyx.com` → `http://127.0.0.1:3001`
- Fichier local `/etc/cloudflared/config.yml` conservé mais **non utilisé** (le tunnel
  est piloté par token/ingress distant ; le service ne passe pas `--config`).

### 3.3 DNS Cloudflare

Changements effectués **dans le dashboard par le propriétaire du domaine** (aucune
modification DNS faite par l'agent) :

| Nom | Type | Cible | Proxy |
| --- | --- | --- | --- |
| `bi3lyx.com` (`@`) | CNAME | `a37492e6-4b0b-464e-9636-940dbba470e9.cfargotunnel.com` | Proxied (orange) |
| `www.bi3lyx.com` | CNAME | `a37492e6-4b0b-464e-9636-940dbba470e9.cfargotunnel.com` | Proxied (orange) |

Vérification : les deux noms résolvent vers des IP Cloudflare (`104.21.22.48`,
`172.67.202.239`).

`seed.bi3lyx.com` est **intact** : `92.119.129.173` (aucune modification).

Le réglage **Always Use HTTPS** a été activé dans Cloudflare (SSL/TLS → Edge
Certificates), ce qui assure la redirection 301 HTTP → HTTPS au niveau de l'edge.

### 3.4 Nginx (repli local)

- `nginx 1.26.3`, `active`, `enabled`
- Site par défaut Debian désactivé (symlink déplacé dans la sauvegarde, fichier conservé)
- Configuration active : `/etc/nginx/sites-available/bi3lyx.conf`
  (source : `deploy/nginx/bi3lyx-http-bootstrap.conf`)
- Reverse proxy `http://127.0.0.1:3001`, `server_tokens off`, challenge ACME servi
  depuis `/var/www/certbot`
- Configuration HTTPS définitive prête mais non installée :
  `deploy/nginx/bi3lyx.conf` (TLS 1.2/1.3, HTTP/2, www → apex)
- Testé : 7 locales, `www`, sitemap 119 URL, RSS, robots, assets et en-têtes → tous OK
  en local via `Host: bi3lyx.com`.

### 3.5 TLS

- Le TLS public est terminé par **Cloudflare** (certificat edge).
- Certificat observé :
  - `subject=CN=bi3lyx.com`
  - `issuer=C=US, O=Let's Encrypt, CN=YE2`
  - validité : **13/11/2026 → 11/02/2027**
  - SAN : `DNS:*.bi3lyx.com, DNS:bi3lyx.com`
- Renouvellement : automatique côté Cloudflare (Universal SSL), sans action serveur.
- `certbot 4.0.0` et `certbot.timer` sont installés/actifs mais **aucun certificat
  Let's Encrypt local n'a pu être obtenu** : les ports 80/443 sont filtrés en amont
  par Contabo, donc le challenge HTTP-01 est impossible. Ce n'est pas bloquant avec le
  tunnel.

---

## 4. Tests effectués et résultats

### 4.1 Disponibilité publique

| Test | Résultat |
| --- | --- |
| `https://bi3lyx.com/en` | **200** |
| `https://bi3lyx.com/fr` | **200** |
| `https://bi3lyx.com/ar` | **200** |
| `https://bi3lyx.com/zh-CN` | **200** |
| `https://bi3lyx.com/ru` | **200** |
| `https://bi3lyx.com/fa` | **200** |
| `https://bi3lyx.com/es` | **200** |
| `https://www.bi3lyx.com/{7 langues}` | **200** (7/7) |
| `https://bi3lyx.com/` | **307** → `/en` (attendu) |
| Temps de réponse | 0,08 à 0,18 s |

### 4.2 Contenu et ressources

| Test | Résultat |
| --- | --- |
| `sitemap.xml` | **200**, **119 URL** |
| `robots.txt` | **200** |
| `feed.xml` (RSS) | **200** |
| CSS `/_next/static/...css` | **200**, 230 514 octets, `text/css` |
| JS `/_next/static/...js` | **200**, 24 307 octets, `application/javascript` |
| Image `icon.svg` | **200**, `image/svg+xml` |
| `<html lang>` / `dir` (ar, fa RTL) | corrects |
| Titre localisé (`fr`) | « Site officiel de l'écosystème BI3 » |

### 4.3 Redirections et en-têtes

| Test | Résultat |
| --- | --- |
| `http://bi3lyx.com/` | **301** → `https://bi3lyx.com/` |
| `http://bi3lyx.com/fr` | **301** → `https://bi3lyx.com/fr` |
| `http://www.bi3lyx.com/` | **301** → `https://www.bi3lyx.com/` |
| `http://www.bi3lyx.com/ar` | **301** → `https://www.bi3lyx.com/ar` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |
| `Content-Security-Policy` | présente (`default-src 'self'… frame-ancestors 'none'`) |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Cross-Origin-Resource-Policy` | `same-origin` |
| `Server` | `cloudflare` (aucun `Server: nginx` → trafic direct vers 3001) |

### 4.4 Résilience

| Test | Résultat |
| --- | --- |
| `kill -9` du processus applicatif | nouveau PID + **HTTPS 200 en 7,1 s** |
| `systemctl restart cloudflared` | **HTTPS 200 en 22,9 s** |
| Enregistrement du tunnel après restart | ~5 s (4 connexions, `fra03/fra10/fra14/fra20`) |
| Reconnexions intempestives après ajout du résolveur dédié | **0** sur la période observée |
| `systemctl is-enabled` | `bi3lyx-website`, `nginx`, `cloudflared`, `certbot.timer` → **enabled** |
| `systemd-analyze verify` | aucune erreur |

### 4.5 Exposition réseau

| Port | État |
| --- | --- |
| 80 | Nginx local uniquement ; **filtré en amont** par Contabo (non requis) |
| 443 | Non utilisé (TLS Cloudflare) ; **filtré en amont** |
| 3001 | **127.0.0.1 uniquement** ; inaccessible depuis Internet (timeouts vérifiés depuis l'Irlande et la Russie) |

---

## 5. Sécurité

- Aucun pare-feu local n'était actif (`iptables` en `ACCEPT`, pas de nftables/ufw) ;
  rien n'a été désactivé.
- Aucun port entrant n'est nécessaire : le tunnel est **sortant**.
- L'application n'écoute plus que sur la boucle locale.
- Les secrets (`/etc/cloudflared/token`, `/root/cloudflared-token`) sont en `600 root:root`.
- Aucun code métier, aucune donnée, aucun secret, aucun projet/nœud blockchain BI3LYX
  n'a été modifié.
- Aucun fichier supprimé : les configurations remplacées sont archivées (section 6).

---

## 6. Sauvegardes

Répertoire : `/root/backups/bi3lyx-20261113-162535/`

| Élément | Contenu |
| --- | --- |
| `nginx-etc-post-install.tar.gz` | `/etc/nginx` après installation |
| `bi3lyx-website.service` | unité système |
| `bi3lyx-website.service.d/` | ancien drop-in |
| `10-public-fallback.conf` | exposition publique temporaire retirée |
| `cloudflared-10-http2.conf.bak` | drop-in tunnel avant ajout DNS/IPv4 |
| `default.symlink` | ancien site Nginx par défaut |
| `listeners-before.txt` | état des ports avant intervention |

Sauvegardes antérieures conservées. Aucune suppression effectuée.

---

## 7. Limites et points d'attention

1. **Redémarrage complet du serveur non exécuté.** Les nœuds blockchain BI3LYX ne
   doivent pas être interrompus. La persistance est vérifiée par `enabled` +
   `WantedBy=multi-user.target` pour les trois services. Un redémarrage planifié
   pourra être fait par le propriétaire ; le site reviendra automatiquement.
2. **Ports 80/443 toujours filtrés par Contabo.** Sans impact avec le tunnel, mais
   Let's Encrypt local (HTTP-01) reste impossible tant qu'ils ne sont pas ouverts.
   `certbot.timer` tourne sans certificat à renouveler.
3. **Certificat = Cloudflare Edge.** Son renouvellement est géré par Cloudflare
   (aucune action serveur). Ne pas désactiver Universal SSL dans le dashboard.
4. **`www` n'est pas redirigé vers l'apex.** Les deux servent le site en 200. Si une
   canonicalisation est souhaitée, ajouter une Redirect Rule Cloudflare
   (`www.bi3lyx.com/*` → `https://bi3lyx.com/$1`, 301).
5. **Dépendance réseau Contabo.** Le tunnel utilise HTTP/2 et `8.8.8.8:53` car QUIC,
   `1.1.1.1:53` et `9.9.9.9:53` sont filtrés. Si Contabo change ses règles, revérifier
   `journalctl -u cloudflared`.
6. **`/etc/cloudflared/config.yml`** est un reliquat local non utilisé (ingress
   distant). Il peut être conservé ou archivé ; il n'affecte pas le service.
7. **Accès root temporaire.** Le fichier `/etc/sudoers.d/99-khaled-bi3lyx` a été
   supprimé après finalisation (voir section 9). Toute intervention root ultérieure
   nécessitera de le recréer.

---

## 8. Exploitation

```bash
# État des services
systemctl status bi3lyx-website.service
systemctl status cloudflared.service
systemctl status nginx

# Journaux
journalctl -u bi3lyx-website.service -f
journalctl -u cloudflared.service -f

# Après un nouveau build
systemctl restart bi3lyx-website.service

# Redémarrer le tunnel
systemctl restart cloudflared.service

# Vérification rapide
curl -s -o /dev/null -w '%{http_code}\n' https://bi3lyx.com/fr
curl -sI https://bi3lyx.com/fr | head -5
```

Fichiers de référence versionnés dans le projet :

- `deploy/systemd/bi3lyx-website.service.system`
- `deploy/scripts/setup-cloudflare-tunnel.sh`
- `deploy/nginx/bi3lyx-http-bootstrap.conf` (repli HTTP)
- `deploy/nginx/bi3lyx.conf` (HTTPS direct, si ports ouverts un jour)
- `deploy/scripts/enable-https.sh` (bascule Let's Encrypt si 80/443 ouverts)

---

## 9. Nettoyage de sécurité

Le fichier `/etc/sudoers.d/99-khaled-bi3lyx` (sudo sans mot de passe accordé
temporairement pour cette intervention) a été **supprimé** à la fin des opérations.
L'accès `sudo` de `khaled` revient à son fonctionnement normal (mot de passe).

---

## 10. Conclusion

La mise en production est **terminée et vérifiée en conditions réelles** :

- ✅ `https://bi3lyx.com` et `https://www.bi3lyx.com` répondent en **200** ;
- ✅ les **7 langues**, le sitemap (**119 URL**), le RSS, le robots.txt et les assets
  sont servis correctement ;
- ✅ **HTTP → HTTPS** en **301** ;
- ✅ certificat TLS valide, en-têtes de sécurité présents ;
- ✅ service applicatif **système**, `enabled` au boot, redémarrage automatique
  vérifié (7,1 s après `kill -9`) ;
- ✅ tunnel **enabled**, reconnexion automatique vérifiée (22,9 s) ;
- ✅ aucun port entrant exposé, application limitée à `127.0.0.1:3001` ;
- ✅ `seed.bi3lyx.com` et les nœuds blockchain BI3LYX intacts.

Le site reste accessible 24 h/24 après fermeture du terminal, déconnexion SSH, crash
du processus ou redémarrage du serveur (persistance vérifiée par `enabled`).
