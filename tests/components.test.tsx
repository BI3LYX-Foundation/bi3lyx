import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContentBlocks } from "@/components/ContentBlocks";
import { ExplorerLookup } from "@/components/ExplorerLookup";
import { ExplorerIndexedData } from "@/components/ExplorerIndexedData";
import { Logo } from "@/components/Logo";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { NetworkDiagram } from "@/components/NetworkDiagram";
import { RecoveryPhraseCard } from "@/components/RecoveryPhraseCard";
import { SiteHeader } from "@/components/SiteHeader";
import { StatusPill } from "@/components/StatusPill";

const navigationMock = vi.hoisted(() => ({ pathname: "/fr/wallet" }));
const locale = "fr" as const;

vi.mock("next/navigation", () => ({
  usePathname: () => navigationMock.pathname,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  navigationMock.pathname = "/fr/wallet";
});

describe("en-tête", () => {
  it("affiche la navigation principale et l'état actif", () => {
    render(<SiteHeader locale={locale} />);

    expect(screen.getByRole("navigation", { name: "Navigation principale" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Accueil" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Blockchain" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ressources" })).toHaveAttribute(
      "href",
      "/fr/documentation",
    );

    const active = document.querySelector('.primary-nav__link[aria-current="page"]');
    expect(active?.textContent).toBe("Wallet");
  });

  describe("sélecteur de langue", () => {
    it("conserve le chemin courant en changeant de langue", () => {
      navigationMock.pathname = "/fr/documentation/fonctionnement-reseau";
      render(<LocaleSwitcher locale="fr" />);

      fireEvent.click(screen.getByText("Français", { selector: "summary span" }));
      expect(screen.getByRole("link", { name: "English" })).toHaveAttribute(
        "href",
        "/en/documentation/fonctionnement-reseau",
      );
      expect(screen.getByRole("link", { name: "العربية" })).toHaveAttribute(
        "href",
        "/ar/documentation/fonctionnement-reseau",
      );
    });
  });

  it("ouvre et ferme le menu mobile au clavier", () => {
    render(<SiteHeader locale={locale} />);

    const toggle = screen.getByRole("button", { name: "Ouvrir le menu" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggle);

    expect(screen.getByRole("button", { name: "Fermer le menu" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    const mobileNav = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(within(mobileNav).getByRole("link", { name: "Explorateur" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("navigation", { name: "Navigation mobile" })).not.toBeInTheDocument();
  });

  it("ferme le menu mobile après sélection d'un lien", () => {
    render(<SiteHeader locale={locale} />);
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le menu" }));

    const mobileNav = screen.getByRole("navigation", { name: "Navigation mobile" });
    const blockchainLink = within(mobileNav).getByRole("link", { name: "Blockchain" });
    blockchainLink.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(blockchainLink);

    expect(screen.queryByRole("navigation", { name: "Navigation mobile" })).not.toBeInTheDocument();
  });
});

describe("identité", () => {
  it("expose un lien d'accueil accessible", () => {
    render(
      <div>
        <Logo locale={locale} />
        <Logo linked={false} locale={locale} />
      </div>,
    );

    expect(
      screen.getByRole("link", { name: "BI3LYX — Accueil" }),
    ).toHaveAttribute("href", "/fr");
    expect(screen.getByText("BI3LYX — site officiel", { exact: true })).toHaveClass(
      "visually-hidden",
    );
  });

  it("affiche les badges d'état avec un texte explicite", () => {
    render(
      <div>
        <StatusPill tone="live">Publié</StatusPill>
        <StatusPill tone="pending">En préparation</StatusPill>
      </div>,
    );

    expect(screen.getByText("Publié")).toHaveClass("status-pill--live");
    expect(screen.getByText("En préparation")).toHaveClass("status-pill--pending");
  });
});

describe("explorateur Mainnet — recherches", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  });

  it("n'invente pas les données tant que l'indexeur n'est pas disponible", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("unavailable")));
    render(<ExplorerIndexedData locale={locale} />);
    await waitFor(() => {
      expect(screen.getByText(/nécessitent le service d'indexation/i)).toBeInTheDocument();
    });
  });

  it("affiche les statistiques en anglais sans clé de traduction manquante", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          chainHeight: 1,
          indexedHeight: 1,
          initialBlockDownload: false,
          peerCount: 1,
          networkHashps: 12,
          updatedAt: Date.now(),
        }),
      })
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ size: 0, updatedAt: Date.now(), transactions: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [{
          day: "2026-11-26",
          blocks: 1,
          transactions: 2,
          average_difficulty: 0.2,
          coinbase_reward_sats: 5_000_000_000,
        }],
      })
      .mockResolvedValueOnce({ ok: true, json: async () => [] }));

    render(<ExplorerIndexedData locale="en" />);

    await waitFor(() => {
      expect(screen.getByText(/1 Blocks · 2 Transactions/)).toBeInTheDocument();
    });
  });

  it("explique que le total coinbase ne représente pas un solde dépensable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        height: 0,
        bestBlockHash: "0".repeat(64),
        difficulty: 1,
        peerCount: 0,
        blocks: [],
      }),
    }));

    render(<ExplorerLookup locale={locale} />);
    await waitFor(() => {
      expect(screen.getByText(/Le total des sorties coinbase ne vérifie ni leur caractère dépensable/)).toBeInTheDocument();
    });
  });

  it("valide la hauteur/hash du bloc et l'identifiant de transaction", () => {
    render(<ExplorerLookup locale={locale} />);
    fireEvent.change(screen.getByLabelText("Hauteur ou hash de bloc de 64 caractères"), {
      target: { value: "abc def" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Saisissez une hauteur ou un hash de bloc");

    fireEvent.click(screen.getByRole("tab", { name: "Rechercher une transaction" }));
    fireEvent.change(screen.getByLabelText("Identifiant de transaction de 64 caractères"), {
      target: { value: "abc123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Saisissez un identifiant de transaction de 64 caractères");
  });

  it("présente la recherche de transaction complète via l'indexeur", () => {
    render(<ExplorerLookup locale={locale} />);
    fireEvent.click(screen.getByRole("tab", { name: "Rechercher une transaction" }));
    expect(screen.queryByText("La recherche de transactions porte uniquement sur les cinq blocs les plus récents.")).not.toBeInTheDocument();
    expect(within(screen.getByRole("tablist", { name: "Rechercher" })).getAllByRole("tab")).toHaveLength(2);
  });
});

describe("contenu et illustrations", () => {
  it("affiche douze emplacements masqués et aucune phrase réelle", () => {
    const { container } = render(<RecoveryPhraseCard locale={locale} />);
    const words = container.querySelectorAll(".phrase-word");

    expect(words).toHaveLength(12);
    words.forEach((word) => expect(word.textContent).toContain("••••"));
    expect(screen.getByText(/Aucune phrase réelle n'est affichée/)).toBeInTheDocument();
  });

  it("rend tous les types de blocs éditoriaux", () => {
    render(
      <ContentBlocks
        locale={locale}
        blocks={[
          { type: "paragraph", text: "Un paragraphe de test." },
          { type: "heading", text: "Un sous-titre" },
          { type: "list", items: ["Premier point", "Deuxième point"] },
          { type: "list", items: ["Étape ordonnée"], ordered: true },
          {
            type: "callout",
            tone: "warning",
            title: "Attention",
            text: "Message de vigilance.",
          },
          {
            type: "steps",
            items: [{ title: "Étape", text: "Description de l'étape." }],
          },
          {
            type: "definitions",
            items: [{ term: "Terme", description: "Définition du terme." }],
          },
          {
            type: "link-list",
            items: [{ label: "Documentation", href: "/documentation" }],
          },
        ]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Un sous-titre" })).toHaveAttribute(
      "id",
      "un-sous-titre",
    );
    expect(screen.getByText("Message de vigilance.")).toBeInTheDocument();
    expect(screen.getByText("Description de l'étape.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Documentation/ })).toHaveAttribute(
      "href",
      "/fr/documentation",
    );
  });

  it("décrit le schéma réseau comme conceptuel", () => {
    render(<NetworkDiagram locale={locale} />);
    expect(screen.getByRole("img", { name: /réseau pair-à-pair/i })).toBeInTheDocument();
    expect(
      screen.getByText(/ne représente pas la topologie Mainnet réelle/),
    ).toBeInTheDocument();
  });
});
