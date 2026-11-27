import type { DocumentationPage } from "@/lib/content";
import { tx } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/routing";

export const DOC_PAGES: DocumentationPage[] = [
  {
    slug: "presentation-bi3lyx",
    title: "Présentation de BI3LYX",
    shortTitle: "Présentation",
    description:
      "Comprendre le périmètre du projet BI3LYX, le rôle de la monnaie BI3 et les principes de publication du site officiel.",
    category: "Découvrir",
    order: 1,
    updated: "2026-11-23",
    lead: "BI3LYX regroupe la monnaie BI3, la blockchain du même nom et le portefeuille officiel. Cette documentation distingue clairement ce qui est publié de ce qui reste en préparation.",
    sections: [
      {
        id: "perimetre",
        title: "Le projet en un coup d'œil",
        blocks: [
          {
            type: "paragraph",
            text: "BI3 est la monnaie native de l'écosystème BI3LYX. La blockchain BI3LYX est le réseau destiné à enregistrer et à transmettre cette monnaie. Le wallet BI3LYX est l'application prévue pour conserver les clés localement et signer les transactions.",
          },
          {
            type: "paragraph",
            text: "Ce site est la vitrine officielle du projet. Il présente l'écosystème, publie les annonces validées et centralise la documentation. Il ne participe pas au consensus et ne détient aucune clé privée.",
          },
          {
            type: "definitions",
            items: [
              {
                term: "BI3",
                description:
                  "La monnaie native de l'écosystème BI3LYX. Son symbole public est BI3.",
              },
              {
                term: "Blockchain BI3LYX",
                description:
                  "BI3LYX Mainnet uses proof of work. The current Core source defines SHA-256d block hashes and ASERT difficulty adjustment; the parameters below are read from that source.",
              },
              {
                term: "Wallet BI3LYX",
                description:
                  "Le paquet Core Qt précédemment publié ne propose pas de récupération BIP39 en 24 mots; le code du wallet léger reste expérimental et ne doit pas recevoir ni conserver de fonds Mainnet.",
              },
              {
                term: "Explorateur",
                description:
                  "The public read-only Mainnet explorer reports live height, block hashes, difficulty, peer count, coinbase totals, and recent transactions. Address history and balances are unavailable.",
              },
            ],
          },
        ],
      },
      {
        id: "publication",
        title: "Ce que publie ce site",
        blocks: [
          {
            type: "list",
            items: [
              "Une présentation générale de BI3, de la blockchain, du wallet et du réseau.",
              "Une documentation structurée, mise à jour au fur et à mesure des validations.",
              "Les annonces officielles du projet.",
              "Les téléchargements uniquement lorsque les binaires, empreintes et signatures sont validés.",
              "L'état public de l'écosystème, sans statistiques inventées.",
            ],
          },
          {
            type: "callout",
            tone: "info",
            title: "Site indépendant de la blockchain",
            text: "Le site reste consultable même lorsque les nœuds BI3LYX sont indisponibles. L'explorateur lit Core via un relais serveur en lecture seule, sans dépendance au consensus.",
          },
        ],
      },
      {
        id: "en-preparation",
        title: "Fonctionnalités et limites",
        blocks: [
          {
            type: "callout",
            tone: "pending",
            title: "État actuel",
            text: "Les éléments ci-dessous ne sont pas publiés ou disponibles actuellement. Leur disponibilité future n'est pas promise.",
          },
          {
            type: "list",
            items: [
              "No stable release is claimed.",
              "Address history and balances are not available: this node has no address index.",
              "A complete P2P wire specification, a public SDK, and a public protocol-governance or upgrade process are not currently published on this website.",
              "No production-validated recommendation for minimum peer count or hardware requirements is published.",
            ],
          },
        ],
      },
      {
        id: "transparence",
        title: "Engagements de transparence",
        blocks: [
          {
            type: "list",
            items: [
              "Distinguer visuellement les informations publiées des informations en préparation.",
              "Ne jamais afficher de statistiques, de soldes ou de blocs simulés comme s'ils étaient réels.",
              "Indiquer clairement quand une interface est prête mais qu'aucune API n'est connectée.",
              "Publier les procédures de vérification avant tout téléchargement.",
              "Corriger publiquement toute information erronée.",
            ],
          },
          {
            type: "callout",
            tone: "warning",
            title: "Vigilance",
            text: "BI3LYX ne demandera jamais votre phrase de récupération. Les canaux officiels seront annoncés uniquement sur ce site. Traitez avec prudence tout lien, message ou binaire provenant d'une autre source.",
          },
        ],
      },
      {
        id: "canaux",
        title: "Canaux officiels",
        blocks: [
          {
            type: "paragraph",
            text: "Les canaux de communication validés seront publiés sur cette page et dans la section Actualités. En l'absence d'annonce officielle, un canal ne peut pas être considéré comme authentique.",
          },
          {
            type: "link-list",
            items: [
              {
                label: "Consulter les annonces officielles",
                href: "/actualites",
                description: "Les publications validées du projet.",
              },
              {
                label: "Vérifier l'état des services",
                href: "/telechargements",
                description: "Disponibilité des binaires et statut de validation.",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: "installation-noeud",
    title: "Installer et exploiter un nœud",
    shortTitle: "Nœud",
    description:
      "État des paquets BI3LYX publiés et bonnes pratiques pour un nœud local synchronisé.",
    category: "Exploiter",
    order: 2,
    updated: "2026-11-23",
    lead: "Le wallet release 1.0.0 et le mineur Debian sont publiés. Le mineur nécessite un nœud Core déjà installé localement et synchronisé.",
    sections: [
      {
        id: "statut",
        title: "Statut de la procédure",
        blocks: [
          {
            type: "callout",
            tone: "info",
            title: "Version release disponible",
            text: "Le wallet release 1.0.0 et le mineur Debian sont publiés. Le mineur nécessite un nœud Core déjà installé localement et synchronisé.",
          },
          {
            type: "paragraph",
            text: "Le mineur Debian peut être téléchargé séparément, mais il ne contient pas Core et nécessite un nœud local déjà installé et synchronisé.",
          },
        ],
      },
      {
        id: "prerequis",
        title: "Prérequis généraux",
        blocks: [
          {
            type: "list",
            items: [
              "Un serveur ou ordinateur Linux 64 bits dédié, avec un accès administrateur maîtrisé.",
              "Une connexion Internet stable et un accès sortant autorisé vers le réseau pair-à-pair.",
              "Un compte système non privilégié dédié au nœud.",
              "Un espace de sauvegarde pour la configuration et les données sensibles.",
              "Des compétences de base en administration Linux, systemd et journaux système.",
            ],
          },
          {
            type: "callout",
            tone: "info",
            title: "Besoins matériels",
            text: "Les besoins exacts en processeur, mémoire, disque et bande passante seront publiés avec la version officielle. Aucune valeur provisoire n'est avancée sur ce site.",
          },
        ],
      },
      {
        id: "procedure",
        title: "Préparer le minage",
        blocks: [
          {
            type: "paragraph",
            text: "Le mineur ne doit être lancé qu'après la synchronisation complète d'un nœud Core local compatible. Il utilise le fichier .cookie généré automatiquement dans le même datadir; n'exposez jamais RPC et ne copiez pas le cookie.",
          },
          {
            type: "link-list",
            items: [
              {
                label: "Téléchargements",
                href: "/telechargements",
                description: "État des téléchargements et instructions de vérification du mineur.",
              },
            ],
          },
        ],
      },
      {
        id: "securite",
        title: "Sécurité d'exploitation",
        blocks: [
          {
            type: "list",
            items: [
              "Ne jamais exposer l'interface RPC du nœud directement sur Internet.",
              "Restreindre les accès au serveur par pare-feu et authentification par clé SSH.",
              "Appliquer les mises à jour de sécurité du système d'exploitation.",
              "Sauvegarder la configuration et les secrets éventuels de manière chiffrée et hors ligne.",
              "Surveiller les journaux et alerter en cas d'arrêt inattendu ou de saturation disque.",
              "Séparer un nœud d'un wallet : les clés privées ne doivent pas être stockées sur un serveur public.",
            ],
          },
          {
            type: "callout",
            tone: "warning",
            title: "Aucune donnée privée sur le site",
            text: "Le site officiel ne demande ni clé privée, ni phrase de récupération, ni identifiant RPC. Aucun formulaire de ce site ne collecte ces informations.",
          },
        ],
      },
      {
        id: "depannage",
        title: "Dépannage",
        blocks: [
          {
            type: "paragraph",
            text: "La section de dépannage sera complétée avec la version officielle : ports de connexion, journaux utiles, symptômes de désynchronisation, gestion de l'espace disque et procédure de mise à jour.",
          },
          {
            type: "link-list",
            items: [
              {
                label: "Fonctionnement du réseau",
                href: "/documentation/fonctionnement-reseau",
                description: "Les principes généraux du pair-à-pair.",
              },
              {
                label: "Téléchargements",
                href: "/telechargements",
                description: "État de publication des binaires.",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: "utilisation-wallet",
    title: "Utiliser le wallet BI3LYX",
    shortTitle: "Wallet",
    description:
      "Principes de sécurité du wallet BI3LYX, conservation locale des clés, phrase de récupération et bonnes pratiques.",
    category: "Exploiter",
    order: 3,
    updated: "2026-11-23",
    lead: "Version release 1.0.0 du wallet disponible pour Debian 13 amd64.",
    sections: [
      {
        id: "principes",
        title: "Principes de conception",
        blocks: [
          {
            type: "definitions",
            items: [
              {
                term: "Conservation locale",
                description:
                  "Les clés privées sont prévues pour rester sur l'appareil de l'utilisateur. Le site web n'héberge ni clé privée ni phrase de récupération.",
              },
              {
                term: "Phrase de récupération",
                description:
                  "Le paquet Core Qt précédemment publié ne propose pas de récupération BIP39 en 24 mots; le code du wallet léger reste expérimental et ne doit pas recevoir ni conserver de fonds Mainnet.",
              },
              {
                term: "Signature locale",
                description:
                  "Les transactions sont signées par le wallet sur l'appareil. Le site officiel n'a pas vocation à signer des transactions à distance.",
              },
              {
                term: "Vérification des binaires",
                description:
                  "Chaque version publiée devra être accompagnée d'une empreinte et d'une signature vérifiables.",
              },
            ],
          },
          {
            type: "callout",
            tone: "info",
            title: "Version release disponible",
            text: "Le téléchargement du wallet BI3LYX est disponible en version release pour Debian 13 amd64. Consultez la page Téléchargements pour la procédure de vérification et l'empreinte SHA-256.",
          },
        ],
      },
      {
        id: "recuperation",
        title: "Limites de récupération",
        blocks: [
          {
            type: "callout",
            tone: "warning",
            title: "La récupération BIP39 n'est pas disponible",
            text: "Le paquet Core Qt précédemment publié ne propose pas de récupération BIP39 en 24 mots; le code du wallet léger reste expérimental et ne doit pas recevoir ni conserver de fonds Mainnet.",
          },
          {
            type: "list",
            ordered: true,
            items: [
              "Use only backup and restore instructions verified for the exact wallet package and version.",
              "Do not enter a recovery phrase into this website or a third-party tool.",
              "Do not uninstall the wallet or replace its data before making and verifying a separate backup.",
            ],
          },
          {
            type: "callout",
            tone: "warning",
            title: "Aucune exception",
            text: "Le téléchargement du wallet release 1.0.0 est disponible pour Debian 13 amd64. Le personnel BI3LYX ne doit jamais demander de clés privées, de mots de passe wallet ou de phrases de récupération.",
          },
        ],
      },
      {
        id: "installation",
        title: "Installation et première utilisation",
        blocks: [
          {
            type: "paragraph",
            text: "Le téléchargement du wallet BI3LYX est disponible en version release pour Debian 13 amd64. Consultez la page Téléchargements pour la procédure de vérification et l'empreinte SHA-256.",
          },
          {
            type: "callout",
            tone: "info",
            title: "Téléchargements officiels uniquement",
            text: "Pour les plateformes sans paquet disponible sur la page Téléchargements, considérez toute application se présentant comme le wallet BI3LYX comme non officielle. Vérifiez toujours cette page avant toute installation.",
          },
        ],
      },
      {
        id: "plateformes",
        title: "Plateformes prévues",
        blocks: [
          {
            type: "definitions",
            items: [
              {
                term: "Linux",
                description:
                  "A signed Debian 13 amd64 release of the BI3LYX wallet is published. Follow the signed-package verification steps on the Downloads page; Windows and Android remain under validation.",
              },
              {
                term: "Windows",
                description:
                  "Version en validation. L'installateur et les procédures de vérification seront publiés après validation.",
              },
              {
                term: "Android",
                description:
                  "Version en validation. La distribution officielle et les règles de sécurité mobile seront précisées avant publication.",
              },
            ],
          },
          {
            type: "link-list",
            items: [
              {
                label: "État des téléchargements",
                href: "/telechargements",
                description: "Version release 1.0.0 du wallet publiée pour Debian 13 amd64; Windows et Android restent en validation.",
              },
            ],
          },
        ],
      },
      {
        id: "compromission",
        title: "En cas de compromission suspectée",
        blocks: [
          {
            type: "list",
            ordered: true,
            items: [
              "Déconnectez l'appareil du réseau si vous suspectez un logiciel malveillant.",
              "N'utilisez plus le portefeuille concerné pour de nouvelles opérations.",
              "Créez un nouveau portefeuille sur un appareil sain, avec une nouvelle phrase de récupération.",
              "Transférez les fonds vers la nouvelle adresse dès que possible, si la situation le permet.",
              "Ne partagez jamais la phrase compromise avec un tiers prétendant pouvoir « récupérer » les fonds.",
            ],
          },
          {
            type: "paragraph",
            text: "Aucun service de récupération de phrase de récupération n'est proposé ou cautionné par BI3LYX. La sécurité du portefeuille dépend avant tout de la confidentialité de cette phrase.",
          },
        ],
      },
    ],
  },
  {
    slug: "fonctionnement-reseau",
    title: "Fonctionnement du réseau",
    shortTitle: "Réseau",
    description:
      "Principes généraux d'un réseau blockchain pair-à-pair, rôle des nœuds et état de publication des informations BI3LYX.",
    category: "Découvrir",
    order: 4,
    updated: "2026-11-23",
    lead: "The Core source defines the Mainnet and Testnet network identifiers and default ports below; recommended peer counts and hardware requirements remain unvalidated.",
    sections: [
      {
        id: "p2p",
        title: "Un réseau pair-à-pair",
        blocks: [
          {
            type: "paragraph",
            text: "Dans un réseau pair-à-pair, chaque participant peut se connecter à plusieurs autres participants sans serveur central obligatoire. Les nœuds échangent des messages, relaient les transactions et propagent les blocs qu'ils considèrent valides.",
          },
          {
            type: "list",
            items: [
              "Les pairs se découvrent et maintiennent des connexions.",
              "Les transactions sont diffusées aux nœuds connectés.",
              "Les blocs sont propagés après validation selon les règles du réseau.",
              "Chaque nœud applique localement les règles qu'il connaît.",
            ],
          },
          {
            type: "callout",
            tone: "info",
            title: "Verified network parameters",
            text: "Mainnet P2P uses port 19333 and the seed seed.bi3lyx.com; Testnet P2P uses port 29333 and has no default DNS seeds. RPC defaults are loopback-only; a recommended peer count has not been validated.",
          },
        ],
      },
      {
        id: "noeuds",
        title: "Le rôle des nœuds",
        blocks: [
          {
            type: "definitions",
            items: [
              {
                term: "Nœud complet",
                description:
                  "A full node stores network data and validates applicable rules. Mainnet and Testnet default P2P ports are documented; minimum hardware requirements remain unvalidated.",
              },
              {
                term: "Nœud de consultation",
                description:
                  "Fournit un accès en lecture à des données publiques. Il ne doit jamais exposer une interface d'administration ou un RPC sensible sur Internet.",
              },
              {
                term: "Pair",
                description:
                  "Un autre participant du réseau avec lequel un nœud échange des messages.",
              },
            ],
          },
          {
            type: "paragraph",
            text: "Exploiter un nœud n'est pas nécessaire pour consulter ce site. Le site officiel est indépendant du réseau et reste disponible même si aucun nœud n'est joignable.",
          },
        ],
      },
      {
        id: "bi3lyx",
        title: "Spécificités BI3LYX",
        blocks: [
          {
            type: "callout",
            tone: "pending",
            title: "P2P wire specification remains incomplete",
            text: "The inspected Core source establishes the network magic, ports, consensus and validation rules. A standalone public wire-protocol specification and a validated recommended peer count are not available.",
          },
          {
            type: "list",
            items: [
              "The displayed peer count is this Core node's live connection count, not an independently measured total of all network nodes.",
              "Aucune statistique de hauteur de chaîne n'est simulée.",
              "The public API may be temporarily unavailable; the live status page reports errors instead of fabricating data.",
            ],
          },
        ],
      },
      {
        id: "exploitation",
        title: "Exploiter un nœud",
        blocks: [
          {
            type: "paragraph",
            text: "Un nœud destiné à rester connecté doit être hébergé sur une machine dédiée, mise à jour et supervisée. Les secrets du wallet ne doivent jamais être stockés sur ce type de serveur.",
          },
          {
            type: "link-list",
            items: [
              {
                label: "Cadre d'installation d'un nœud",
                href: "/documentation/installation-noeud",
                description: "Prérequis, vérification et bonnes pratiques.",
              },
              {
                label: "Consulter l'état du réseau",
                href: "/reseau",
                description: "Statuts publics et limites actuelles.",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: "api-developpeur",
    title: "API développeur",
    shortTitle: "API",
    description:
      "API en lecture seule de l'explorateur BI3LYX Mainnet : ressources actuelles, sécurité et limites honnêtes.",
    category: "Développer",
    order: 5,
    updated: "2026-11-23",
    lead: "L'explorateur utilise un relais serveur strictement en lecture seule vers Core local. Seules les données des blocs et transactions sont accessibles ; aucun RPC du nœud n'est exposé.",
    sections: [
      {
        id: "statut",
        title: "Disponibilité",
        blocks: [
          {
            type: "callout",
            tone: "info",
            title: "Read-only endpoint",
            text: "The explorer reads Mainnet height, best block, difficulty, peer count, recent blocks, transactions and coinbase output totals through a fixed allowlist of Core RPC methods. Address history and balances are unavailable because no address index is configured.",
          },
        ],
      },
      {
        id: "principes",
        title: "Principes de conception",
        blocks: [
          {
            type: "list",
            items: [
              "Accès public en lecture seule aux données publiques de la blockchain.",
              "Aucune opération d'écriture, de signature ou de gestion de wallet.",
              "Aucune exposition directe du RPC du nœud.",
              "Réponses mises en cache et limitation de débit pour protéger l'infrastructure.",
              "Indisponibilité de l'API sans impact sur la consultation du site.",
              "The current routes, fields, lookup bounds, and error behavior are documented below; numeric rate-limit quotas and an availability SLA are not published.",
            ],
          },
          {
            type: "callout",
            tone: "warning",
            title: "Aucun secret côté client",
            text: "L'API publique ne doit jamais nécessiter de clé privée. Aucun identifiant RPC, mot de passe de nœud ou secret d'infrastructure ne sera publié dans le code du site.",
          },
        ],
      },
      {
        id: "ressources",
        title: "Ressources disponibles",
        blocks: [
          {
            type: "definitions",
            items: [
              {
                term: "État du service",
                description:
                  "État de connexion RPC, hauteur Mainnet, hash du meilleur bloc et nombre de pairs, sans donnée d'authentification.",
              },
              {
                term: "Blocs",
                description:
                  "The overview returns the five most recent Mainnet blocks; individual block lookups accept a height or hash. Each block includes height, hash, time, size, difficulty, transaction count, and coinbase output total.",
              },
              {
                term: "Transactions",
                description:
                  "Transaction-ID lookup searches only the five most recent blocks. The explorer lists up to 50 transaction IDs per block.",
              },
              {
                term: "Adresses",
                description:
                  "L'historique et les soldes par adresse ne sont pas disponibles sans index d'adresses.",
              },
              {
                term: "Réseau",
                description:
                  "Informations publiques sur les pairs et l'état de synchronisation, agrégées et non sensibles.",
              },
            ],
          },
          {
            type: "paragraph",
            text: "GET /api/explorer?type=overview returns height, bestBlockHash, difficulty, peerCount and recent blocks. Use type=block with exactly one height or 64-character hash, or type=transaction with a 64-character txid. Coinbase totals include subsidy plus fees. GET /api/status reports explorer connectivity and published packages. Requests are cached and bounded; address history and balances are not available.",
          },
        ],
      },
      {
        id: "integration",
        title: "Intégration côté site",
        blocks: [
          {
            type: "paragraph",
            text: "Le navigateur appelle uniquement les routes GET du site. Le serveur lit le cookie RPC local sans jamais l'inclure dans les réponses et ne permet aucune méthode RPC fournie par le client.",
          },
          {
            type: "list",
            items: [
              "Aucune donnée de démonstration ne doit être affichée en production.",
              "Une réponse indisponible doit produire un état vide clairement identifié.",
              "Les erreurs de l'API ne doivent pas révéler d'information d'infrastructure.",
              "Le site ne doit jamais dépendre de l'API pour afficher ses pages statiques.",
            ],
          },
          {
            type: "link-list",
            items: [
              {
                label: "Guides de développement",
                href: "/documentation/guides-developpement",
                description: "Structure du site et règles de contribution.",
              },
              {
                label: "Voir l'explorateur",
                href: "/explorer",
                description: "État Core en direct, blocs et transactions récents.",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: "guides-developpement",
    title: "Guides de développement",
    shortTitle: "Développement",
    description:
      "Organisation du site BI3LYX, commandes de développement, standards de qualité et règles d'intégration.",
    category: "Développer",
    order: 6,
    updated: "2026-11-23",
    lead: "Le site officiel est une application Next.js séparée de l'infrastructure blockchain. Ce guide décrit son organisation et les règles à respecter pour toute évolution.",
    sections: [
      {
        id: "stack",
        title: "Stack et organisation",
        blocks: [
          {
            type: "paragraph",
            text: "Le site utilise Next.js avec l'App Router, React, TypeScript et Bootstrap 5 complété par une feuille de styles propre à BI3LYX. Les pages éditoriales sont générées à partir de données typées dans le dépôt.",
          },
          {
            type: "definitions",
            items: [
              {
                term: "app/",
                description:
                  "Routes, mises en page, métadonnées, sitemap, flux RSS et route de statut.",
              },
              {
                term: "components/",
                description:
                  "Composants d'interface réutilisables, dont la navigation, les cartes et l'explorateur.",
              },
              {
                term: "lib/",
                description:
                  "Routes, UI components, typed content, the current read-only explorer API, and related tests.",
              },
              {
                term: "tests/",
                description:
                  "Tests de contenu, de navigation, de composants et de rendu des pages.",
              },
            ],
          },
        ],
      },
      {
        id: "commandes",
        title: "Commandes locales",
        blocks: [
          {
            type: "list",
            items: [
              "npm install — installer les dépendances.",
              "npm run dev — lancer le serveur de développement.",
              "npm run typecheck — vérifier TypeScript sans émettre de fichiers.",
              "npm run lint — analyser le code avec ESLint.",
              "npm test — exécuter la suite de tests.",
              "npm run build — produire le build de production.",
              "npm start — démarrer le build Next.js.",
            ],
          },
          {
            type: "callout",
            tone: "info",
            title: "Environnement",
            text: "Node.js 22 ou supérieur est requis. Copiez .env.example vers .env.local pour configurer l'URL publique. Aucun secret blockchain ne doit être stocké dans le dépôt.",
          },
          {
            type: "callout",
            tone: "warning",
            title: "Website build, not Core build",
            text: "These commands build the website only. The website does not currently publish a Core source archive or a Core build guide; no SDK is available.",
          },
        ],
      },
      {
        id: "contenu",
        title: "Publier du contenu",
        blocks: [
          {
            type: "paragraph",
            text: "Les pages de documentation et les actualités sont décrites par des blocs typés. Chaque nouvelle publication doit fournir un slug unique, un titre, une description, une date et un corps rédigé sans donnée non confirmée.",
          },
          {
            type: "list",
            items: [
              "Vérifier les liens internes et les métadonnées.",
              "Indiquer clairement les informations en préparation.",
              "Ne jamais publier de statistiques inventées ou de captures simulées.",
              "Faire relire les affirmations techniques avant publication.",
            ],
          },
        ],
      },
      {
        id: "integration-api",
        title: "Règles d'intégration de l'API",
        blocks: [
          {
            type: "callout",
            tone: "warning",
            title: "Read-only endpoint",
            text: "The public explorer is backed by a strictly read-only endpoint. It must remain explicit about unavailable data and must never invent chain records or balances.",
          },
          {
            type: "list",
            items: [
              "Conserver une couche d'accès serveur distincte des composants d'affichage.",
              "Configurer l'URL de l'API uniquement par variable d'environnement.",
              "Prévoir un délai d'attente et un état d'erreur explicite.",
              "Valider les schémas de réponse avant affichage.",
              "Ne jamais exposer une URL RPC, un secret ou une donnée de wallet.",
            ],
          },
          {
            type: "link-list",
            items: [
              {
                label: "Cadre de l'API publique",
                href: "/documentation/api-developpeur",
                description: "Principes et ressources envisagées.",
              },
            ],
          },
        ],
      },
      {
        id: "contribution",
        title: "Contribution et validation",
        blocks: [
          {
            type: "list",
            items: [
              "Aucune modification directe de l'infrastructure de production depuis le dépôt du site.",
              "Toute évolution doit passer le typage, le lint, les tests et le build.",
              "Les commits et déploiements requièrent l'autorisation du responsable du projet.",
              "Les binaires ne sont jamais publiés depuis le site sans vérification et signature.",
            ],
          },
        ],
      },
    ],
  },
];

export function getDocBySlug(slug: string): DocumentationPage | undefined {
  return DOC_PAGES.find((page) => page.slug === slug);
}

export function getLocalizedDoc(
  slug: string,
  locale: Locale,
): DocumentationPage | undefined {
  const page = getDocBySlug(slug);
  if (!page) return undefined;

  return {
    ...page,
    title: tx(locale, page.title),
    shortTitle: tx(locale, page.shortTitle),
    description: tx(locale, page.description),
    lead: tx(locale, page.lead),
    sections: page.sections.map((section) => ({
      ...section,
      title: tx(locale, section.title),
      blocks: section.blocks,
    })),
  };
}

export function getAdjacentDocs(slug: string) {
  const ordered = [...DOC_PAGES].sort((a, b) => a.order - b.order);
  const index = ordered.findIndex((page) => page.slug === slug);
  return {
    previous: index > 0 ? ordered[index - 1] : undefined,
    next: index >= 0 && index < ordered.length - 1 ? ordered[index + 1] : undefined,
  };
}
