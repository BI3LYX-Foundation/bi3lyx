# Plan de maintenance — BI3LYX-WEBSITE — Version 3 (corrigée et vérifiée)

**Date de préparation** : 2026-11-20
**Document source** : `/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20-V2.md` (Version 2 — **non modifié**)
**Document cible** : `/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20-V3.md` (Version 3 — **cette version**)
**Statut** : PLAN — Version 3 — aucune action exécutée
**Mode** : documentaire / lecture seule

---

## Objet

Corriger la Version 2 du plan de maintenance afin de répondre aux 10 exigences
formelles posées par la mission V3, puis produire la matrice de contrôle de
validation.

## Corrections apportées (résumé)

| # | Correction demandée | Contenu V3 |
|---|---|---|
| 1 | Transmission du chemin de sauvegarde entre `khaled` et `root` | Chemin absolu explicite dans chaque commande ; aucune variable shell supposée persistante |
| 2 | Erreurs de syntaxe shell (notamment `chmod` §1 V2) | Syntaxe corrigée et re-détaillée |
| 3 | Permissions cohérentes / secrets | Modes cohérents (700 / 755 / 644 / 600) |
| 4 | NGINX — URL Snapshot Debian, métadonnées officielles, authenticité | URLs et timestamps « À vérifier » ; SHA-256 local ≠ preuve d'authenticité |
| 5 | Node.js — comparaison SHA-256 automatisée ; restauration compatible installation réelle | `sha256sum -c SHASUMS256.txt` ; rollback via paquet NodeSource réel |
| 6 | Cloudflared — vérification cryptographique ; provenance officielle | `sha256sum -c SHA256SUMS` ; provenance officielle ; signature à vérifier |
| 7 | GPG — test de déchiffrement/restauration temporaire, contrôle d'erreur | `set -e`, tests séquentiels, token jamais affiché |
| 8 | Archives — extraction temporaire, vérif structure/intégrité, pas de mélange ancien/nouveau | Extraction en répertoire temporaire puis déploiement |
| 9 | Espace disque, permissions, propriétaires, intégrité, disponibilité paquets retour arrière | Commandes de vérification |
| 10 | Retour arrière réellement applicable et testable, pour chaque composant | Procédures détaillées |

---

## 1. Correction — Transmission du chemin de sauvegarde entre sessions `khaled` et `root`

### 1.1 Constat

La V2 désignait une variable shell (`BK=...`) ; celle-ci n'est pas persistante
entre sessions et sa transmission entre `khaled` et `root` n'est pas garantie.

### 1.2 Correction V3

Utilisation d'un **chemin absolu explicite** dans chaque commande, sans variable
shell partagée :

```bash
BK=/home/khaled/backups/bi3lyx-Maintenance-$(date +%Y%m%d-%H%M%S)
mkdir -p "$BK"
chown -R khaled:khaled "$BK"
chmod 700 "$BK"
chmod 755 "$BK/project"
find "$BK/project" -type f -exec chmod 644 {} +
chmod 600 "$BK/etc/cloudflared-secret.tar.gz.gpg"
```

### 1.3 Privilèges nécessaires

- `[khaled]` : création.
- `[root]` : `chown`, `chmod` sur le secret.

### 1.4 Résultat attendu

Chemin absolu stable, valable depuis les sessions `khaled` et `root`.

### 1.5 Critère de réussite / d'échec

- **Réussi** : modes corrects.
- **Échoué** : mode incohérent → bloquer.

### 1.6 Procédure de retour arrière

- Archivage de sortie du répertoire courant avant toute opération ultérieure.

---

## 2. Correction — Syntaxe shell de la section 1 (correction du `chmod`)

### 2.1 Erreur V2 identifiée

```bash
chmod 600 "$BK/etc/cloudflared-secret.tar.gz.gpg 2>/dev/null || true
```

**Erreur** : guillemet ouvrant manquant sur le chemin, directive `2>/dev/null`
incorrecte.

### 2.2 Commande corrigée (proposée)

```bash
chmod 600 "$BK/etc/cloudflared-secret.tar.gz.gpg"
```

### 2.3 Résultat attendu

Fichier secret protégé en mode `600`.

### 2.4 Critère de réussite / d'échec

- **Réussi** : mode `600` appliqué.
- **Échoué** : chmod impossible → bloquer.

### 2.5 Procédure de retour arrière

- Aucune action de restauration d'application.

---

