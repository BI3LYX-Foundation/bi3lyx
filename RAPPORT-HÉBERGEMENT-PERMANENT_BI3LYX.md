# Rapport — Hébergement permanent du site BI3LYX

Date : 13 novembre 2026
Serveur : Contabo `vmi3740181` (185.176.252.236)
Utilisateur : `khaled` (UID 1001)
Projet : `/home/khaled/BI3LYX-WEBSITE`

## 1. Résumé exécutif

Le site BI3LYX est désormais servi par un service systemd dédié,
`bi3lyx-website.service`, activé au démarrage et redémarré automatiquement en
cas de panne. Il écoute sur `0.0.0.0:3001`, comme avant.

- Service : `bi3lyx-website.service` (unité systemd **utilisateur**)
- Fichier : `/home/khaled/.config/systemd/user/bi3lyx-website.service`
- Copie de référence : `deploy/systemd/bi3lyx-website.service`
- État : `active (running)` / `enabled`
- Démarrage au boot : assuré par `loginctl enable-linger khaled` (`Linger=yes`)
- Port : `3001`, écoute `0.0.0.0`
- Interruption lors de la bascule : **2,1 secondes**
- Test de panne simulée (`kill -9`) : redémarrage automatique en **6,4 secondes**

## 2. Processus existant identifié avant la bascule

| Élément | Valeur |
| --- | --- |
| PID | `355695` (`next-server (v16.4.6)`) |
| Commande | `npx next start -H 0.0.0.0 -p 3001` |
| Répertoire de travail | `/home/khaled/BI3LYX-WEBSITE` |
| Écoute | `0.0.0.0:3001` |
| Lanceur | superviseur Copilot détaché (PGID `355677`), dépendant d'une session |

Constat important : ce processus avait démarré le 12 novembre à 21:58, avant le
build final du 13 novembre à 13:16. Il servait donc un **build obsolète** :
`/fr`, `/ar`, `/zh-CN`, `/ru`, `/fa`, `/es` renvoyaient `404`. Le nouveau
service sert le build courant et toutes les locales répondent `200`.

Un second processus `next-server` (PID `321690`) écoute sur `0.0.0.0:3000`
avec un répertoire de travail supprimé (`.next/standalone (deleted)`). Il est
antérieur à l'intervention, n'est pas utilisé par le service et **n'a pas été
touché**.

## 3. Configuration retenue

Le projet utilise `output: "standalone"` (voir `next.config.ts`) et son script
`npm start` officiel est `node .next/standalone/server.js`. Le service exécute
donc directement ce serveur standalone, avec les mêmes paramètres réseau que
l'ancien processus.

Variables d'environnement :

