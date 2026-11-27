import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isKnownRoute } from "./helpers/routes";

const ROOT = process.cwd();
const SOURCE_DIRECTORIES = ["app", "components", "lib"];

function walkDirectory(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return walkDirectory(entryPath);
    if (/\.(ts|tsx)$/.test(entry.name)) return [entryPath];
    return [];
  });
}

const SOURCE_FILES = SOURCE_DIRECTORIES.flatMap((directory) =>
  walkDirectory(path.join(ROOT, directory)),
);

function collectMatches(pattern: RegExp): string[] {
  return SOURCE_FILES.flatMap((file) => {
    const content = fs.readFileSync(file, "utf8");
    return [...content.matchAll(pattern)].map((match) => match[1]);
  });
}

describe("liens internes du code source", () => {
  it("ne contient aucun lien vide, relatif ou javascript", () => {
    const hrefs = collectMatches(/href=(?:"([^"]*)"|'([^']*)')/g).filter(Boolean);

    for (const href of hrefs) {
      if (href.startsWith("#")) {
        expect(href.length).toBeGreaterThan(1);
        continue;
      }
      expect(href).toMatch(/^\//);
      expect(href).not.toContain("javascript:");
    }

    expect(collectMatches(/href="#"/g)).toHaveLength(0);
  });

  it("référence uniquement des routes connues", () => {
    const jsxHrefs = collectMatches(/href=(?:"([^"]*)"|'([^']*)')/g).filter(Boolean);
    const dataHrefs = collectMatches(/href:\s*"([^"]+)"/g);

    const hrefs = [...jsxHrefs, ...dataHrefs].filter((href) => !href.startsWith("#"));
    expect(hrefs.length).toBeGreaterThan(30);

    for (const href of hrefs) {
      expect(isKnownRoute(href), href).toBe(true);
    }
  });

  it("utilise des préfixes valides pour les liens dynamiques", () => {
    const templates = collectMatches(/href=\{`([^`]+)`\}/g);
    expect(templates.length).toBeGreaterThan(0);

    for (const template of templates) {
      const prefix = template.split("${")[0];
      if (prefix.startsWith("#")) {
        expect(template.length).toBeGreaterThan(2);
        continue;
      }
      if (template.includes("${locale}/feed.xml")) continue;
      expect(["/documentation/", "/actualites/"]).toContain(prefix);
    }
  });

  it("ne dépend d'aucune ressource externe dans les liens", () => {
    const hrefs = collectMatches(/href=(?:"([^"]*)"|'([^']*)')/g).filter(Boolean);
    expect(hrefs.some((href) => /^https?:\/\//.test(href))).toBe(false);
  });
});

describe("fichiers de routes", () => {
  const routeFiles: Record<string, string> = {
    "/": "app/(entry)/page.tsx",
    "/blockchain": "app/(site)/[locale]/blockchain/page.tsx",
    "/wallet": "app/(site)/[locale]/wallet/page.tsx",
    "/explorer": "app/(site)/[locale]/explorer/page.tsx",
    "/reseau": "app/(site)/[locale]/reseau/page.tsx",
    "/documentation": "app/(site)/[locale]/documentation/page.tsx",
    "/actualites": "app/(site)/[locale]/actualites/page.tsx",
    "/telechargements": "app/(site)/[locale]/telechargements/page.tsx",
    "/feed.xml": "app/feed.xml/route.ts",
    "/api/status": "app/api/status/route.ts",
    "/api/explorer": "app/api/explorer/route.ts",
    "/opengraph-image": "app/opengraph-image.tsx",
    "/icon.svg": "app/icon.svg",
    "/manifest.webmanifest": "app/manifest.ts",
    "/sitemap.xml": "app/sitemap.ts",
    "/robots.txt": "app/robots.ts",
    "/documentation/presentation-bi3lyx": "app/(site)/[locale]/documentation/[slug]/page.tsx",
    "/actualites/ouverture-du-site-officiel": "app/(site)/[locale]/actualites/[slug]/page.tsx",
    "/fr/feed.xml": "app/(site)/[locale]/feed.xml/route.ts",
  };

  for (const [route, file] of Object.entries(routeFiles)) {
    it(`fournit une route pour ${route}`, () => {
      expect(isKnownRoute(route), route).toBe(true);
      expect(fs.existsSync(path.join(ROOT, file)), file).toBe(true);
    });
  }

  it("fournit les pages 404 et de mise en page", () => {
    expect(fs.existsSync(path.join(ROOT, "app/(entry)/layout.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "app/(site)/[locale]/layout.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "app/(site)/[locale]/not-found.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "app/global-error.tsx"))).toBe(false);
  });
});