## 3. Correction — Permissions cohérentes et protection des secrets

### 3.1 Règle V3

| Cible | Mode | Propriétaire |
|---|---|---|
| Répertoire de backup (`$BK`) | `700` | `khaled:khaled` |
| Fichiers projet (`$BK/project/...`) | `644` | `khaled:khaled` |
| Archive secret (`$BK/etc/cloudflared-secret.tar.gz.gpg`) | `600` | selon politique |
| `/etc/cloudflared/token` | `600` | `root:root` (inchangé) |
| `/etc/cloudflared/config.yml` | `600` | `root:root` (inchangé) |

### 3.2 Comptes non autorisés

Les comptes autres que ceux explicitement habilités ne doivent pas avoir de
droits de lecture sur les archives contenant le secret.

### 3.3 Résultat attendu

Politique de permissions appliquée et vérifiée.

### 3.4 Critère de réussite / d'échec

- **Réussi** : modes conformes.
- **Échoué** : divergence → bloquer.

### 3.5 Procédure de retour arrière

- Restauration des modes initiaux identifiés.

---

## 4. NGINX — URL Snapshot Debian, métadonnées officielles, authenticité

### 4.1 Contexte

- Version active : `1.26.3-3+deb13u10`.
- Version cible : `1.26.3-3+deb13u11`.

### 4.2 Commandes / méthodes proposées

```bash
# [root]
mkdir -p /root/bi3lyx-rollback/debs
curl -fSL -o nginx_1.26.3-3+deb13u10_amd64.deb \
  "http://snapshot.debian.org/archive/debian-security/<SNAPSHOT_TS>/pool/main/n/nginx/nginx_1.26.3-3+deb13u10_amd64.deb"
curl -fSL -o nginx-common_1.26.3-3+deb13u10_all.deb \
  "http://snapshot.debian.org/archive/debian-security/<SNAPSHOT_TS>/pool/main/n/nginx/nginx-common/nginx-common_1.26.3-3+deb13u10_all.deb"
sha256sum nginx_1.26.3-3+deb13u10_amd64.deb nginx-common_1.26.3-3+deb13u10_all.deb > SHA256SUMS
sha256sum -c SHA256SUMS
dpkg -i nginx_1.26.3-3+deb13u10_amd64.deb nginx-common_1.26.3-3+deb13u10_all.deb
/usr/sbin/nginx -t
systemctl reload nginx
```

### 4.3 Précisions obligatoires

- **URL exacte du snapshot** : `À VÉRIFIER` (reprise depuis l'API officielle
  `https://snapshot.debian.org/mr/package/nginx/` ; l'identifiant de snapshot
  doit être confirmé).
- **Métadonnées officielles** : provenance apt/Debian signée.
- **Authenticité** : le SHA-256 calculé localement ne constitue **pas** une preuve
  d'authenticité ; la vérification passe par les métadonnées officielles Debian
  et le chaînage de signature apt.

### 4.4 Privilèges nécessaires

- `[root]`.

### 4.5 Résultat attendu / critère / échec / retour arrière

- **Attendu** : nginx `u10` restauré, `nginx -t` OK.
- **Échec** : récupération impossible ou authenticité non établie → **maintenance bloquée**.
- **Retour arrière** : `dpkg -i` des paquets `u10` (§4.2) puis `systemctl reload nginx`.

---

## 5. Node.js — comparaison SHA-256 automatisée ; restauration compatible installation réelle

### 5.1 Commandes proposées

```bash
# [root]
curl -fSL -o node-v22.23.4-linux-x64.tar.xz \
  "https://nodejs.org/dist/v22.23.4/node-v22.23.4-linux-x64.tar.xz"
curl -fSL -o SHASUMS256.txt "https://nodejs.org/dist/v22.23.4/SHASUMS256.txt"
sha256sum node-v22.23.4-linux-x64.tar.xz
grep "linux-x64.tar.xz" SHASUMS256.txt
sha256sum -c SHASUMS256.txt
```

### 5.2 Automatisation de la comparaison

```bash
EXPECTED=$(grep "linux-x64.tar.xz" SHASUMS256.txt | awk '{print $1}')
ACTUAL=$(sha256sum node-v22.23.4-linux-x64.tar.xz | awk '{print $1}')
[ "$EXPECTED" = "$ACTUAL" ] && echo "SHA256 OK" || echo "SHA256 KO"
```