- `NODE_ENV=production`
- `PORT=3001`
- `HOSTNAME=0.0.0.0`
- `NEXT_TELEMETRY_DISABLED=1`
- `NEXT_PUBLIC_SITE_URL=https://bi3lyx.com`
- `EnvironmentFile=-/home/khaled/BI3LYX-WEBSITE/.env.local` (optionnel ; ce
  fichier n'existe pas aujourd'hui, aucun secret n'a été créé ni modifié)

Permissions : le service tourne avec l'utilisateur `khaled`, propriétaire des
fichiers du projet. Aucun `chmod`/`chown` n'a été effectué.

## 4. Fichier systemd installé

`/home/khaled/.config/systemd/user/bi3lyx-website.service` :

```ini
[Unit]
Description=Site officiel BI3LYX (Next.js standalone, production)
Documentation=https://bi3lyx.com
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=0

[Service]
Type=simple
WorkingDirectory=/home/khaled/BI3LYX-WEBSITE
Environment=NODE_ENV=production
Environment=PORT=3001
Environment=HOSTNAME=0.0.0.0
Environment=NEXT_TELEMETRY_DISABLED=1
Environment=NEXT_PUBLIC_SITE_URL=https://bi3lyx.com
EnvironmentFile=-/home/khaled/BI3LYX-WEBSITE/.env.local
ExecStart=/usr/bin/node /home/khaled/BI3LYX-WEBSITE/.next/standalone/server.js
Restart=always
RestartSec=5
TimeoutStopSec=20
KillSignal=SIGTERM
SyslogIdentifier=bi3lyx-website
StandardOutput=journal
StandardError=journal
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
LockPersonality=true

[Install]
WantedBy=default.target
```

`StartLimitIntervalSec=0` évite tout verrouillage après des redémarrages
répétés. `Restart=always` couvre les arrêts anormaux comme les sorties propres.

## 5. Démarrage au boot et indépendance des sessions

`sudo` n'est pas disponible sans mot de passe sur ce serveur. L'unité a donc
été installée dans le gestionnaire systemd **utilisateur**, avec activation du
« linger » : le gestionnaire `user@1001.service` démarre automatiquement au
boot, sans qu'aucune session SSH, OpenCode ou Copilot ne soit ouverte.

Preuves relevées :

- `loginctl show-user khaled -p Linger` → `Linger=yes`
- Fichier persistant : `/var/lib/systemd/linger/khaled`
- `systemctl --user is-enabled bi3lyx-website.service` → `enabled`
- `systemctl --user list-dependencies default.target` contient
  `bi3lyx-website.service`
- Cgroup du processus :
  `/user.slice/user-1001.slice/user@1001.service/app.slice/bi3lyx-website.service`
  (et non un `session-*.scope` lié à une connexion)
- Le superviseur Copilot (PGID `355677`) a été arrêté ; le service ne dépend
  plus de lui.

## 6. Bascule et vérifications

### Bascule

1. Ancien superviseur Copilot arrêté proprement (`SIGTERM` au groupe).
2. Port `3001` libéré en moins de 250 ms.
3. Service démarré immédiatement.
4. Premier `HTTP 200` sur `/fr` : **2 118 ms** après le début de l'opération.

### Tests HTTP (service stable)

- 7 locales × 3 pages (`/`, `/actualites`, `/wallet`) : **21/21 en `200`**
- `lang` et `dir` corrects : `ar` et `fa` en `rtl`, les autres en `ltr`
- Titres localisés pour les 7 langues
- `hreflang` : 7 langues + `x-default`
- Sitemap : **119/119 URLs en `200`**
- Flux RSS localisés : **7/7 en `200`**
- Assets statiques (`/_next/static/...css` et `.js`) : `200`
- Article et page de documentation : `200`
- En-têtes présents : HSTS, CSP, `X-Frame-Options`, `X-Content-Type-Options`,
  `Referrer-Policy`, COOP, CORP
- Aucune erreur applicative dans le journal

### Redémarrage automatique

`kill -9` sur le PID principal :

- ancien PID `456247` → nouveau PID `456991`
- `HTTP 200` rétabli en **6 420 ms** (dont `RestartSec=5`)
- `NRestarts=1`, service `active (running)`

### Accès depuis l'extérieur

`http://185.176.252.236:3001/fr` répond `200` depuis l'extérieur du serveur :
le port 3001 est bien joignable et le service n'est pas limité à localhost.

## 7. Points d'attention

1. **Aucun reverse proxy HTTP/HTTPS actif.** `nginx` n'est pas installé,
   aucun processus n'écoute sur `80`/`443`, et `https://bi3lyx.com` renvoie
   « connection refused ». Le DNS `bi3lyx.com` pointe bien vers
   `185.176.252.236`. Le site est donc accessible sur le port `3001`, mais pas
   encore via `https://bi3lyx.com`. Conformément aux consignes, **Nginx, le
   DNS, Cloudflare et le pare-feu n'ont pas été modifiés**.
2. **Après chaque `npm run build`**, redémarrer le service pour charger le
   nouveau build :
   `systemctl --user restart bi3lyx-website.service`.
3. Le processus obsolète PID `321690` sur le port `3000` a été laissé en place
   (non utilisé par le service). Il pourra être arrêté lors d'une maintenance
   validée.
4. Une unité systemd **système** (`/etc/systemd/system/...`) nécessiterait un
   accès `sudo`. L'unité utilisateur avec linger offre les mêmes garanties de
   démarrage au boot et de redémarrage automatique, sans privilèges root.

## 8. Commandes d'exploitation

```bash
# État
systemctl --user status bi3lyx-website.service

# Redémarrer après un build
systemctl --user restart bi3lyx-website.service

# Arrêter / démarrer
systemctl --user stop bi3lyx-website.service
systemctl --user start bi3lyx-website.service

# Journaux en direct
journalctl --user -u bi3lyx-website.service -f

# Vérification HTTP
curl -I http://127.0.0.1:3001/fr
```

## 9. Ce qui n'a pas été modifié

- Code métier du site : aucun changement
- DNS, Cloudflare, pare-feu, Nginx : aucun changement
- Projet blockchain BI3LYX : aucun accès, aucun changement
- Dépendances : aucune installation
- Commit Git / déploiement : aucun (le projet n'est pas versionné Git)
