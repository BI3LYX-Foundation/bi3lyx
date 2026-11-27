import { DOC_PAGES } from "@/lib/docs";
import { NEWS_POSTS } from "@/lib/news";
import { LOCALES } from "@/lib/i18n/routing";

export const STATIC_ROUTES = [
  "/",
  "/blockchain",
  "/wallet",
  "/explorer",
  "/reseau",
  "/documentation",
  "/actualites",
  "/telechargements",
  "/feed.xml",
  "/api/status",
  "/api/explorer",
  "/opengraph-image",
  "/icon.svg",
  "/manifest.webmanifest",
  "/sitemap.xml",
  "/robots.txt",
  "/downloads/bi3lyx-miner_0.1.0~preview2_amd64.deb",
  "/downloads/bi3lyx-wallet-1.0.0-amd64.deb",
  "/downloads/SHA256SUMS",
  "/downloads/SHA256SUMS.asc",
  "/downloads/bi3lyx-signing-public-2026.asc",
] as const;

export const DYNAMIC_ROUTES = {
  documentation: DOC_PAGES.map((page) => `/documentation/${page.slug}`),
  actualites: NEWS_POSTS.map((post) => `/actualites/${post.slug}`),
};

const KNOWN_ROUTES = new Set<string>([
  ...STATIC_ROUTES,
  ...DYNAMIC_ROUTES.documentation,
  ...DYNAMIC_ROUTES.actualites,
]);

export function normalizePath(href: string): string {
  const path = href.split("#")[0].split("?")[0] || "/";
  const localePrefix = new RegExp(`^/(${LOCALES.join("|")})(/|$)`);
  return localePrefix.test(path)
    ? path.replace(new RegExp(`^/(${LOCALES.join("|")})`), "") || "/"
    : path;
}

export function isKnownRoute(href: string): boolean {
  if (!href.startsWith("/") || href.startsWith("//")) return false;
  return KNOWN_ROUTES.has(normalizePath(href));
}

export function extractInternalHrefs(markup: string): string[] {
  return [...markup.matchAll(/href="(\/[^"]*)"/g)].map((match) => match[1]);
}
