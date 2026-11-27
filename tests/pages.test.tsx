import { JSDOM } from "jsdom";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import BlockchainPage from "@/app/(site)/[locale]/blockchain/page";
import DocumentationPage from "@/app/(site)/[locale]/documentation/page";
import DocPage, {
  generateMetadata as generateDocMetadata,
  generateStaticParams as generateDocParams,
} from "@/app/(site)/[locale]/documentation/[slug]/page";
import ExplorerPage from "@/app/(site)/[locale]/explorer/page";
import HomePage from "@/app/(site)/[locale]/page";
import NewsPage from "@/app/(site)/[locale]/actualites/page";
import NewsArticlePage, {
  generateMetadata as generateNewsMetadata,
  generateStaticParams as generateNewsParams,
} from "@/app/(site)/[locale]/actualites/[slug]/page";
import NotFound from "@/app/(site)/[locale]/not-found";
import NetworkPage from "@/app/(site)/[locale]/reseau/page";
import DownloadsPage from "@/app/(site)/[locale]/telechargements/page";
import WalletPage from "@/app/(site)/[locale]/wallet/page";
import { DOC_PAGES } from "@/lib/docs";
import { NEWS_POSTS } from "@/lib/news";
import { DOWNLOAD_CATEGORIES } from "@/lib/downloads";
import { extractInternalHrefs, isKnownRoute } from "./helpers/routes";
import { LOCALES } from "@/lib/i18n/routing";

vi.mock("next/navigation", () => ({
  usePathname: () => "/fr",
}));

async function toMarkup(page: ReactElement | Promise<ReactElement>): Promise<string> {
  return renderToStaticMarkup(await page);
}

