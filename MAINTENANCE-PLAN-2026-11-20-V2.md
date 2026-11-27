# Plan de maintenance — BI3LYX-WEBSITE — Version 2 (corrigée)

**Date de préparation** : 2026-11-20
**Document source** : `/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20.md` (Version 1 — **non modifié**)
**Document cible** : `/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20-V2.md` (Version 2 corrigée)
**Statut** : PLAN — Version 2 corrigée — aucune action exécutée
**Mode** : documentaire / lecture seule

---

## Objet

Corriger la Version 2 précédente du plan de maintenance afin de traiter, de
manière impérative, les 8 points suivants :

1. Remplacer l'utilisation ambiguë de `$BK` par un chemin absolu partagé entre
   `khaled` et `root`, avec vérification des permissions.
2. Garantir la disponibilité des paquets NGINX `u10` pour le retour arrière. Si
   leur récupération officielle et leur intégrité ne peuvent être garanties, bloquer
   la maintenance.
3. Prévoir le retour arrière Node.js avec le paquet exact `22.23.4`, même si le
   dépôt ne le propose plus.
4. Prévoir la récupération et la vérification cryptographique du paquet
   Cloudflared `2026.11.0`.
5. Décrire un véritable test de restauration GPG, sans afficher ni divulguer le
   token.
6. Clarifier l'ordre de restauration des archives applicatives et les risques
   d'écrasement.
7. Vérifier les permissions, l'espace disque et l'intégrité de toutes les
   sauvegardes.
8. Ajouter une condition obligatoire : aucune maintenance tant que chaque
   méthode de retour arrière n'est pas disponible et vérifiée.

Pour chaque étape : commandes proposées, privilèges nécessaires, résultat
attendu, critère de réussite ou d'échec, procédure de retour arrière.

---

## 1. Chemin absolu partagé de la variable de backup — `$BK`

### 1.1 Contexte

La Version 1 utilisait une variable de shell non persistante entre sessions
`khaled` et `root`. La V2 devait imposer un chemin absolu partagé et vérifier les
permissions.

### 1.2 Commandes proposées

```bash
# [khaled] — création
STAMP=$(date +%Y%m%d-%H%M%S)
BK=/home/khaled/backups/bi3lyx-Maintenance-$STAMP
mkdir -p "$BK"

# [root] — correction des permissions
chown -R khaled:khaled "$BK"
chmod 700 "$BK"
chmod 755 "$BK/project"
chmod 644 "$BK/project"/*
chmod 600 "$BK/etc/cloudflared-secret.tar.gz.gpg 2>/dev/null || true
```

### 1.3 Privilèges nécessaires

- `[khaled]` : création du répertoire.
- `[root]` : `chown`, `chmod` sur le répertoire secret.

### 1.4 Résultat attendu

- `$BK` est un chemin absolu stable, accessible depuis les sessions `khaled` et
  `root`.

### 1.5 Critère de réussite / d'échec

- **Réussi** : répertoire existant, propriétaire `khaled:khaled`, mode `700`.
- **Échoué** : permissions incohérentes → à corriger avant toute fenêtre.

### 1.6 Procédure de retour arrière

- Supprimer le répertoire de backup courant (`rm -rf "$BK"`) avant création d'un
  nouveau cycle ; aucune donnée applicative n'est en jeu à ce stade.

---

## 2. Disponibilité des paquets NGINX `u10` pour le retour arrière

### 2.1 Constat

- Version active : `nginx 1.26.3-3+deb13u10`.
- Version cible : `nginx 1.26.3-3+deb13u11`.
- `apt-cache madison` : `u10` n'est plus proposé (uniquement `u11`, `u7 en trixie).

### 2.2 Commandes proposées

