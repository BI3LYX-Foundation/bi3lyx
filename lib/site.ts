export const SITE_URL = (() => {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const fallback = "https://bi3lyx.com";
  if (!configured) return fallback;
  return configured.replace(/\/+$/, "");
})();

export const SITE = {
  name: "BI3LYX",
  domain: "bi3lyx.com",
  url: SITE_URL,
  title: "BI3LYX — Site officiel de l'écosystème BI3",
  description:
    "Site officiel BI3LYX : présentation de la monnaie BI3, de la blockchain, du wallet et de l'explorateur. Documentation, annonces et ressources officielles.",
  language: "en",
  locale: "en_US",
  phase: "Phase de préparation",
  contactNote:
    "Les canaux de contact et les liens officiels seront publiés uniquement sur ce site.",
} as const;

export const PROJECT_STATUS = {
  site: {
    label: "Site officiel",
    value: "En ligne",
    tone: "live" as const,
    detail: "Cette vitrine est indépendante du réseau blockchain.",
  },
  explorer: {
    label: "Explorateur public",
    value: "API en lecture seule",
    tone: "live" as const,
    detail: "L'explorateur affiche la disponibilité RPC actuelle et les blocs Mainnet récents.",
  },
  wallet: {
    label: "Wallet BI3LYX",
    value: "Version release disponible",
    tone: "live" as const,
    detail: "Version release 1.0.0 du wallet disponible pour Debian 13 amd64. Vérifiez l'empreinte SHA-256 et la signature OpenPGP avant installation.",
  },
  node: {
    label: "Nœud BI3LYX",
    value: "En validation",
    tone: "pending" as const,
    detail: "Aucun binaire de nœud n'est publié à ce stade.",
  },
} as const;

export type NavIcon =
  | "home"
  | "cube"
  | "wallet"
  | "compass"
  | "network"
  | "book"
  | "news"
  | "download"
  | "shield"
  | "key"
  | "terminal"
  | "file"
  | "search"
  | "block"
  | "transaction"
  | "address"
  | "height"
  | "clock"
  | "alert"
  | "check"
  | "arrow"
  | "external"
  | "menu"
  | "close"
  | "linux"
  | "windows"
  | "android"
  | "source"
  | "layers"
  | "globe";

export const PRIMARY_NAV = [
  { href: "/", label: "Accueil" },
  { href: "/blockchain", label: "Blockchain" },
  { href: "/wallet", label: "Wallet" },
  { href: "/explorer", label: "Explorateur" },
  { href: "/reseau", label: "Réseau" },
  { href: "/documentation", label: "Documentation" },
  { href: "/actualites", label: "Actualités" },
] as const;

export const FOOTER_NAV = [
  {
    title: "Écosystème",
    links: [
      { href: "/blockchain", label: "Blockchain" },
      { href: "/wallet", label: "Wallet BI3LYX" },
      { href: "/explorer", label: "Explorateur" },
      { href: "/reseau", label: "Réseau" },
    ],
  },
  {
    title: "Ressources",
    links: [
      { href: "/documentation", label: "Documentation" },
      { href: "/actualites", label: "Actualités" },
      { href: "/telechargements", label: "Téléchargements" },
      { href: "/documentation/api-developpeur", label: "API développeur" },
    ],
  },
] as const;

export function isNavigableHref(href: string | undefined): href is string {
  return Boolean(href && href.startsWith("/"));
}
