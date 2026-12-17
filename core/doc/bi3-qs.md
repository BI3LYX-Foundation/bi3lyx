# BI3-QS v2 : sorties hybrides ECDSA + ML-DSA-44 (witness v2)

Statut : **EXPÉRIMENTAL, regtest uniquement.** Le déploiement est `NEVER_ACTIVE` sur mainnet, testnet, testnet4 et signet.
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

- Le déploiement BIP9 s'appelle `bi3qs` (bit 3) et le flag de script `SCRIPT_VERIFY_BI3QS`.
- En regtest, il est `ALWAYS_ACTIVE`. On peut forcer l'inactivité avec `-vbparams=bi3qs:-2:0`.
- Sur les autres réseaux, il est `NEVER_ACTIVE`. **Les paramètres d'activation mainnet restent à décider** : signalisation par les mineurs ou hauteur fixe coordonnée.
- **Garde-fou de politique.** Tant que le déploiement n'est pas actif, le mempool refuse avec `bi3qs-not-active` toute transaction qui crée une sortie witness v2 ou en dépense une, même avec `-acceptnonstdtxn`. Une sortie v2 créée avant l'activation serait en effet dépensable par n'importe qui.
- Les RPC `bi3qs_*` refusent aussi de fonctionner tant que le déploiement n'est pas actif.

## 5. Coût

| | P2WPKH | BI3-QS |
|---|---|---|
| Données witness par entrée | ~108 o | 3 833 o |
| Taille virtuelle, transaction 1 entrée / 1 sortie | ~110 vB | **~1 070 vB** |

La remise segwit (÷4) absorbe l'essentiel de la taille. La vérification ML-DSA-44 prend environ 0,1 ms.
Le poids maximal d'un bloc limite à environ 3 500 le nombre d'entrées BI3-QS par bloc, soit moins de 0,5 s de vérification dans le pire cas. Aucun compteur de sigops supplémentaire n'est donc introduit.

## 6. Dérivation des clés (RPC expérimentales)

Une graine maîtresse `S` de 32 octets suffit à tout reconstruire :

```
ecdsa_secret = TaggedHash("BI3QS/ECDSA-key", S)     (clé secp256k1)
mldsa_seed   = TaggedHash("BI3QS/MLDSA-seed", S)    (ML-DSA.KeyGen_internal, FIPS 204)
```

Pour l'intégration aux wallets (phase 2), `S` sera dérivée de la seed BIP39 par un chemin BIP32 durci dédié. Ce chemin reste à normaliser : `m/2200'/20261109'/compte'/0/i` est une **proposition** non figée.
Les signatures ML-DSA sont produites en mode « hedged » : l'aléa vient de `GetStrongRandBytes`, ce qui renforce la protection contre les attaques par canaux auxiliaires.

RPC :
- `bi3qs_keygen [seed]` renvoie la graine (**secrète**), l'adresse, le scriptPubKey et les deux clés publiques ;
- `bi3qs_signrawtransaction hex [seeds] [prevtxs]` signe les entrées BI3-QS. Les autres entrées se signent avec les commandes habituelles, dans n'importe quel ordre.

## 7. Implémentation

- `src/crypto/mldsa44/` contient ML-DSA-44 « clean » de PQClean (CC0, commit `0586a824`) avec des modifications minimales :
  - génération de clé depuis une graine explicite ;
  - aléa de signature fourni par l'appelant ;
  - suppression de `randombytes()` et des fonctions inutilisées ;
  - préfixe `BI3QS_` sur les symboles Keccak.
- Validation : 300 cas différentiels contre **OpenSSL 3.5** (clés et signatures déterministes identiques octet par octet, vérifications croisées, cas négatifs), ainsi que des vecteurs de référence dans `src/test/bi3qs_tests.cpp`.
- Consensus : `src/script/interpreter.cpp` (`VerifyWitnessProgram` et `CheckBI3QSSignature`) et `src/script/bi3qs.{h,cpp}`.
- Tests : `src/test/bi3qs_tests.cpp` (unitaires) et `test/functional/feature_bi3qs.py` (bout en bout).

## 8. Hors périmètre de cette phase (à faire avant tout mainnet)

1. Revue de code indépendante et audit cryptographique.
2. Fuzzing des nouveaux chemins (`script_flags`, cible dédiée à `VerifyWitnessProgram`).
3. Intégration aux wallets : descripteurs, PSBT, wallets web, Android et desktop, dérivation BIP32 normalisée.
4. Décision et calendrier d'activation mainnet, puis mise à jour coordonnée de tous les nœuds.
5. Communication aux détenteurs. Dès aujourd'hui, et sans attendre BI3-QS, **ne pas réutiliser d'adresse** : environ 26 % des BI3 se trouvent sur des adresses dont la clé publique est déjà exposée.