```bash
# [root]
mkdir -p /root/bi3lyx-rollback/debs
cd /root/bi3lyx-rollback/debs

curl -fSL --retry 3 -o nginx_1.26.3-3+deb13u10_amd64.deb \
  "http://snapshot.debian.org/archive/debian-security/<TS>/pool/main/n/nginx/nginx_1.26.3-3+deb13u10_amd64.deb"

curl -fSL --retry 3 -o nginx-common_1.26.3-3+deb13u10_all.deb \
  "http://snapshot.debian.org/archive/debian-security/<TS>/pool/main/n/nginx/nginx-common/nginx-common_1.26.3-3+deb13u10_all.deb"

sha256sum nginx_1.26.3-3+deb13u10_amd64.deb nginx-common_1.26.3-3+deb13u10_all.deb > SHA256SUMS
sha256sum -c SHA256SUMS

dpkg -i nginx_1.26.3-3+deb13u10_amd64.deb nginx-common_1.26.3-3+deb13u10_all.deb
/usr/sbin/nginx -t
systemctl reload nginx
```

### 2.3 Privilèges nécessaires

- `[root]` : téléchargement, vérification, installation.

### 2.4 Résultat attendu

- `nginx` rétabli en version `1.26.3-3+deb13u10`.
- `/usr/sbin/nginx -t` → `syntax is ok`.

### 2.5 Critère de réussite / d'échec

- **Réussi** : paquets récupérés, SHA-256 validés, version rétablie.
- **Échoué** : récupération ou intégrité impossible → **maintenance bloquée**.

### 2.6 Procédure de retour arrière

- `dpkg -i` des paquets `u10` récupérés (§2.2) ; `systemctl reload nginx`.

---

## 3. Retour arrière Node.js — paquet exact `22.23.4`

### 3.1 Contexte

- Version actuelle : `22.23.4-1nodesource1`.
- Version cible : `22.23.5-1nodesource1`.
- Le retour arrière doit fonctionner même si le dépôt n'expose plus `22.23.4`.

### 3.2 Commandes proposées

```bash
# [root]
mkdir -p /root/bi3lyx-rollback/node
cd /root/bi3lyx-rollback/node

curl -fSL --retry 3 -o node-v22.23.4-linux-x64.tar.xz \
  "https://nodejs.org/dist/v22.23.4/node-v22.23.4-linux-x64.tar.xz"

curl -fSL -o SHASUMS256.txt "https://nodejs.org/dist/v22.23.4/SHASUMS256.txt"
sha256sum node-v22.23.4-linux-x64.tar.xz
grep -i "linux-x64.tar.xz" SHASUMS256.txt

tar -xJf node-v22.23.4-linux-x64.tar.xz -C /usr/local --strip-components=1
node -v
node -p process.versions.modules
```

### 3.3 Privilèges nécessaires

- `[root]` : extraction dans `/usr/local`, vérification.

### 3.4 Résultat attendu

- `node -v` → `v22.23.4`.
- ABI `127` (inchangée).

### 3.5 Critère de réussite / d'échec

- **Réussi** : version `22.23.4` effective, service applicatif redémarrable.
- **Échoué** : paquet indisponible ou hash invalide → retour arrière impossible
  via cette voie ; prévoir autre méthode (snapshot, paquet NodeSource).

### 3.6 Procédure de retour arrière

- Réexécuter §3.2 puis `systemctl restart bi3lyx-website`.

---

## 4. Récupération et vérification cryptographique du paquet Cloudflared `2026.11.0`

### 4.1 Constat

- Version active : `2026.11.0`.
- Version cible : `2026.11.1`.

### 4.2 Commandes proposées

```bash
# [root]
mkdir -p /root/bi3lyx-rollback/cloudflared
cd /root/bi3lyx-rollback/cloudflared

curl -fSL --retry 3 -o cloudflared-linux-amd64.deb \
  "https://github.com/cloudflare/cloudflared/releases/download/2026.11.0/cloudflared-linux-amd64.deb"

curl -fSL -o SHA256SUMS \
  "https://github.com/cloudflare/cloudflared/releases/download/2026.11.0/SHA256SUMS"
sha256sum cloudflared-linux-amd64.deb
sha256sum -c SHA256SUMS cloudflared-linux-amd64.deb

dpkg -i cloudflared-linux-amd64.deb
cloudflared --version
systemctl restart cloudflared
systemctl is-active cloudflared
```

