import { describe, expect, it } from "vitest";
import { DOC_PAGES } from "@/lib/docs";
import {
  DOWNLOAD_CATEGORIES,
  DOWNLOAD_STATUS_LABEL,
} from "@/lib/downloads";
import {
  MAX_LOOKBACK_BLOCKS,
  MAX_LOOKUP_HEIGHT,
} from "@/lib/explorer-service";
import { NEWS_POSTS } from "@/lib/news";
import { FOOTER_NAV, PRIMARY_NAV, PROJECT_STATUS } from "@/lib/site";
import { isKnownRoute } from "./helpers/routes";

const REQUIRED_DOC_SLUGS = [
  "presentation-bi3lyx",
  "installation-noeud",
  "utilisation-wallet",
  "fonctionnement-reseau",
  "api-developpeur",
  "guides-developpement",
];

const REQUIRED_DOWNLOAD_CATEGORIES = [
  "noeud",
  "wallet-linux",
  "wallet-windows",
  "wallet-android",
  "sources-outils",
  "mining-tools",
];

function collectStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectStrings);
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(collectStrings);
  }
  return [];
}

describe("documentation", () => {
  it("contient les six guides fondateurs attendus", () => {
    expect(DOC_PAGES).toHaveLength(6);
    expect(DOC_PAGES.map((page) => page.slug).sort()).toEqual(
      [...REQUIRED_DOC_SLUGS].sort(),
    );
  });

  it("utilise des slugs, titres et descriptions uniques", () => {
    const slugs = DOC_PAGES.map((page) => page.slug);
    const titles = DOC_PAGES.map((page) => page.title);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(titles).size).toBe(titles.length);

    for (const page of DOC_PAGES) {
      expect(page.description.length).toBeGreaterThan(30);
      expect(page.lead.length).toBeGreaterThan(30);
      expect(page.sections.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("fournit des sections identifiables et des contenus non vides", () => {
    for (const page of DOC_PAGES) {
      const ids = page.sections.map((section) => section.id);
      expect(new Set(ids).size, page.slug).toBe(ids.length);

      for (const section of page.sections) {
        expect(section.id, page.slug).toMatch(/^[a-z0-9-]+$/);
        expect(section.title.trim().length, page.slug).toBeGreaterThan(3);
        expect(section.blocks.length, `${page.slug}#${section.id}`).toBeGreaterThan(0);
      }
    }
  });

  it("ne référence que des routes internes connues", () => {
    const hrefs = DOC_PAGES.flatMap((page) =>
      collectStrings(page.sections).filter((value) => value.startsWith("/")),
    );

    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      expect(isKnownRoute(href), href).toBe(true);
    }
  });
});

describe("actualités", () => {
  it("utilise des slugs uniques et des dates valides", () => {
    const slugs = NEWS_POSTS.map((post) => post.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(NEWS_POSTS.length).toBeGreaterThanOrEqual(3);

    for (const post of NEWS_POSTS) {
      expect(post.slug).toMatch(/^[a-z0-9-]+$/);
      expect(post.title.length).toBeGreaterThan(10);
      expect(post.excerpt.length).toBeGreaterThan(40);
      expect(post.body.length).toBeGreaterThan(2);
      expect(post.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(`${post.date}T12:00:00Z`))).toBe(false);
      expect(["Annonce", "Produit", "Sécurité"]).toContain(post.tag);
    }
  });

  it("ne référence que des routes internes connues", () => {
    const hrefs = NEWS_POSTS.flatMap((post) =>
      collectStrings(post.body).filter((value) => value.startsWith("/")),
    );

    for (const href of hrefs) {
      expect(isKnownRoute(href), href).toBe(true);
    }
  });
});

describe("téléchargements", () => {
  it("couvre toutes les catégories officielles", () => {
    expect(DOWNLOAD_CATEGORIES.map((category) => category.id)).toEqual(
      REQUIRED_DOWNLOAD_CATEGORIES,
    );
  });

  it("présente uniquement les préversions Debian signées comme disponibles", () => {
    const availableItems = DOWNLOAD_CATEGORIES.flatMap((category) => category.items)
      .filter((item) => item.status === "available");

    expect(availableItems.map((item) => item.id)).toEqual([
      "wallet-linux-debian",
      "miner-debian-amd64",
    ]);
    expect(
      DOWNLOAD_CATEGORIES.flatMap((category) => category.items)
        .find((item) => item.id === "wallet-linux-debian")?.status,
    ).toBe("available");

    for (const category of DOWNLOAD_CATEGORIES) {
      expect(category.items.length, category.id).toBeGreaterThan(0);
      for (const item of category.items) {
        expect(item.detail.length).toBeGreaterThan(20);
        if (item.status === "available") {
          expect(item.downloadUrl).toMatch(/^\/downloads\/.+\.deb$/);
          expect(item.version).toBeTruthy();
        } else {
          expect(["validation", "suspended", "planned"]).toContain(item.status);
          expect(DOWNLOAD_STATUS_LABEL[item.status]).not.toBe("Disponible");
          expect(item).not.toHaveProperty("downloadUrl");
          expect(item).not.toHaveProperty("version");
        }
      }
    }
  });
});

describe("explorateur Mainnet", () => {
  it("borne les recherches de hauteur et la recherche transactionnelle récente", () => {
    expect(MAX_LOOKBACK_BLOCKS).toBe(5);
    expect(MAX_LOOKUP_HEIGHT).toBe(10_000_000);
  });
});

describe("navigation et statuts", () => {
  it("utilise des routes uniques et connues", () => {
    const primaryHrefs = PRIMARY_NAV.map((link) => link.href);
    expect(new Set(primaryHrefs).size).toBe(primaryHrefs.length);

    for (const group of FOOTER_NAV) {
      const hrefs = group.links.map((link) => link.href);
      expect(new Set(hrefs).size).toBe(hrefs.length);
    }

    const allHrefs = [
      ...PRIMARY_NAV.map((link) => link.href),
      ...FOOTER_NAV.flatMap((group) => group.links.map((link) => link.href)),
    ];

    for (const href of allHrefs) {
      expect(isKnownRoute(href), href).toBe(true);
    }

    expect(PRIMARY_NAV.map((link) => link.label)).not.toContain("Téléchargements");
    expect(allHrefs).toContain("/telechargements");
  });

  it("distingue les services disponibles des services en préparation", () => {
    expect(PROJECT_STATUS.site.value).toBe("En ligne");
    expect(PROJECT_STATUS.explorer.value).toBe("API en lecture seule");
    expect(PROJECT_STATUS.explorer.tone).toBe("live");
    expect(PROJECT_STATUS.wallet.value).toBe("Version release disponible");
    expect(PROJECT_STATUS.wallet.tone).toBe("live");
    expect(PROJECT_STATUS.node.value).toBe("En validation");
  });
});
