# BI3-QS v2 : sorties hybrides ECDSA + ML-DSA-44 (witness v2)

Statut : **activation mainnet au bloc 990** (BI3LYX Core 1.1.0). Non déployé sur testnet, testnet4 et signet ; toujours actif en regtest.
Ce document décrit exactement ce que la branche `bi3-qs/hybrid-v2` implémente.

## 1. Objectif

Il s'agit d'offrir aux détenteurs de BI3 un type d'adresse dont les fonds restent protégés si un ordinateur quantique casse secp256k1 (algorithme de Shor).

Contraintes respectées :
- **Les fonds existants ne sont pas concernés.** Aucune règle ne change pour les sorties P2PKH, P2WPKH, P2WSH ou P2TR. Rien n'est gelé ni invalidé.
- **Soft fork.** Avant l'activation, une sortie witness v2 est un « programme witness inconnu », comme aujourd'hui. Après l'activation, elle exige les règles ci-dessous. Un ancien nœud accepte donc toujours les blocs d'un nouveau nœud.
- **Opt-in.** Chaque utilisateur choisit le moment de sa migration en envoyant ses fonds vers une adresse BI3-QS.

## 2. Pourquoi une signature hybride

La dépense exige **deux** signatures valides sur le même message :

| Menace | ECDSA seul | ML-DSA seul | **Hybride** |
|---|---|---|---|
| Ordinateur quantique (Shor) | ❌ cassé | ✅ | ✅ |
| Faille classique future de ML-DSA (algorithme récent, 2024) | ✅ | ❌ | ✅ |
| Bug dans l'implémentation ML-DSA | ✅ | ❌ | ✅ |

L'attaquant doit casser **les deux** schémas. Le surcoût de la partie ECDSA est de 97 octets sur environ 3 800.

## 3. Format

### 3.1 Sortie (scriptPubKey)

```
OP_2 <program : 32 octets>
program = TaggedHash("BI3QS/Commit", ecdsa_pubkey || mldsa_pubkey)
```

- `TaggedHash(tag, x) = SHA256(SHA256(tag) || SHA256(tag) || x)`, comme dans BIP340.
- `ecdsa_pubkey` : clé secp256k1 **compressée**, 33 octets.
- `mldsa_pubkey` : clé publique ML-DSA-44 (FIPS 204), 1 312 octets.
- Adresse : bech32m, version 2. Elle commence par `bi31z…` sur le mainnet et `bi3t1z…` en regtest.

Les clés publiques ne sont **jamais révélées avant la dépense**. Avant cela, seule leur empreinte SHA-256 est visible, et elle reste solide face à Grover avec environ 128 bits de sécurité.

### 3.2 Témoin de dépense (witness)

La pile contient exactement 4 éléments, dans cet ordre, avec ces tailles exactes :

| # | Contenu | Taille |
|---|---|---|
| 0 | signature ECDSA compacte `r‖s`, **low-S obligatoire**, sans octet de hashtype | 64 |
| 1 | signature ML-DSA-44 | 2 420 |
| 2 | clé publique ECDSA compressée | 33 |
| 3 | clé publique ML-DSA-44 | 1 312 |

Toute autre forme échoue avec `SCRIPT_ERR_BI3QS_WITNESS_SIZE`. Il n'y a pas d'annexe et pas de script.
Les encapsulations P2SH-v2 **ne reçoivent pas** la sémantique BI3-QS : elles restent des programmes inconnus et non standard.

### 3.3 Message signé

```
sighash = message de signature BIP341, chemin « key path » (ext_flag = 0), SIGHASH_DEFAULT, sans annexe
msg     = TaggedHash("BI3QS/Sighash", sighash)
```

Avec le sighash BIP341, la signature engage :
- **les montants et les scriptPubKey de toutes les entrées**, ce qui protège contre l'attaque sur les frais visant les portefeuilles matériels ;
- toutes les sorties, nVersion, nLockTime, les nSequence et l'index de l'entrée, ce qui empêche de rejouer une signature d'une entrée sur une autre.

Le tag `BI3QS/Sighash` garantit que ce message ne peut jamais être confondu avec un message Taproot ou Schnorr.
Seul `SIGHASH_DEFAULT` (équivalent à ALL) est autorisé dans cette version.

### 3.4 Vérification

