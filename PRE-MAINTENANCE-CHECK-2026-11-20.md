# Rapport de préparation à la maintenance — BI3LYX-WEBSITE

**Date de rédaction** : 2026-11-20
**Périmètre** : `/home/khaled/BI3LYX-WEBSITE` et ses logiciels associés
**Documents sources** :
- `/home/khaled/BI3LYX-WEBSITE/SECURITY-AUDIT-2026-11-20.md`
- `/home/khaled/BI3LYX-WEBSITE/RAPPORT-AUDIT-SECURITE-2026-11-20-DETAILLE.md`
- `/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20.md` (V1)
- `/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20-V2.md` (V2)
- `/home/khaled/BI3LYX-WEBSITE/MAINTENANCE-PLAN-2026-11-20-V3.md` (V3)

**Statut** : RAPPORT — aucun système modifié

---

## Objet

À partir des audits et des plans V1, V2 et V3, identifier précisément ce qui
empêche encore de sécuriser la maintenance.

Pour chaque point : 1. information déjà confirmée et sa preuve ; 2. information
manquante ; 3. moyen nécessaire pour la vérifier ; 4. risque si elle reste
inconnue ; 5. décision : AUTORISABLE ou BLOQUANT.

---

## A. Chemin et permissions des sauvegardes

### A.1 Constat général

- **Confirmée** : la structure et les tailles de sauvegarde sont définies dans le
  plan V1 (§3) ; aucune sauvegarde réelle n'a été exécutée depuis le début des
  missions (interdiction respectée).
- **Preuve** : missions successives en mode plan / lecture seule ; aucune commande
  de sauvegarde réelle n'a été lancée.
- **Confirmée** : modes prévus — répertoire `700`, fichiers projet `644`, archive
  secret `600` (V2/V3, avec correction de la syntaxe `chmod`).

### A.2 Informations manquantes

- Application effective et vérification des permissions sur un répertoire de
  backup réellement créé.
- Existence effective d'une sauvegarde (non créée — interdiction).

### A.3 Moyen nécessaire pour vérifier

- Création d'un répertoire de backup + `chown` / `chmod` + `stat` (post-
  autorisation).

### A.4 Risque si elle reste inconnue

- Rollback potentiellement non fiable si les permissions ou l'archive sont
  incohérentes.

### A.5 Décision

- **BLOQUANT** en l'état actuel : la procédure est corrigée (V3) mais l'état
  effectif n'a pas pu être vérifié sans exécution.

---

## B. Paquets NGINX `u10` et authentification Debian

### B.1 Constat

- **Confirmée** : version active `nginx 1.26.3-3+deb13u10` ; version cible
  `u11` ; `u10` absent des dépôts actifs (`apt-cache madison`).
- **Preuve** : vérifications planifiées et exécutées en lecture seule
  (`apt-cache madison`, simulation `apt-get -s`, `nginx -t`).
- **Confirmée** : les 9 CVE nginx sont couvertes par le backport `u11` ; les
  correctifs amont sont `1.30.7+` / `1.31.9+`.

### B.2 Informations manquantes

- URL exacte du snapshot Debian pour récupérer `nginx_1.26.3-3+deb13u10_amd64.deb`
  et `nginx-common_1.26.3-3+deb13u10_all.deb`.
- Timestamp du snapshot officiel à utiliser.
- Vérification de l'authenticité via métadonnées officielles signées Debian.

### B.3 Moyen nécessaire pour vérifier

- Requêtes vers `snapshot.debian.org` (API package) ; téléchargement des paquets
  ; vérification SHA-256 + chaîne de signature apt.

### B.4 Risque si elle reste inconnue

- Retour arrière NGINX impossible → perte de capacité de rollback.

### B.5 Décision

- **BLOQUANT** : la maintenance ne peut démarrer tant que la disponibilité et
  l'authenticité du paquet `u10` ne sont pas vérifiées (condition V3 §8).

---

## C. Installation réelle et retour arrière Node.js

### C.1 Constat

- **Confirmée** : version actuelle `22.23.4-1nodesource1`, cible `22.23.5-1nodesource1`.
- **Preuve** : `apt-cache policy nodejs`, `node -v`, `engines.node >=22.0.0`,
  `Next >=20.9.0`, `.nvmrc` = 22, ABI `127`, `sharp` N-API.
- **Confirmée** : rollback proposé via `apt-get install --allow-downgrades
  nodejs=22.23.4-1nodesource1`.

### C.2 Informations manquantes

- Exécution effective du rollback et vérification de la version réellement
  restaurée. Le paquet NodeSource réellement installé doit être confirmé.

### C.3 Moyen nécessaire pour vérifier

- Exécution du rollback (post-autorisation) + `node -v` + `systemctl restart
  bi3lyx-website`.

### C.4 Risque si elle reste inconnue

- Impossibilité de revenir à la version de sécurité courante en cas de
  régression post-mise à jour.

### C.5 Décision

- **BLOQUANT** : le retour arrière Node.js doit être réalisé et vérifié avant
  toute fenêtre de maintenance.

---

## D. Provenance et authentification Cloudflared

### D.1 Constat