const STATIC_PAGES: Array<{
  name: string;
  render: () => ReactElement | Promise<ReactElement>;
  expected: RegExp[];
}> = [
  {
    name: "Accueil",
    render: () => HomePage({ params: Promise.resolve({ locale: "fr" }) }),
    expected: [
      /La monnaie/,
      /Trois briques/,
      /Aucune donnée simulée/,
      /Mainnet actif/,
      /DONNÉES MAINNET EN DIRECT/,
    ],
  },
  {
    name: "Blockchain",
    render: () => BlockchainPage({ params: Promise.resolve({ locale: "fr" }) }),
    expected: [
      /Consensus vérifié dans le code Core/,
      /SHA-256d/,
      /Offre maximale/,
      /Besoins matériels/,
    ],
  },
  {
    name: "Wallet",
    render: () => WalletPage({ params: Promise.resolve({ locale: "fr" }) }),
    expected: [/Version release/, /Télécharger/, /Linux/, /Android/],
  },
  {
    name: "Explorateur",
    render: () => ExplorerPage({ params: Promise.resolve({ locale: "fr" }) }),
    expected: [
      /Explorateur Mainnet/,
      /bloc 1 est actif/,
      /lecture seule/i,
      /Hauteur ou hash de bloc/,
    ],
  },
  {
    name: "Réseau",
    render: () => NetworkPage({ params: Promise.resolve({ locale: "fr" }) }),
    expected: [/Le nombre de pairs ne mesure pas indépendamment tous les participants/i, /Hauteur de chaîne/, /Pairs connectés/],
  },
  {
    name: "Documentation",
    render: () => DocumentationPage({ params: Promise.resolve({ locale: "fr" }) }),
    expected: [/Six guides fondateurs/, /Découvrir/, /Exploiter/, /Développer/],
  },
  {
    name: "Actualités",
    render: () => NewsPage({ params: Promise.resolve({ locale: "fr" }) }),
    expected: [/Les annonces/, /flux RSS/, /RÈGLE DE PUBLICATION/],
  },
  {
    name: "Téléchargements",
    render: () => DownloadsPage({ params: Promise.resolve({ locale: "fr" }) }),
    expected: [
      /Wallet release 1.0.0 disponible/,
      /2 paquets Debian disponibles/,
      /Nœud BI3LYX/,
      /Wallet Linux/,
      /Wallet Windows/,
      /Wallet Android/,
      /Sources et outils développeur/,
      /Outil de minage Debian/,
      /--bootstrap-once/,
      /Ctrl\+C/,
      /2 paquets Debian disponibles/,
    ],
  },
  {
    name: "Page 404",
    render: () => <NotFound />,
    expected: [/404/, /Cette page n&#x27;existe pas/],
  },
];

async function assertPageIntegrity(markup: string, name: string) {
  const dom = new JSDOM(markup);
  const document = dom.window.document;

  expect(document.querySelectorAll("h1"), `${name}: un seul h1`).toHaveLength(1);
  expect(markup, `${name}: pas de NaN`).not.toContain("NaN");
  expect(markup, `${name}: pas de undefined`).not.toContain("undefined");
  expect(markup, `${name}: pas de lorem ipsum`).not.toMatch(/lorem ipsum/i);
  expect(markup, `${name}: pas de lien vide`).not.toContain('href="#"');
  expect(markup, `${name}: pas de javascript:`).not.toContain("javascript:");

  const ids = [...document.querySelectorAll("[id]")].map((element) => element.id);
  expect(new Set(ids).size, `${name}: identifiants uniques`).toBe(ids.length);

  for (const href of extractInternalHrefs(markup)) {
    expect(isKnownRoute(href), `${name}: ${href}`).toBe(true);
  }

  for (const anchor of document.querySelectorAll('a[href^="#"]')) {
    const id = anchor.getAttribute("href")?.slice(1);
    if (id) {
      expect(document.getElementById(id), `${name}: ancre #${id}`).not.toBeNull();
    }
  }

  for (const link of document.querySelectorAll("a")) {
    const nameFromContent = link.textContent?.trim();
    const label = link.getAttribute("aria-label")?.trim();
    expect(Boolean(nameFromContent || label), `${name}: lien sans intitulé`).toBe(true);
  }
}

describe("rendu des pages statiques", () => {
  for (const page of STATIC_PAGES) {
    it(`${page.name} se rend sans erreur et sans donnée fictive`, async () => {
      const markup = await toMarkup(page.render());

      for (const pattern of page.expected) {
        expect(markup).toMatch(pattern);
      }

      await assertPageIntegrity(markup, page.name);
    });
  }
});

describe("rendu dans les sept langues", () => {
  for (const locale of LOCALES) {
    it(`rend les pages et annonces en ${locale}`, async () => {
      const params = { params: Promise.resolve({ locale }) };
      const pages = await Promise.all([
        HomePage(params),
        BlockchainPage(params),
        WalletPage(params),
        ExplorerPage(params),
        NetworkPage(params),
        DownloadsPage(params),
        NewsPage(params),
        ...NEWS_POSTS.map((post) =>
          NewsArticlePage({
            params: Promise.resolve({ locale, slug: post.slug }),
          }),
        ),
      ]);

      for (const [index, page] of pages.entries()) {
        const markup = await toMarkup(page);
        expect(markup, `${locale} page ${index}`).not.toContain(`Missing ${locale} translation`);
      }
    });
  }
});

describe("états spécifiques", () => {
  it("affiche les nouvelles cartes et un aperçu wallet sans solde fictif", async () => {
    const markup = await toMarkup(HomePage({ params: Promise.resolve({ locale: "fr" }) }));
    const document = new JSDOM(markup).window.document;
    const text = document.body.textContent ?? "";

    expect(document.querySelectorAll(".home-benefit")).toHaveLength(6);
    expect(document.querySelectorAll(".home-action-card")).toHaveLength(3);
    expect(text).toContain("Aucune donnée de wallet connectée");
    expect(text).toContain("Aucune transaction à afficher");
    expect(text).not.toMatch(/\d[\d,.]*\s*BI3/);
  });

  it("propose le wallet release 1.0.0 sur Linux et suspend les plateformes sans paquet", async () => {
    const markup = await toMarkup(WalletPage({ params: Promise.resolve({ locale: "fr" }) }));
    expect((markup.match(/<button[^>]*disabled/g) ?? [])).toHaveLength(2);
    expect(markup).toContain('href="/downloads/bi3lyx-wallet-1.0.0-amd64.deb"');
    expect(markup).not.toContain('href="/downloads/bi3lyx-core-qt_32.1.0~preview1_amd64.deb"');
    expect(markup).toContain("Version release disponible");
  });

  it("n'expose que le wallet release et le mineur Debian comme disponibles", async () => {
    const markup = await toMarkup(DownloadsPage({ params: Promise.resolve({ locale: "fr" }) }));
    const expectedButtons = DOWNLOAD_CATEGORIES.flatMap((category) => category.items).length;

    expect((markup.match(/<button[^>]*disabled/g) ?? [])).toHaveLength(expectedButtons - 2);
    expect(markup).not.toContain('href="/downloads/bi3lyx-core-qt_32.1.0~preview1_amd64.deb"');
    expect(markup).toContain('href="/downloads/bi3lyx-wallet-1.0.0-amd64.deb"');
    expect(markup).toContain('href="/downloads/bi3lyx-miner_0.1.0~preview2_amd64.deb"');
    expect(markup).toContain("2 paquets Debian disponibles");
    expect(markup).toContain('href="/downloads/SHA256SUMS.asc"');
    expect(markup).not.toMatch(/\.(zip|exe|apk|tar\.gz|dmg)\b/i);
  });

  it("n'affiche aucune valeur inventée dans les panneaux du réseau", async () => {
    const markup = await toMarkup(NetworkPage({ params: Promise.resolve({ locale: "fr" }) }));
    const dom = new JSDOM(markup);
    const values = [...dom.window.document.querySelectorAll(".network-metric__value")];

    expect(values).toHaveLength(4);
    values.forEach((value) => expect(value.textContent).toBe("—"));
  });

  it("ne rend pas de données fictives pendant le chargement de l'explorateur", async () => {
    const markup = await toMarkup(ExplorerPage({ params: Promise.resolve({ locale: "fr" }) }));
    const dom = new JSDOM(markup);
    const metrics = [...dom.window.document.querySelectorAll(".data-metric")];

    expect(metrics).toHaveLength(0);
    expect(markup).toContain("Chargement des données Mainnet");
    expect(dom.window.document.querySelector(".explorer-indexed [role=status]")?.textContent)
      .toContain("nécessitent le service d'indexation");
  });
});

describe("documentation dynamique", () => {
  it("génère une route statique par guide", () => {
    const params = generateDocParams();
    expect(params).toHaveLength(DOC_PAGES.length);
    expect(params.map((param) => param.slug).sort()).toEqual(
      DOC_PAGES.map((page) => page.slug).sort(),
    );
  });

  for (const page of DOC_PAGES) {
    it(`rend le guide « ${page.title} »`, async () => {
      const markup = await toMarkup(
        DocPage({ params: Promise.resolve({ locale: "fr", slug: page.slug }) }),
      );

      expect(markup).toContain(page.title);
      expect((markup.match(/class="docs-section"/g) ?? [])).toHaveLength(
        page.sections.length,
      );
      expect(markup).toContain('aria-current="page"');
      await assertPageIntegrity(markup, page.slug);
    });

    for (const locale of LOCALES) {
      it(`rend le guide « ${page.title} » en ${locale}`, async () => {
        const markup = await toMarkup(
          DocPage({ params: Promise.resolve({ locale, slug: page.slug }) }),
        );

        expect(markup).toContain('class="docs-article"');
        expect(markup).not.toContain(`Missing ${locale} translation`);
        await assertPageIntegrity(markup, `${page.slug} (${locale})`);
      });
    }
  }

  it("produit des métadonnées canoniques", async () => {
    const metadata = await generateDocMetadata({
      params: Promise.resolve({ locale: "fr", slug: "utilisation-wallet" }),
    });

    expect(metadata.title).toBe("Utiliser le wallet BI3LYX");
    expect(metadata.alternates?.canonical).toBe(
      "/fr/documentation/utilisation-wallet",
    );
  });

  it("renvoie un titre de secours pour un guide inconnu", async () => {
    const metadata = await generateDocMetadata({
      params: Promise.resolve({ locale: "fr", slug: "inconnu" }),
    });
    expect(metadata.title).toBe("Document introuvable");
  });
});

describe("actualités dynamiques", () => {
  it("génère une route statique par annonce", () => {
    const params = generateNewsParams();
    expect(params).toHaveLength(NEWS_POSTS.length);
  });

  for (const post of NEWS_POSTS) {
    it(`rend l'annonce « ${post.title} »`, async () => {
      const markup = await toMarkup(
        NewsArticlePage({ params: Promise.resolve({ locale: "fr", slug: post.slug }) }),
      );

      expect(markup).toContain(post.title);
      expect(markup).toContain("Annonce officielle");
      expect(markup).toContain("application/ld+json");
      expect(markup).not.toMatch(/<script[^>]*src=/);
      await assertPageIntegrity(markup, post.slug);
    });
  }

  it("produit des métadonnées d'article", async () => {
    const metadata = await generateNewsMetadata({
      params: Promise.resolve({ locale: "fr", slug: "ouverture-du-site-officiel" }),
    });

    expect(metadata.title).toBe("Le site officiel BI3LYX est en ligne");
    expect((metadata.openGraph as { type?: string } | undefined)?.type).toBe("article");
  });
});