Les vérifications se font dans cet ordre :
1. les tailles ;
2. l'engagement : `TaggedHash("BI3QS/Commit", pile[2] || pile[3]) == program`, sinon `WITNESS_PROGRAM_MISMATCH` ;
3. ECDSA : la clé doit être valide et compressée, et la signature compacte low-S doit vérifier `msg`, sinon `SCRIPT_ERR_BI3QS_ECDSA_SIG` ;
4. ML-DSA-44 : FIPS 204 `ML-DSA.Verify(pk, msg, sig, ctx = "BI3LYX-QS-v2")`, en mode pur et non pré-haché, sinon `SCRIPT_ERR_BI3QS_MLDSA_SIG`.

## 4. Activation

- Activation à **hauteur fixe** (déploiement « buried » `bi3qs`, `Consensus::Params::BI3QSHeight`) ; flag de script `SCRIPT_VERIFY_BI3QS`, posé pour tout bloc de hauteur ≥ `BI3QSHeight`.
- **Mainnet : bloc 990**, non modifiable par option. Choisi le 17/12/2026 à la hauteur 978, après vérification qu'aucune sortie witness v2 ou supérieure n'existait dans la chaîne : appliquer les règles à partir de 990 ne peut donc invalider aucun bloc passé, même si des nœuds sont mis à jour après ce bloc. Tant que tous les nœuds ne sont pas à jour, **n'utilisez pas d'adresse BI3-QS**.
- Testnet, testnet4, signet : non déployé (`BI3QSHeight = INT_MAX`).
- Regtest : actif dès la genèse ; `-testactivationheight=bi3qs@N` pour le décaler.
- **Garde-fou de politique.** Tant que le déploiement n'est pas actif, le mempool refuse avec `bi3qs-not-active` toute transaction qui crée une sortie witness v2 ou en dépense une, même avec `-acceptnonstdtxn`. Une sortie v2 créée avant l'activation serait en effet dépensable par n'importe qui.
- Les RPC `bi3qs_*` refusent aussi de fonctionner tant que le déploiement n'est pas actif, et le wallet refuse d'envoyer vers une adresse BI3-QS avant la hauteur d'activation (au lieu de créer une transaction qui ne pourrait jamais être confirmée).

## 5. Coût

| | P2WPKH | BI3-QS |
|---|---|---|
| Données witness par entrée | ~108 o | 3 838 o |
| Taille virtuelle, transaction 1 entrée / 1 sortie | ~110 vB | **~1 055 vB** |

La remise segwit (÷4) absorbe l'essentiel de la taille. Une entrée BI3-QS pèse environ 4 000 unités de poids : un bloc de 4 000 000 WU en contient donc au plus environ 1 000.

Mesures (médiane de 3 000 exécutions, 1 thread, VPS 8 vCPU AMD EPYC, Debian 13, GCC `-O2`) : vérification ML-DSA-44 175–193 µs, vérification ECDSA 54–58 µs, soit 230–250 µs par entrée. Un bloc rempli d'entrées BI3-QS se vérifie donc en environ 0,25 s sur un seul cœur ; le nœud répartit en plus les vérifications de scripts sur plusieurs threads. Aucun compteur de sigops supplémentaire n'est introduit. Le programme de mesure est dans `contrib/bi3qs-bench/` pour reproduire ces chiffres.

## 6. Dérivation des clés (RPC expérimentales)

Une graine maîtresse `S` de 32 octets suffit à tout reconstruire :

```
ecdsa_secret = TaggedHash("BI3QS/ECDSA-key", S)     (clé secp256k1)
mldsa_seed   = TaggedHash("BI3QS/MLDSA-seed", S)    (ML-DSA.KeyGen_internal, FIPS 204)
```

Dans le wallet du nœud, `S` est la clé privée BIP32 de l'index courant du descripteur `bi3qs()` (section 6 bis).
Les signatures ML-DSA sont produites en mode « hedged » : l'aléa vient de `GetStrongRandBytes`, ce qui renforce la protection contre les attaques par canaux auxiliaires.

RPC :
- `bi3qs_keygen [seed]` renvoie la graine (**secrète**), l'adresse, le scriptPubKey et les deux clés publiques ;
- `bi3qs_signrawtransaction hex [seeds] [prevtxs]` signe les entrées BI3-QS. Les autres entrées se signent avec les commandes habituelles, dans n'importe quel ordre.

## 6 bis. Wallet du nœud (BI3LYX Core / Qt)

