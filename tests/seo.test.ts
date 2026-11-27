import { describe, expect, it, vi } from "vitest";
import { GET as getStatus } from "@/app/api/status/route";
import { GET as getFeed } from "@/app/feed.xml/route";
import manifest from "@/app/manifest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { DOC_PAGES } from "@/lib/docs";
import { NEWS_POSTS } from "@/lib/news";
import { LOCALES } from "@/lib/i18n/routing";
import { SITE } from "@/lib/site";
import { isKnownRoute } from "./helpers/routes";

const explorerRuntime = vi.hoisted(() => ({
  getExplorerHealth: vi.fn(async () => ({
    connected: true,
    height: 1,
    bestBlockHash: "1".repeat(64),
    peerCount: 2,
  })),
  cachedExplorerValue: vi.fn((_key: string, load: () => Promise<unknown>) => load()),
  takeExplorerRequest: vi.fn(() => true),
}));

vi.mock("node:fs/promises", () => ({
  stat: vi.fn(async () => ({ isFile: () => true, size: 1 })),
}));
vi.mock("@/lib/explorer-runtime", () => explorerRuntime);

describe("sitemap", () => {
  it("liste toutes les pages publiques une seule fois", () => {
    const entries = sitemap();
    const expectedCount = LOCALES.length * (8 + DOC_PAGES.length + NEWS_POSTS.length);

    expect(entries).toHaveLength(expectedCount);
    expect(new Set(entries.map((entry) => entry.url)).size).toBe(expectedCount);

    for (const entry of entries) {
      expect(entry.url.startsWith(SITE.url)).toBe(true);
      expect(entry.lastModified).toBeInstanceOf(Date);
      expect(Number.isNaN((entry.lastModified as Date).getTime())).toBe(false);

      const route = entry.url.slice(SITE.url.length) || "/";
      expect(isKnownRoute(route), route).toBe(true);
      for (const locale of LOCALES) {
        expect(entry.alternates?.languages).toHaveProperty(locale);
      }
    }
  });
});

describe("robots et manifeste", () => {
  it("autorise le site public et exclut l'API interne", () => {
    const config = robots();
    const rules = Array.isArray(config.rules) ? config.rules[0] : config.rules;

    expect(rules?.allow).toBe("/");
    expect(rules?.disallow).toContain("/api/");
    expect(config.sitemap).toBe(`${SITE.url}/sitemap.xml`);
  });

  it("déclare les couleurs et l'icône de l'application", () => {
    const config = manifest();
    expect(config.name).toContain("BI3LYX");
    expect(config.lang).toBe("en");
    expect(config.icons?.[0]?.src).toBe("/icon.svg");
    expect(config.theme_color).toBe("#082C29");
    expect(config.background_color).toBe("#F5F7F4");
  });
});

describe("route de statut", () => {
  it("rapporte l'état de l'explorateur simulé et les paquets présents sans secret", async () => {
    const response = await getStatus();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("max-age=5");
    expect(payload.site).toBe("bi3lyx-website");
    expect(payload.status).toBe("operational");
    expect(payload.explorer.apiConnected).toBe(true);
    expect(payload.explorer.status).toBe("connected");
    expect(payload.explorer.height).toBe(1);
    expect(payload.downloads.available).toBe(true);
    expect(payload.downloads.status).toBe("available");
    expect(payload.downloads.packages.wallet.available).toBe(true);
    expect(payload.downloads.packages.wallet.status).toBe("available");
    expect(payload.downloads.packages.miner.available).toBe(true);

    const serialized = JSON.stringify(payload).toLowerCase();
    for (const forbidden of ["privatekey", "recovery phrase", "password", "rpc_url"]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it("localise le statut technique avec un paramètre de langue validé", async () => {
    const response = await getStatus(new Request("https://bi3lyx.com/api/status?locale=ar"));
    const payload = await response.json();
    expect(payload.explorer.message).toContain("المستكشف");

    const invalid = await getStatus(new Request("https://bi3lyx.com/api/status?locale=de"));
    expect(invalid.status).toBe(400);
  });
});

describe("flux RSS", () => {
  it("publie toutes les annonces avec des liens absolus", async () => {
    const response = getFeed();
    const xml = await response.text();

    expect(response.headers.get("content-type")).toContain("application/rss+xml");
    expect(xml).toContain("<title>BI3LYX News</title>");
    expect((xml.match(/<item>/g) ?? [])).toHaveLength(NEWS_POSTS.length);

    for (const post of NEWS_POSTS) {
      expect(xml).toContain(`${SITE.url}/en/actualites/${post.slug}`);
    }

    expect(xml).not.toContain("<script");
  });
});