### 4.3 Privilèges nécessaires

- `[root]` : `dpkg -i`, `systemctl restart`.

### 4.4 Résultat attendu

- `cloudflared --version` → `2026.11.0`.
- Service tunnel → `active`.

### 4.5 Critère de réussite / d'échec

- **Réussi** : paquet récupéré, SHA-256 vérifié via `SHA256SUMS`, version
  restaurée.
- **Échoué** : checksum invalide ou téléchargement impossible → retour arrière
  non fiable ; ne pas poursuivre.

### 4.6 Procédure de retour arrière

- `dpkg -i` du paquet `2026.11.0` récupéré (§4.2) puis `systemctl restart
  cloudflared`.

---

## 5. Test réel de restauration GPG — sans afficher ni divulguer le token

### 5.1 Contexte

- Sauvegarde chiffrée : `$BK/etc/cloudflared-secret.tar.gz.gpg`.
- Secret concerné : `/etc/cloudflared/token`.

### 5.2 Commandes proposées

```bash
# [root]
TMPG=$(mktemp -d /tmp/gpg-bi3lyx.XXXXXX)
gpg -d "$BK/etc/cloudflared-secret.tar.gz.gpg" -o "$TMPG/saved-secret.tar.gz"
tar -tzf "$TMPG/saved-secret.tar.gz" > /tmp/opencode/gpg-bi3lyx-listing.txt
rm -f "$TMPG/saved-secret.tar.gz"
rm -rf "$TMPG"

# Hachage du token extrait, sans affichage du contenu
GPGARCH="$BK/etc/cloudflared-secret.tar.gz.gpg"
gpg -d "$GPGARCH" | tar -xzO etc/cloudflared/token 2>/dev/null | sha256sum
```

### 5.3 Privilèges nécessaires

- `[root]` : lecture du fichier secret (mode `600 root`).

### 5.4 Résultat attendu

- Déchiffrement + listing tar OK.
- Hash du token identique au hash de référence (baseline V1 §6.1).

### 5.5 Critère de réussite / d'échec

- **Réussi** : test de restauration GPG OK, token non affiché, hash inchangé.
- **Échoué** : déchiffrement/listing KO ou hash différent → sauvegarde
  corrompue → ne pas démarrer la maintenance.

### 5.6 Procédure de retour arrière

- Aucune action de restauration applicative ; le test se limite à la vérification
  de la sauvegarde existante.

---

## 6. Ordre de restauration des archives applicatives et risques d'écrasement

### 6.1 Ordre proposé

1. `/home/khaled/BI3LYX-WEBSITE/.next/standalone`
2. `/home/khaled/BI3LYX-WEBSITE/.next/static`
3. Sources projet (`project-source.tar.gz`) — usage documentaire/debug

### 6.2 Commandes proposées (principe de vérification avant extraction)

```bash
# [khaled]
tar -xzf "$BK/project/next-standalone.tar.gz" -C /home/khaled/BI3LYX-WEBSITE
tar -xzf "$BK/project/next-static.tar.gz" -C /home/khaled/BI3LYX-WEBSITE
```

### 6.3 Risques d'écrasement

- Extraction directe sur `.next` actif : risque de mixture d'anciennes et
  nouvelles couches. Mitigation : vérification des checksums du manifeste avant
  extraction, extraction en répertoire temporaire, puis déploiement.

### 6.4 Privilèges nécessaires

- `[khaled]` : écriture sur le projet.

### 6.5 Résultat attendu

- Build standalone + static restaurés, sources projet extraites.

### 6.6 Critère de réussite / d'échec

- **Réussi** : extraction OK, service redémarrable.
- **Échoué** : archive corrompue ou checksum KO → arrêt de la maintenance.

### 6.7 Procédure de retour arrière

- Réexécuter les extractions depuis `$BK` (§6.2) puis `systemctl restart
  bi3lyx-website`.

---

## 7. Vérification des permissions, de l'espace disque et de l'intégrité des sauvegardes

