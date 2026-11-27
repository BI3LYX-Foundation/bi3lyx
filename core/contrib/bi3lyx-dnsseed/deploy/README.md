# Déploiement Linux du DNS Seed BI3LYX

Cette procédure est préparée mais n'a pas été exécutée. Elle ne contient ni
adresse de bootstrap, ni DNS NS, ni adresse publique inventée. Ne pas démarrer
le service avant la levée des blocages Mainnet listés à la fin.

## Pré-requis d'exploitation

- Une décision validée sur les IP publiques Mainnet d'au moins deux nœuds
  bootstrap indépendants, joignables en TCP `19333`.
- Le diagnostic documentaire du Genesis est réconcilié : l'en-tête source
  correspond au hash déclaré et le test ciblé a réussi (voir
  `RAPPORT-DIAGNOSTIC-GENESIS-BI3LYX.md`). Revalider ces contrôles sur chaque
  source de release et binaire destinés à la production. Le DNS Seed refuse
  volontairement les pairs si l'en-tête reçu ne correspond pas au hash
  configuré.
- Une adresse publique stable pour l'interface DNS du serveur, et une décision
  humaine sur la délégation autoritative de `seed.bi3lyx.com`.
- Une configuration réseau autorisant les requêtes entrantes UDP et TCP `53`,
  les connexions sortantes TCP `19333` vers les pairs, et les requêtes DNS
  nécessaires aux seeders configurés. Le service n'écoute pas sur le RPC.
- Une version Go 1.27.4 et la même architecture Linux cible pour une compilation
  reproductible. Les dépendances Go sont vendored.

Le nom utilisé par Core pour les services `0x9` est
`x9.seed.bi3lyx.com`. Le nom sans préfixe service peut aussi recevoir les
réponses d'adresse correspondantes. Le logiciel ne gère pas la délégation DNS
publique et ne configure pas Cloudflare.

## Préparer la configuration

Partir de `configs/bi3lyx-mainnet.json`. Ajouter dans `InitialIPs` uniquement
des IP littérales publiques et explicitement approuvées, sans port (le port
`19333` est configuré séparément). Ne pas y ajouter `localhost`, des adresses
privées, des IP Regtest, des noms non validés, ni l'adresse DNS Seed elle-même.
`Seeders` permet de consulter d'autres DNS seeds BI3LYX approuvés; ne pas
configurer de seed externe non approuvé. La configuration fournie reste vide
pour ces deux listes.

Le programme valide les IP bootstrap, les ports, les services annoncés par les
pairs, le magic réseau BI3LYX, puis l'en-tête Genesis. Seuls des pairs confirmés
sont publiés. Plusieurs réponses DNS ou pairs ne remplacent pas la validation
du Genesis.

## Compiler et vérifier

Depuis `contrib/bi3lyx-dnsseed/`, avec Go 1.27.4 installé sur une machine de
construction de confiance :

```sh
go version
go test -mod=vendor ./...
go test -race -mod=vendor ./...
GOOS=linux GOARCH="$(go env GOARCH)" CGO_ENABLED=0 \
  go build -mod=vendor -trimpath -o bi3lyx-dnsseed .
```

Le résultat dépend de `GOARCH`; vérifier qu'il correspond à la machine cible
avant de le copier. Conserver le binaire, le commit source, `go version`, la
configuration et les sorties des tests comme éléments de release. Cette
procédure n'est pas une attestation de fonctionnement Mainnet.

## Installer manuellement, après autorisation

Les commandes suivantes modifient le serveur et démarrent le service. Elles
sont documentées seulement pour une exécution ultérieure autorisée.

```sh
sudo useradd --system --no-create-home --shell /usr/sbin/nologin bi3lyx-dnsseed
sudo install -d -o root -g bi3lyx-dnsseed -m 0750 /etc/bi3lyx-dnsseed
sudo install -o root -g bi3lyx-dnsseed -m 0640 \
  configs/bi3lyx-mainnet.json /etc/bi3lyx-dnsseed/bi3lyx-mainnet.json
sudo install -o root -g root -m 0755 bi3lyx-dnsseed /usr/local/bin/bi3lyx-dnsseed
sudo install -o root -g root -m 0644 \
  deploy/systemd/bi3lyx-dnsseed.service \
  /etc/systemd/system/bi3lyx-dnsseed.service
sudo systemctl daemon-reload
sudo systemctl enable --now bi3lyx-dnsseed.service
```

Si l'utilisateur de service existe déjà, ne pas relancer `useradd`. Vérifier
les permissions et le contenu du fichier de configuration avant activation.
L'unité accorde uniquement `CAP_NET_BIND_SERVICE` pour écouter sur le port 53,
redémarre le processus en cas d'échec et envoie les journaux à journald. Elle
ne démarre pas l'interface Web (`-w`) et n'ouvre aucun RPC.

Contrôles après une activation autorisée :

```sh
sudo systemctl status bi3lyx-dnsseed.service
sudo journalctl -u bi3lyx-dnsseed.service --since today
sudo ss -lunpt
```

Valider séparément les réponses UDP et TCP pour `x9.seed.bi3lyx.com`, puis le
retrait d'un pair non joignable. L'adresse du service DNS doit être stable et
les enregistrements/délégations de la zone doivent être décidés et configurés
par l'équipe DNS. Ne pas activer un proxy HTTP Cloudflare pour ce service DNS.

## Démarrage à froid et perte d'un bootstrap

1. Sur une préproduction isolée, installer la configuration approuvée avec
   deux nœuds bootstrap indépendants; confirmer les connexions sortantes P2P
   vers chacun et vérifier les logs de validation Genesis.
2. Démarrer avec les deux nœuds accessibles. Confirmer que seuls les pairs au
   port `19333`, annonçant les services requis (`0x9`) et validant le Genesis
   configuré apparaissent dans les réponses DNS.
3. Rendre un bootstrap indisponible dans cet environnement de test, sans
   toucher aux nœuds de production. Vérifier la découverte via le bootstrap
   restant et le maintien des seules adresses récemment confirmées.
4. Répéter en inversant le bootstrap indisponible, puis tester le démarrage à
   froid avec chaque serveur individuellement.
5. Ne publier aucun résultat DNS avant la validation indépendante des deux
   bootstraps et la réussite des tests de démarrage à froid et de perte d'un
   bootstrap. La vérification documentaire du Genesis ne prouve pas le
   fonctionnement du service sur un binaire de release.

## Blocages avant production

- Le Genesis source et son hash déclaré sont cohérents selon le diagnostic et
  le test ciblé; aucun nœud Mainnet de release n'a été testé avec le seed.
- Les IP publiques des nœuds bootstrap ne sont pas fournies ni approuvées; les
  tableaux restent vides et aucun pair ne peut être découvert à froid.
- La délégation autoritative de `seed.bi3lyx.com`, l'adresse stable du service
  et les choix DNS associés ne sont pas définis.
- Le serveur répond aux enregistrements A/AAAA du seed mais ne publie pas les
  enregistrements de zone SOA/NS; une délégation directe nécessite de compléter
  ces réponses avec des noms officiels décidés par l'équipe DNS.
- Core conserve `vSeeds` et `vFixedSeeds` vides; cette livraison n'intègre pas
  le nouveau nom dans Core.

Le programme, le service systemd et les tests locaux ne constituent donc pas
une validation opérationnelle Mainnet.