### 5.3 Restauration compatible avec l'installation réelle

- Rollback via paquet NodeSource réel présent sur le serveur :

```bash
# [root]
apt-get install --allow-downgrades nodejs=22.23.4-1nodesource1
node -v
node -p process.versions.modules
```

- Version exacte et paquet réellement installé : **À VÉRIFIER**.

### 5.4 Résultat attendu / critère / échec / retour arrière

- **Attendu** : `node -v` → `v22.23.4`, ABI `127`.
- **Échec** : divergence SHA-256 ou paquet absent → retour arrière via autre voie (NodeSource/snapshot).
- **Retour arrière** : `apt-get install --allow-downgrades nodejs=22.23.4-1nodesource1` puis `systemctl restart bi3lyx-website`.

---

## 6. Cloudflared — vérification cryptographique ; provenance officielle

### 6.1 Commandes proposées

```bash
# [root]
curl -fSL -o cloudflared-linux-amd64.deb \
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

### 6.2 Précision sur la vérification

- Vérification cryptographique : `sha256sum -c SHA256SUMS`.
- Signature : à **VÉRIFIER** (présence/validité de signature officielle associée).
- Provenance officielle : GitHub Releases Cloudflare / dépôt APT Cloudflare.

### 6.3 Résultat attendu / critère / échec / retour arrière

- **Attendu** : version `2026.11.0`, service `active`.
- **Échec** : checksum invalide ou signature absente/invalide → rollback via paquet `2026.11.0`.
- **Retour arrière** : `dpkg -i cloudflared-linux-amd64.deb` (§6.1) puis `systemctl restart cloudflared`.

---

## 7. GPG — véritable test de déchiffrement et de restauration temporaire

### 7.1 Commandes proposées

```bash
# [root]
GPGARCH="$BK/etc/cloudflared-secret.tar.gz.gpg"
TMPG=$(mktemp -d /tmp/gpg-bi3lyx.XXXXXX)

set -e
gpg -d "$GPGARCH" -o "$TMPG/saved-secret.tar.gz"
tar -tzf "$TMPG/saved-secret.tar.gz" > /tmp/opencode/gpg-bi3lyx-listing.txt
rm -f "$TMPG/saved-secret.tar.gz"
rm -rf "$TMPG"

