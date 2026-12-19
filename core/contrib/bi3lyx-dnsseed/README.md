# DNS Seed BI3LYX

Implémentation locale d'un crawler DNS Seed dérivée de `gombadi/dnsseeder`
(commit `8fb97af2eb27df35ef268155656c7db12721d9f9`, Apache-2.0), adaptée au
protocole BI3LYX. Les dépendances Go (btcd 0.24.2, miekg/dns 1.1.74) sont fixées par `go.mod` et vérifiées par `go.sum`.

## État et limites

- Magic P2P : octets `b3 13 59 a7` (`0xa75913b3` dans la configuration).
- Port P2P : `19333`.
- Service requis pour la publication DNS : `NODE_NETWORK | NODE_WITNESS` (`0x9`).
- Hash Genesis configuré : valeur déclarée par `src/kernel/chainparams.cpp`.
- Nom de découverte attendu par Bitcoin Core : `x9.seed.bi3lyx.com`.
- Aucune adresse de bootstrap ni DNS seed tiers n'est fournie dans l'exemple.
  En l'état, le crawler démarre sans pairs et ne publie aucune adresse utile.
- Les IP privées, réservées, de documentation, loopback et link-local sont
  refusées comme adresses bootstrap ou pairs annoncés.
- Le handshake P2P tolère les messages non essentiels avant `verack`, échoue
  explicitement sur les erreurs réseau et collecte chaque message `addr`
  complet.

Le code Core garde sa découverte désactivée (`vSeeds` et `vFixedSeeds` vides).
Cette livraison ne l'active pas et ne modifie aucun paramètre Core, Genesis,
consensus, wallet ou nœud. Un pair n'est publié qu'après connexion P2P,
validation des services et vérification de l'en-tête Genesis configuré.
Cette vérification ne constitue pas un mécanisme cryptographique de confiance
pour les réponses DNS ni une preuve de synchronisation complète.

## Compilation et tests locaux

Depuis ce répertoire, avec une version Go compatible avec le module. La
validation locale a été réalisée avec Go 1.27.5; les autres versions n'ont pas
été testées :

```sh
go test ./...
go build -o bi3lyx-dnsseed .
```

Le binaire écoute par défaut sur `8053` en UDP et TCP. Les deux sockets sont
ouverts avant le démarrage du crawl; une erreur d'écoute est fatale et le
processus s'arrête proprement sur `SIGINT`/`SIGTERM`. L'interface Web
facultative (`-w`) doit rester désactivée; aucun RPC n'est utilisé ou exposé.

Les tests comprennent le protocole P2P avec un pair simulé sur loopback et des
requêtes DNS UDP/TCP sur loopback. Ils ne contactent aucun nœud Mainnet et ne
valident pas le Genesis BI3LYX réel.

## Exemple de configuration

`configs/bi3lyx-mainnet.json` est l'exemple sans secret. Ne pas le mettre en
production avant d'avoir obtenu et validé par une décision humaine des pairs
bootstrap BI3LYX Mainnet autorisés. Ne pas y copier des adresses Regtest, des
adresses historiques non vérifiées ou des pairs choisis uniquement parce
qu'ils apparaissent dans le DNS.

## Architecture envisagée (non déployée)

```text
Nœud BI3LYX Contabo ─┐
                     ├── P2P BI3LYX :19333 ── DNS Seed (Webdock)
Nœud BI3LYX Webdock ─┘                         │
                                              ├── DNS Seed UDP/TCP :53
Wallet/Core ── DNS x9.seed.bi3lyx.com ────────┘
```

Le service seed utilise uniquement le protocole P2P des pairs configurés; il
n'utilise pas le RPC. Une future mise en service nécessitera notamment :

1. Une décision humaine documentée sur les IP publiques et ports P2P réellement
   approuvés des nœuds bootstrap, puis un test de joignabilité sans exposer de
   RPC.
2. Une adresse publique stable pour le serveur DNS et une décision sur sa
   délégation autoritative. Aucun nom de serveur NS, adresse IP, enregistrement
   Cloudflare ou changement DNS n'est inclus ici.
3. Une configuration autoritative pour `seed.bi3lyx.com`, avec la réponse
   service-bit `x9.seed.bi3lyx.com`; le sous-domaine doit répondre avec les
   noms de propriétaires DNS correspondant aux questions.
4. Les règles réseau minimales : entrée UDP et TCP 53 pour les requêtes DNS;
   sortie vers les pairs BI3LYX approuvés sur TCP 19333 et résolution DNS pour
   toute source de bootstrap configurée. L'entrée P2P concerne les nœuds
   annoncés, pas le RPC.
5. Une configuration de service non privilégié, des limites de ressources,
   une supervision et une procédure de retrait/rotation. Le binaire peut
   écouter sur 53 avec une capacité limitée (`CAP_NET_BIND_SERVICE`) plutôt
   qu'en tant que root. Ne pas activer `-w`.
6. Des essais de démarrage à froid, de perte de chaque bootstrap, de réponse
   DNS UDP/TCP et de retrait de pairs injoignables, avant toute délégation
   publique.

Exemple de commande de validation locale uniquement, sans connexion aux pairs :

```sh
./bi3lyx-dnsseed -netfile=./configs/bi3lyx-mainnet.json -p 8053
```

Ne pas exécuter cette commande avant d'avoir ajouté des pairs bootstrap
explicitement approuvés si l'objectif est d'observer un crawl fonctionnel.
L'installation, l'activation d'un service, les modifications de pare-feu et
toute configuration DNS/Cloudflare sont hors du périmètre de cette livraison.
Une unité systemd non activée et une procédure de déploiement reproductible,
incluant la procédure de démarrage à froid et de perte d'un bootstrap, sont
fournies dans [`deploy/`](deploy/README.md). Elles ne doivent être utilisées
qu'après résolution des blocages Mainnet documentés.

## Blocage actuel

Le diagnostic corrigé `RAPPORT-DIAGNOSTIC-GENESIS-BI3LYX.md` confirme que les
80 octets de l'archive et les paramètres actuels de `chainparams.cpp`
produisent le hash Genesis déclaré. La divergence antérieure provenait d'une
erreur de transcription manuelle (`8e` à la place de `e8`) dans la racine
Merkle reconstruite; le test Genesis ciblé a réussi avec 31 assertions sur 31.
Cette vérification statique ne remplace pas un test de handshake avec un nœud
Mainnet construit à partir d'une source de release authentifiée.

Les blocages opérationnels restent : aucune IP bootstrap approuvée,
`InitialIPs` et `Seeders` vides, aucune délégation DNS publique, et listes
`vSeeds`/`vFixedSeeds` Core toujours vides. Le seed ne doit pas être présenté
comme opérationnel.

Le serveur ne publie que les réponses dynamiques A/AAAA et ne fournit pas de
SOA/NS; la délégation directe du sous-domaine nécessite ces enregistrements et
les noms autoritatifs décidés par l'équipe DNS.
Voir `RAPPORT-FINAL-DNS-SEED-BI3LYX.md`.