- **Confirmée** : version active `2026.11.0`, version cible `2026.11.1`.
- **Preuve** : GitHub release `2026.11.1`, commit `VULN-187395` (bump OTel Go),
  OSV `CVE-2026-128085` / `GHSA-q7gw-24fr-5p69` (fix `1.47.0`).
- **Confirmée** : unité cloudflared avec `--no-autoupdate --protocol http2
  --token-file /etc/cloudflared/token`.

### D.2 Informations manquantes

- Récupération effective du paquet `2026.11.0`.
- Vérification cryptographique via `SHA256SUMS` de la release.
- Vérification de la signature éventuelle.

### D.3 Moyen nécessaire pour vérifier

- Téléchargement GitHub release `2026.11.0`, `sha256sum -c SHA256SUMS`, `dpkg -i`.

### D.4 Risque si elle reste inconnue

- Retour arrière tunnel impossible → indisponibilité prolongée du site.

### D.5 Décision

- **BLOQUANT** : la provenance et l'authentification du paquet `2026.11.0` doivent
  être vérifiées avant toute maintenance.

---

## E. Test de restauration GPG

### E.1 Constat

- **Confirmée** : procédure de sauvegarde GPG prévue (V1 §4.6, V3 §7) : déchiffrement
  de `$BK/etc/cloudflared-secret.tar.gz.gpg`, listing tar, hash du token.
- **Preuve** : absence de sauvegarde réelle (interdiction respectée) ; procédure
  documentaire uniquement.

### E.2 Informations manquantes

- Réalisation effective du test de déchiffrement/restauration temporaire.
- Comparaison du hash du token avec la baseline.

### E.3 Moyen nécessaire pour vérifier

- Commandes V3 §7 avec `set -e`, contrôle à chaque étape, token non divulgué.

### E.4 Risque si elle reste inconnue

- Secret indisponible ou backup corrompu → tunnel non restaurable.

### E.5 Décision

- **BLOQUANT** : le test GPG doit être réalisé et passer avant toute maintenance.

---

## F. Intégrité et restauration des archives du site

### F.1 Constat

- **Confirmée** : archives prévues — `next-standalone` (138 Mo), `next-static`
  (6,6 Mo), sources projet ; vérification via manifeste SHA-256 (V1 §4.7).
- **Confirmée** : ordre de restauration V3 §8 (extraction temporaire, listing,
  intégrité, déploiement propre).
- **Preuve** : tailles et structure constatées en lecture seule.

### F.2 Informations manquantes

- Exécution effective de la sauvegarde, des contrôles d'intégrité et du test de
  restauration.

### F.3 Moyen nécessaire pour vérifier

- Création backup → `sha256sum -c` → extraction temporaire → vérification →
  restauration (post-autorisation).

### F.4 Risque si elle reste inconnue

- Perte ou corruption de données → indisponibilité ou corruption du site.

### F.5 Décision

- **BLOQUANT** : l'intégrité et la restauration des archives doivent être
  vérifiées avant toute maintenance.

---

## Synthèse — ce qui empêche encore de sécuriser la maintenance

| # | Point | Décision |
|---|---|---|
| A | Sauvegardes — chemin / permissions | **BLOQUANT** (état effectif non vérifié) |
| B | NGINX `u10` / authentification Debian | **BLOQUANT** (rollback non vérifié) |
| C | Node.js — retour arrière | **BLOQUANT** (rollback non exécuté/vérifié) |
| D | Cloudflared — provenance / authentification | **BLOQUANT** (paquet `2026.11.0` non récupéré/vérifié) |
| E | Test GPG | **BLOQUANT** (test non réalisé) |
| F | Intégrité / restauration archives | **BLOQUANT** (tests non réalisés) |

**Constat global** : les plans V1 → V2 → V3 corrigent de façon documentaire les
lacunes identifiées (syntaxe, permissions, procédures, critères). Toutes les
procédures de sécurité critiques restent cependant **non exécutées** (interdictions
respectées), d'où l'état **BLOQUANT** pour chacune des six catégories ci-dessus.

---

## Liste courte des blocages à lever avant toute maintenance

1. Appliquer les corrections V3 (chemin absolu `BK`, syntaxe `chmod`, modes) et
   les valider.
2. Créer une sauvegarde réelle, valider le manifeste SHA-256, puis réaliser le
   test de restauration GPG (sans divulguer le token).
3. Récupérer et vérifier les paquets de retour arrière : NGINX `u10`, Node.js
   `22.23.4`, Cloudflared `2026.11.0`.
4. Vérifier la disponibilité des rollback (via snapshot Debian / NodeSource /
   GitHub) et leurs critères d'authenticité/intégrité.
5. Réaliser la fenêtre de maintenance, les tests avant/après conformément au plan.

---

## Fiche du document

- **Chemin absolu du document** : `/home/khaled/BI3LYX-WEBSITE/PRE-MAINTENANCE-CHECK-2026-11-20.md`
- **Taille** : 9 299 octets
- **Date de modification** : 2026-11-20 13:41:32
- **SHA-256** : `d4d07502f8f73aaf171956ec5d47e71199c85a07aa6a529593410bfee268b038`

---

*Rapport de préparation — aucun système n'a été modifié, aucune commande exécutée,
aucune sauvegarde réelle créée, aucune intervention effectuée.*
