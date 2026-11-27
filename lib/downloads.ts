import type { NavIcon } from "@/lib/site";

export type DownloadStatus = "available" | "validation" | "suspended" | "planned";

export type DownloadItem = {
  id: string;
  name: string;
  format: string;
  icon: NavIcon;
  status: DownloadStatus;
  detail: string;
  version?: string;
  downloadUrl?: string;
  statusLabel?: string;
};

export type DownloadCategory = {
  id: string;
  title: string;
  description: string;
  icon: NavIcon;
  items: DownloadItem[];
};

export const DOWNLOAD_STATUS_LABEL: Record<DownloadStatus, string> = {
  available: "Préversion signée",
  validation: "En attente de validation",
  suspended: "Téléchargement suspendu",
  planned: "Publication prévue",
};

export const DOWNLOAD_CATEGORIES: DownloadCategory[] = [
  {
    id: "noeud",
    title: "Nœud BI3LYX",
    description:
      "Logiciel de nœud complet destiné à la validation et à la propagation des données publiques du réseau.",
    icon: "network",
    items: [
      {
        id: "node-linux",
        name: "Nœud BI3LYX — Linux 64 bits",
        format: "Archive binaire",
        icon: "linux",
        status: "validation",
        detail:
          "Version, empreinte SHA-256 et signature à publier après validation de la version officielle.",
      },
      {
        id: "node-source",
        name: "Nœud BI3LYX — sources",
        format: "Archive source",
        icon: "source",
        status: "planned",
        detail:
          "Archive de compilation publiée avec les instructions de build et les dépendances vérifiées.",
      },
    ],
  },
  {
    id: "wallet-linux",
    title: "Wallet Linux",
    description: "Portefeuille pour Debian 13 amd64. Version release signée avec empreinte SHA-256 et signature OpenPGP vérifiables.",
    icon: "linux",
    items: [
      {
        id: "wallet-linux-debian",
        name: "BI3LYX Core Qt — Debian 13 amd64",
        format: "Paquet Debian · 64 bits",
        icon: "wallet",
        status: "available",
        detail:
          "Version release 1.0.0 du wallet BI3LYX. BIP157/BIP158 light client pour Mainnet. Vérifiez l'empreinte SHA-256 et la signature OpenPGP avant installation.",
        version: "1.0.0",
        downloadUrl: "/downloads/bi3lyx-wallet-1.0.0-amd64.deb",
        statusLabel: "Version release signée",
      },
    ],
  },
  {
    id: "wallet-windows",
    title: "Wallet Windows",
    description:
      "Portefeuille pour Windows. L'installateur sera publié avec sa procédure de vérification.",
    icon: "windows",
    items: [
      {
        id: "wallet-windows-installer",
        name: "Wallet BI3LYX — Windows",
        format: "Installateur à définir",
        icon: "wallet",
        status: "validation",
        detail:
          "Installateur, empreinte et signature en attente de validation. Aucun fichier n'est disponible.",
      },
    ],
  },
  {
    id: "wallet-android",
    title: "Wallet Android",
    description:
      "Portefeuille mobile pour Android. Le canal de distribution officiel sera annoncé avant publication.",
    icon: "android",
    items: [
      {
        id: "wallet-android-package",
        name: "Wallet BI3LYX — Android",
        format: "Paquet mobile à définir",
        icon: "wallet",
        status: "validation",
        detail:
          "Canal de distribution et empreinte en attente. N'installez aucune application se présentant comme officielle avant l'annonce.",
      },
    ],
  },
  {
    id: "sources-outils",
    title: "Sources et outils développeur",
    description:
      "Sources logicielles, outils de développement et documentation de l'API publique future.",
    icon: "source",
    items: [
      {
        id: "source-code",
        name: "Sources BI3LYX",
        format: "Dépôt / archive",
        icon: "source",
        status: "planned",
        detail:
          "La publication du dépôt et de ses conditions d'utilisation sera annoncée officiellement.",
      },
      {
        id: "api-tools",
        name: "Outils API développeur",
        format: "Bibliothèque / exemples",
        icon: "terminal",
        status: "planned",
        detail:
          "Disponibles après stabilisation de l'API publique en lecture seule.",
      },
      {
        id: "documentation-api",
        name: "Spécification de l'API publique",
        format: "Documentation",
        icon: "file",
        status: "planned",
        detail:
          "Chemins, schémas, pagination et limites de débit à publier avant ouverture.",
      },
    ],
  },
  {
    id: "mining-tools",
    title: "Outil de minage Debian",
    description: "Mineur CPU expérimental, à démarrage manuel, pour BI3LYX Core local.",
    icon: "terminal",
    items: [
      {
        id: "miner-debian-amd64",
        name: "BI3LYX Miner — Debian 13 amd64",
        format: "Paquet Debian · 64 bits",
        icon: "terminal",
        status: "available",
        detail: "Signed Debian preview of the manual-start solo CPU miner. Requires a fully synced local Core node and a public BI3 Mainnet address; maximum two threads.",
        version: "0.1.0~preview2",
        downloadUrl: "/downloads/bi3lyx-miner_0.1.0~preview2_amd64.deb",
      },
    ],
  },
];