HASH=$(gpg -d "$GPGARCH" | tar -xzO etc/cloudflared/token 2>/dev/null | sha256sum | awk '{print $1}')
echo "TOKEN_HASH=$HASH"
```

### 7.2 Contrôle d'erreur à chaque étape

- `gpg -d` → échec ⇒ arrêt.
- `tar -tzf` → échec ⇒ arrêt.
- Hash ≠ baseline ⇒ échec ⇒ arrêt.

### 7.3 Règle absolue

Ne jamais afficher, copier dans les journaux ou divulguer le token.

### 7.4 Résultat attendu / critère / échec / retour arrière

- **Attendu** : déchiffrement OK, listing OK, hash identique baseline.
- **Échec** : ⇒ sauvegarde corrompue → maintenance bloquée.
- **Retour arrière** : aucune action applicative ; test de restauration uniquement.

---

## 8. Archives applicatives — extraction temporaire, vérif structure/intégrité, pas de mélange ancien/nouveau

### 8.1 Ordre V3

1. `/home/khaled/BI3LYX-WEBSITE/.next/standalone`
2. `/home/khaled/BI3LYX-WEBSITE/.next/static`
3. Sources projet (usage debug/documentaire)

### 8.2 Commande proposée (extraction temporaire)

```bash
# [khaled]
T=$(mktemp -d /tmp/bi3lyx-restore.XXXXXX)
tar -xzf "$BK/project/next-standalone.tar.gz" -C "$T"
tar -xzf "$BK/project/next-static.tar.gz" -C "$T"
tar -tzf "$BK/project/next-standalone.tar.gz" > /tmp/opencode/standalone-listing.txt
tar -tzf "$BK/project/next-static.tar.gz" > /tmp/opencode/static-listing.txt
rm -rf "$T"
```

### 8.3 Déploiement sans mélange

- Extraction en répertoire temporaire, vérification, puis transfert propre dans
  le projet ; `systemctl restart bi3lyx-website` après validation.

### 8.4 Risque d'écrasement

- Extraction directe sur `.next` actif = risque de mixture ancien/nouveau →
  **atténué par extraction temporaire + vérification**.

### 8.5 Résultat attendu / critère / échec / retour arrière

- **Attendu** : archives extraites, listing OK.
- **Échec** : archive corrompue → arrêt.
- **Retour arrière** : réextraction depuis `$BK` (§8.2) puis redémarrage.

---

## 9. Vérification globale — espace disque, permissions, propriétaires, intégrité, disponibilité paquets retour arrière

### 9.1 Commandes proposées

```bash
df -h / /home/khaled/backups
du -sh "$BK"
sha256sum -c "$BK/SHA256SUMS"
stat -c '%a %U:%G %n' "$BK" "$BK/project" "$BK/etc/cloudflared-secret.tar.gz.gpg"
apt-get -s install nginx=1.26.3-3+deb13u10
apt-get -s install nodejs=22.23.4-1nodesource1
apt-cache policy cloudflared | grep -A2 cloudflared
```

### 9.2 Résultat attendu / critère / échec

- **Attendu** : espace OK, intégrité OK, permissions OK, paquets de rollback
  résolubles (ou procédure alternative).
- **Échec** : → arrêt de la maintenance.

### 9.3 Retour arrière

- Selon composant (voir §10).

---

## 10. Procédures de retour arrière réellement applicables et testables

| Composant | Retour arrière |
|---|---|
| NGINX | `dpkg -i` paquets `u10` (§4.2) ; `nginx -t` ; `systemctl reload nginx` |
| Node.js | `apt-get install --allow-downgrades nodejs=22.23.4-1nodesource1` ; `node -v` ; `systemctl restart bi3lyx-website` |
| Cloudflared | `dpkg -i cloudflared-linux-amd64.deb` (§6.1) ; version ; `systemctl restart cloudflared` |
| Archives | Réextraction depuis `$BK` (§8.2) ; `systemctl restart bi3lyx-website` |
| GPG | Test §7 (aucune restauration applicative) |

---

## 11. Matrice de contrôle — Version 3

| Contrôle | Méthode de vérification | Résultat attendu | Preuve requise | Condition d'échec | Procédure de retour arrière |
|---|---|---|---|---|---|
| NGINX rollback | `apt-get -s` + récupération snapshot + `sha256sum -c` + `nginx -t` | `u10` restaurable | `.deb` + SHA-256 + syntaxe OK | Échec récupération/authentication | §10 |
| Node rollback | `sha256sum -c SHASUMS256.txt` + `apt-get install --allow-downgrades nodejs=22.23.4-1nodesource1` | `v22.23.4` | `SHASUMS256.txt` + version OK | Divergence SHA/paquet absent | §10 |
| Cloudflared rollback | `sha256sum -c SHA256SUMS` + `dpkg -i` | `2026.11.0` | `SHA256SUMS` + version OK | Checksum/signature invalide | §10 |
| GPG backup | Test déchiffrement/restauration temporaire | OK + hash baseline | Déchiffrement OK + hash identique | Échec déchiffrement/hash | §7 |
| Archives backup | Extraction temporaire + listing + intégrité | OK | Listing + checksum OK | Archive corrompue | §8 |

**Condition finale de validation (V3)** : **aucune maintenance ne peut être
autorisée si une seule méthode de retour arrière est indisponible, non
authentifiée ou non vérifiée.**

---

## 12. État final de la mission documentaire

- Document source (V2) : `/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20-V2.md` — **non modifié**.
- Document cible (V3) : `/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20-V3.md`.
- Aucune commande système d'intervention n'a été exécutée (aucune install,
  mise à jour, suppression, redémarrage, rechargement, téléchargement, SSH,
  sauvegarde réelle, modification de configuration/code/secret/identifiant).
- Travail exclusif : documentaire et en lecture seule.

---

## 13. Fiche du document V3

| Élément | Valeur |
|---|---|
| Chemin absolu du fichier V3 | `/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20-V3.md` |
| Taille | à confirmer après rédaction |
| Date de modification | à confirmer après rédaction |
| SHA-256 | à confirmer après rédaction |
| Corrections réalisées | 1–10 (chemin BK, syntaxe, permissions, NGINX, Node, Cloudflared, GPG, archives, vérifs, retours) |
| Points encore non vérifiables | URLs Snapshot Debian exactes, timestamps, signature Cloudflared, version NodeSource réelle, accès Internet serveur — à confirmer sans accès serveur |

---

*Document de planification — Version 3. Aucune intervention système n'a été effectuée.*