- Descripteur `bi3qs(KEY)` : une sortie BI3-QS dont le secret `S` est la clé privée de `KEY`. Généré par le wallet sur le chemin `m/24377'/coin'/compte'/{0,1}/*` (24377 = « BI3QS » sur un clavier téléphonique ; coin = 20261109 sur mainnet, 1 sur les réseaux de test), à partir de la **graine HD existante** du wallet : la sauvegarde actuelle permet donc aussi de retrouver les adresses BI3-QS.
- Les clés publiques BI3-QS ne se déduisent pas d'une xpub : il faut la clé privée une fois par adresse. Le wallet les calcule en remplissant le keypool (wallet déverrouillé) et les garde dans le cache du descripteur (enregistrement `walletdescriptorbi3qscache`). Un wallet chiffré et verrouillé distribue les adresses déjà préparées ; `keypoolrefill` (déverrouillé) en prépare d'autres.
- Activation dans un wallet : `createwalletdescriptor bi3qs` (ou, dans l'interface Qt, « Recevoir » → type « Post-quantique (BI3-QS) », qui le propose au premier usage). Jamais automatique.
- Ensuite : `getnewaddress "" bi3qs`, et les commandes habituelles (`sendtoaddress`, `send`, PSBT, Qt) signent les entrées BI3-QS. La monnaie rendue est BI3-QS si un destinataire est BI3-QS ou si une entrée choisie à la main est BI3-QS (sauf `change_type`/`-changetype` explicite). Pour que toute monnaie rendue soit BI3-QS : `-changetype=bi3qs`.
- **Limite connue (1.1.0 à 1.3.2) :** le secret `S` est une clé **privée** enfant BIP32 non durcie du compte. La xpub du compte ne contient que des clés publiques : seule, elle ne permet pas de dépenser aujourd'hui. Mais c'est une clé sur courbe elliptique : un futur attaquant quantique qui l'obtiendrait (export watch-only partagé, `listdescriptors`, fichier `wallet.dat` volé, où elle reste lisible même si le wallet est chiffré) pourrait retrouver toutes les clés BI3-QS du wallet. Les données publiées sur la chaîne ne suffisent pas et les règles de consensus ne sont pas en cause. Une prochaine version du wallet dérivera `S` par hachage d'un secret sans clé publique elliptique. D'ici là : ne partagez jamais la xpub ni un export watch-only d'un wallet qui détient des BI3-QS, et gardez les sauvegardes hors ligne.
- **Compatibilité descendante :** une fois `bi3qs()` ajouté, un wallet ne peut plus être ouvert par une version antérieure à 1.1.0. Sauvegardez le wallet **avant** et **après** l'activation.
- Test : `test/functional/wallet_bi3qs.py` (réception, dépense, monnaie rendue, frais, redémarrage, chiffrement, restauration, refus avant activation).

## 7. Implémentation

- `src/crypto/mldsa44/` contient ML-DSA-44 « clean » de PQClean (CC0, commit `0586a824`) avec des modifications minimales :
  - génération de clé depuis une graine explicite ;
  - aléa de signature fourni par l'appelant ;
  - suppression de `randombytes()` et des fonctions inutilisées ;
  - préfixe `BI3QS_` sur les symboles Keccak.
- Validation : 300 cas différentiels contre **OpenSSL 3.5** (clés et signatures déterministes identiques octet par octet, vérifications croisées, cas négatifs), ainsi que des vecteurs de référence dans `src/test/bi3qs_tests.cpp`.
- Consensus : `src/script/interpreter.cpp` (`VerifyWitnessProgram` et `CheckBI3QSSignature`) et `src/script/bi3qs.{h,cpp}`.
- Tests : `src/test/bi3qs_tests.cpp` (unitaires), `test/functional/feature_bi3qs.py` (consensus, bout en bout) et `test/functional/wallet_bi3qs.py` (wallet).

## 8. Reste à faire

1. Revue de code indépendante et audit cryptographique. Des revues assistées par IA ont été faites en décembre 2026 ; elles ont trouvé la limite de dérivation décrite en section 6 bis (correction prévue dans une prochaine version du wallet) et aucun problème critique de consensus.
2. Fuzzing des nouveaux chemins (`script_flags`, cible dédiée à `VerifyWitnessProgram`).
3. Wallets légers (web, Android, desktop Electron) : non pris en charge pour l'instant ; seul le wallet du nœud (Core/Qt) gère BI3-QS.
4. Mise à jour coordonnée de tous les nœuds mainnet avant la première utilisation.
5. Communication aux détenteurs. Dès aujourd'hui, et sans attendre BI3-QS, **ne pas réutiliser d'adresse** : environ 26 % des BI3 se trouvent sur des adresses dont la clé publique est déjà exposée.
