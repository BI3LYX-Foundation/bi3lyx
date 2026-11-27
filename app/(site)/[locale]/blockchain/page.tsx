import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { Callout } from "@/components/Callout";
import { Icon } from "@/components/Icon";
import { NetworkDiagram } from "@/components/NetworkDiagram";
import { PageHero, SectionHeading } from "@/components/PageHero";
import { StatusPill } from "@/components/StatusPill";
import { tx } from "@/lib/i18n/messages";
import { localizedMetadata } from "@/lib/i18n/metadata";
import { isLocale, type Locale } from "@/lib/i18n/routing";

type PageProps = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  return localizedMetadata(
    localeParam,
    "/blockchain",
    tx(localeParam, "Blockchain"),
    tx(localeParam, "Comprendre la blockchain BI3LYX : principes généraux, architecture pair-à-pair, blocs et transactions. Aucune caractéristique non confirmée n'est publiée."),
  );
}

const GENERAL_PRINCIPLES = [
  {
    icon: "block" as const,
    title: "Des blocs chaînés",
    text: "Un bloc regroupe des transactions et référence le bloc précédent. Cette continuité permet de vérifier l'historique et de détecter les altérations.",
  },
  {
    icon: "transaction" as const,
    title: "Des transactions publiques",
    text: "Une transaction décrit un mouvement de valeur. Une fois incluse dans un bloc validé, elle devient consultable publiquement par les participants au réseau.",
  },
  {
    icon: "network" as const,
    title: "Une validation distribuée",
    text: "Les nœuds appliquent les règles du réseau et propagent les données valides. Aucun serveur central n'est requis pour maintenir une copie de l'historique.",
  },
];

const BI3_CHARACTERISTICS = [
  { label: "Nom", value: "BI3", status: "Publié" },
  { label: "Symbole", value: "BI3", status: "Publié" },
  { label: "Type", value: "Native currency of the independent BI3LYX blockchain", status: "Publié" },
  {
    label: "Mécanisme de consensus",
    value: "Proof of Work (PoW); SHA-256d; Mainnet ASERT (172,800-second half-life; anchor height 21)",
    status: "Publié",
  },
  { label: "Algorithme de hachage", value: "Double SHA-256 (SHA-256d)", status: "Publié" },
  {
    label: "Offre maximale",
    value: "No fixed cap constant; theoretical spendable subsidy ceiling ≈20,999,949.9769 BI3, excluding the unspendable 50 BI3 genesis reward",
    status: "Publié",
  },
  { label: "Décimales", value: "8 (1 BI3 = 100,000,000 base units)", status: "Publié" },
  { label: "Temps de bloc cible", value: "600 seconds (10 minutes)", status: "Publié" },
  {
    label: "Règles de frais",
    value: "50 BI3 initial subsidy; halves every 210,000 blocks. Coinbase ≤ subsidy + fees; 100-block coinbase maturity.",
    status: "Publié",
  },
  {
    label: "Mainnet parameters",
    value: "P2P 19333; RPC 19332 (loopback only); magic b3 13 59 a7; address HRP bi3; seed seed.bi3lyx.com",
    status: "Publié",
  },
  {
    label: "Testnet parameters",
    value: "P2P 29333; RPC 29332; magic b3 13 59 a8; address HRP tbi3; no default DNS seed",
    status: "Publié",
  },
  { label: "Besoins matériels d'un nœud", value: "Not established by validated production tests", status: "En préparation" },
];

const BLOCK_LIFECYCLE = [
  {
    step: "01",
    title: "Émission",
    text: "Une transaction est construite et signée localement par le wallet de l'utilisateur.",
  },
  {
    step: "02",
    title: "Propagation",
    text: "Elle est transmise aux nœuds connectés, qui la relaient selon les règles du réseau.",
  },
  {
    step: "03",
    title: "Inclusion",
    text: "Après validation, elle est intégrée à un bloc selon le mécanisme propre à BI3LYX.",
  },
  {
    step: "04",
    title: "Confirmation",
    text: "A transaction in an accepted block becomes part of the chain. No separate confirmation threshold for particular use cases is prescribed here.",
  },
];