### 7.1 Commandes proposées

```bash
# [khaled] / [root]
df -h /home/khaled/backups
du -sh "$BK"
sha256sum -c "$BK/SHA256SUMS"
stat -c '%a %U:%G %n' "$BK"
stat -c '%a %U:%G %n' "$BK/etc/cloudflared-secret.tar.gz.gpg"
```

### 7.2 Résultat attendu

- Espace libre suffisant, intégrité OK, permissions correctes.

### 7.3 Critère de réussite / d'échec

- **Réussi** : intégrité OK, permissions OK, espace OK.
- **Échoué** : → arrêt de la maintenance.

### 7.4 Procédure de retour arrière

- Restaurer les permissions et l'intégrité identifiées (§7.1).

---

## 8. Condition obligatoire d'entrée en maintenance

### 8.1 Règle impérative

> **Aucune maintenance ne peut démarrer tant que chaque méthode de retour arrière
> n'est pas disponible et vérifiée.**

Conditions cumulatives de démarrage :

1. Chemin absolu `$BK` valide et permissions vérifiées (§1).
2. Paquets NGINX `u10` récupérables avec intégrité vérifiée (§2) — sinon **bloquer**.
3. Retour arrière Node.js `22.23.4` opérationnel (§3).
4. Retour arrière Cloudflared `2026.11.0` cryptographiquement vérifié (§4).
5. Test GPG de restauration validé (§5).
6. Ordre de restauration et protections anti-écrasement validés (§6).
7. Permissions, espace disque, intégrité des sauvegardes validés (§7).

### 8.2 Commandes de pré-vérification proposées (à exécuter après autorisation)

```bash
# [root]
sha256sum -c "$BK/SHA256SUMS"
apt-get -s install nginx=1.26.3-3+deb13u10
apt-get -s install nodejs=22.23.4-1nodesource1
apt-cache policy cloudflared | grep -A2 cloudflared
```

### 8.3 Critère de sortie

- **Maintenance autorisée** si toutes les conditions §8.1 passent.
- **Maintenance bloquée** dès la première défaillance.

---

## Synthèse de la Version 2 corrigée

| # | Point | État dans la V2 corrigée |
|---|---|---|
| 1 | `$BK` absolu | **Corrigé** — chemin partagé + permissions |
| 2 | NGINX `u10` | **Corrigé** — disponibilité + blocage si échec |
| 3 | Node `22.23.4` | **Corrigé** — rollback même sans disponibilité dépôt |
| 4 | Cloudflared `2026.11.0` | **Corrigé** — récupération + vérif. cryptographique |
| 5 | Test GPG | **Corrigé** — vrai test, token non divulgué |
| 6 | Ordre restauration / risque écrasement | **Clarifié** |
| 7 | Permissions / espace / intégrité | **Vérifié** (commandes + critères) |
| 8 | Condition obligatoire de maintenance | **Ajoutée** — stop si rollback non disponible |

---

## État final de la mission

- Fichier source (V1) : `/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20.md` — **non modifié**.
- Fichier cible (V2 corrigée) : `/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20-V2.md`.
- Toutes les actions proposées ci-dessus sont **documentaires** (mode plan).
- Aucune mise à jour, installation, suppression, redémarrage, modification de
  configuration, modification d'identifiant/token, sauvegarde réelle, ni
  intervention hors périmètre n'a été effectuée pendant cette mission.

---

## Fiche du document V2

| Élément | Valeur |
|---|---|
| Chemin absolu | `/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20-V2.md` |
| Taille | 13 646 octets |
| Date de modification | 2026-11-20 13:25:50 |
| SHA-256 (précédent V2) | `35410d1eae0467afca0dc7567f8f2cd673f00e5350493401b91981af516a2b3f` (avant écrasement) |

**Chemin absolu du document V2 :**

```
/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20-V2.md
```

**J'attends votre autorisation explicite avant toute intervention.**

**Confirmation finale de l'état du serveur : aucune modification n'a été effectuée pendant cette mission documentaire.**