export default async function BlockchainPage({ params }: PageProps) {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale: Locale = localeParam;
  const t = (source: string) => tx(locale, source);

  return (
    <>
      <PageHero
        locale={locale}
        eyebrow="Blockchain"
        title={
          <>
            {t("Une infrastructure")} <span className="accent">{t("documentée")}</span>, {t("pas surestimée.")}
          </>
        }
        lead={t("Cette page présente les principes généraux d'une blockchain et l'état de publication des informations techniques de BI3LYX. Aucune caractéristique non confirmée n'y est présentée comme définitive.")}
        status={{ tone: "live", label: t("Parameters verified against Core source") }}
      >
        <Link href="/documentation/fonctionnement-reseau" className="btn btn-brand">
          {t("Lire le guide du réseau")}
          <Icon name="arrow" size={17} />
        </Link>
        <Link href="/documentation/installation-noeud" className="btn btn-outline-ink">
          {t("Cadre d'installation d'un nœud")}
        </Link>
      </PageHero>

      <section className="section">
        <div className="container">
          <SectionHeading
            eyebrow={t("Notions générales")}
            title={t("Ce qu'est une blockchain, sans raccourci.")}
            lead={t("These general principles are followed by Mainnet-specific consensus and network parameters verified from the current Core source.")}
          />
          <div className="card-grid card-grid--3">
            {GENERAL_PRINCIPLES.map((item) => (
              <article className="info-card" key={item.title}>
                <span className="icon-tile">
                  <Icon name={item.icon} size={22} />
                </span>
                <h3>{t(item.title)}</h3>
                <p>{t(item.text)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section--tint">
        <div className="container">
          <div className="split-layout split-layout--wide-visual">
            <div className="split-layout__intro">
              <p className="eyebrow">{t("Architecture du réseau")}</p>
              <h2 className="section-title">{t("Un réseau de pairs, sans point central.")}</h2>
              <p className="section-lead">
                {t("Les nœuds se connectent entre eux, échangent les transactions et propagent les blocs. Chaque participant peut vérifier localement les données qu'il reçoit.")}
              </p>
              <ul className="list-check">
                <li>{t("Découverte des pairs et maintien des connexions.")}</li>
                <li>{t("Diffusion des transactions aux nœuds voisins.")}</li>
                <li>{t("Propagation des blocs après application des règles locales.")}</li>
              </ul>
              <Callout tone="info" title={t("Verified network parameters")}>
                {t("Mainnet P2P uses port 19333 and the seed seed.bi3lyx.com; Testnet P2P uses port 29333 and has no default DNS seeds. RPC defaults are loopback-only; a recommended peer count has not been validated.")}
              </Callout>
            </div>
            <NetworkDiagram locale={locale} />
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <SectionHeading
            eyebrow={t("Consensus")}
            title={t("Consensus vérifié dans le code Core")}
            lead={t("BI3LYX Mainnet uses proof of work. The current Core source defines SHA-256d block hashes and ASERT difficulty adjustment; the parameters below are read from that source.")}
          />
          <div className="pending-grid">
            <article className="pending-card">
              <StatusPill tone="live">{t("Verified in Core source")}</StatusPill>
              <h3>{t("Mécanisme retenu")}</h3>
              <p>
                {t("Mainnet block headers use proof of work with double SHA-256 hashes. Testnet has separate parameters and is not reported as live here.")}
              </p>
            </article>
            <article className="pending-card">
              <StatusPill tone="live">{t("Verified in Core source")}</StatusPill>
              <h3>{t("Règles de validation")}</h3>
              <p>
                {t("Core validates proof of work, transaction scripts and inputs, coinbase limits, and UTXO rules. Coinbase outputs mature after 100 blocks; this is not a general payment-confirmation policy.")}
              </p>
            </article>
            <article className="pending-card">
              <StatusPill tone="pending">{t("Documentation to complete")}</StatusPill>
              <h3>{t("Évolution du protocole")}</h3>
              <p>
                {t("A public protocol-upgrade and governance process has not been verified in the reviewed source and is not specified here.")}
              </p>
            </article>
          </div>

          <div className="notice-bar">
            <Icon name="clock" size={20} />
            <p>
              <strong>{t("Aucune donnée de consensus n'est simulée sur ce site.")}</strong>{" "}
              {t("The Mainnet explorer now displays current blocks and transactions through a strictly read-only endpoint. Address histories and balances are not available without an address index.")}
            </p>
            <Link href="/explorer" className="text-link">
              {t("Voir l'explorateur")}
              <Icon name="arrow" size={16} />
            </Link>
          </div>
        </div>
      </section>

      <section className="section section--tint">
        <div className="container">
          <SectionHeading
            eyebrow={t("Blocs et transactions")}
            title={t("Le cycle général d'une transaction.")}
            lead={t("This generic transaction lifecycle does not replace BI3LYX-specific block validation and emission rules documented above.")}
          />
          <ol className="timeline">
            {BLOCK_LIFECYCLE.map((item) => (
              <li className="timeline__item" key={item.step}>
                <span className="timeline__step">{item.step}</span>
                <div>
                  <h3>{t(item.title)}</h3>
                  <p>{t(item.text)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section" id="bi3">
        <div className="container">
          <SectionHeading
            eyebrow={t("Caractéristiques BI3")}
            title={t("Ce qui est publié. Ce qui reste à publier.")}
            lead={t("Un tableau unique pour éviter les ambiguïtés. Les éléments marqués « en préparation » ne doivent pas être utilisés pour prendre une décision technique ou financière.")}
          />

          <div
            className="spec-table-wrap"
            role="region"
            aria-label={t("Tableau des caractéristiques de BI3")}
            tabIndex={0}
          >
            <table className="spec-table">
              <caption className="visually-hidden">
                {t("État de publication des caractéristiques de BI3")}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{t("Caractéristique")}</th>
                  <th scope="col">{t("Valeur")}</th>
                  <th scope="col">{t("État")}</th>
                </tr>
              </thead>
              <tbody>
                {BI3_CHARACTERISTICS.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{t(row.label)}</th>
                    <td>{t(row.value)}</td>
                    <td>
                      <StatusPill tone={row.status === "Publié" ? "live" : "pending"}>
                        {t(row.status)}
                      </StatusPill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Callout tone="warning" title={t("Aucune anticipation sur les caractéristiques")}>
            {t("Les informations manquantes ne doivent pas être déduites de rumeurs, de captures d'écran ou de documents non officiels. Seules les publications de ce site et de la documentation technique validée font référence.")}
          </Callout>

          <div className="inline-links">
            <Link href="/documentation/presentation-bi3lyx" className="link-list__item">
              <span>
                <span className="link-list__label">{t("Présentation de BI3LYX")}</span>
                <span className="link-list__description">
                  {t("Périmètre du projet et engagements de publication.")}
                </span>
              </span>
              <Icon name="arrow" size={18} />
            </Link>
            <Link href="/reseau" className="link-list__item">
              <span>
                <span className="link-list__label">{t("État du réseau")}</span>
                <span className="link-list__description">
                  {t("Statistiques publiques et disponibilité de l'API.")}
                </span>
              </span>
              <Icon name="arrow" size={18} />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
