import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { Callout } from "@/components/Callout";
import { Icon } from "@/components/Icon";
import { NetworkLiveMetrics } from "@/components/NetworkLiveMetrics";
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
    "/reseau",
    tx(localeParam, "Réseau"),
    tx(localeParam, "Comprendre le réseau pair-à-pair BI3LYX, le rôle des nœuds et les informations publiques. Aucune statistique réseau n'est inventée."),
  );
}

const NETWORK_CONCEPTS = [
  {
    icon: "network" as const,
    title: "Des nœuds interconnectés",
    text: "Les participants se connectent entre eux et échangent des messages. Aucun serveur central n'est nécessaire au fonctionnement du réseau.",
  },
  {
    icon: "globe" as const,
    title: "Une propagation continue",
    text: "Les transactions et les blocs circulent de pair en pair. Chaque nœud applique les règles qu'il connaît avant de relayer une donnée.",
  },
  {
    icon: "shield" as const,
    title: "Une vérification locale",
    text: "Un nœud ne fait pas confiance à son voisin : il vérifie les données reçues selon les règles du protocole.",
  },
];

const NODE_STEPS = [
  {
    step: "01",
    title: "Préparer une machine dédiée",
    text: "Serveur Linux 64 bits, compte non privilégié, sauvegardes et accès administrateur maîtrisé.",
  },
  {
    step: "02",
    title: "Vérifier le binaire",
    text: "Comparer l'empreinte SHA-256 et la signature avec celles publiées sur la page Téléchargements.",
  },
  {
    step: "03",
    title: "Configurer et démarrer",
    text: "Mainnet P2P uses port 19333 and Testnet P2P uses 29333. Keep RPC loopback-only; complete installation options remain tied to the signed package instructions.",
  },
  {
    step: "04",
    title: "Superviser sans exposer",
    text: "Surveiller les journaux et l'espace disque. Le RPC du nœud ne doit jamais être public.",
  },
];

const NETWORK_INFORMATION = [
  { label: "Hauteur de chaîne", state: "Explorer connected", detail: "Read live from Core through the public read-only API." },
  { label: "Nombre de pairs", state: "Explorer connected", detail: "Read live from Core; not an estimate of all network nodes." },
  { label: "Version du protocole", state: "Not exposed by public API", detail: "The public API does not expose a P2P protocol version." },
  { label: "Ports par défaut", state: "Verified in Core source", detail: "Mainnet P2P 19333; Testnet P2P 29333. RPC stays loopback-only." },
  { label: "Besoins matériels", state: "Not established by validated production tests", detail: "No minimum CPU, memory, storage, or bandwidth has been validated." },
  { label: "Explorateur public", state: "Read-only endpoint", detail: "Live Mainnet connectivity is displayed on the explorer page." },
];

export default async function NetworkPage({ params }: PageProps) {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale: Locale = localeParam;
  const t = (source: string) => tx(locale, source);

  return (
    <>
      <PageHero
        locale={locale}
        eyebrow="Réseau"
        title={
          <>
            {t("Un réseau")} <span className="accent">{t("pair-à-pair")}</span>, {t("sans statistiques décoratives.")}
          </>
        }
        lead={t("Cette page explique le rôle des nœuds et l'état des informations publiques du réseau BI3LYX. Aucune hauteur, aucun pair et aucune statistique ne sont simulés.")}
        status={{ tone: "neutral", label: t("Read-only Core RPC") }}
      >
        <Link href="/documentation/fonctionnement-reseau" className="btn btn-brand">
          {t("Guide du réseau")}
          <Icon name="arrow" size={17} />
        </Link>
        <Link href="/documentation/installation-noeud" className="btn btn-outline-ink">
          {t("Exploiter un nœud")}
        </Link>
      </PageHero>

      <section className="section section--compact-top">
        <div className="container">
          <div className="network-dashboard">
            <NetworkLiveMetrics locale={locale} />

            <p className="network-dashboard__note">
              <Icon name="alert" size={16} />
              {t("Height, best block, peer count and difficulty are read from Core. They do not represent an independently measured count of all network participants.")}
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <SectionHeading
            eyebrow={t("Principes généraux")}
            title={t("Comment fonctionne un réseau de pairs.")}
            lead={t("The Core source defines the Mainnet and Testnet network identifiers and default ports below; recommended peer counts and hardware requirements remain unvalidated.")}
          />
          <div className="card-grid card-grid--3">
            {NETWORK_CONCEPTS.map((concept) => (
              <article className="info-card" key={concept.title}>
                <span className="icon-tile">
                  <Icon name={concept.icon} size={22} />
                </span>
                <h3>{t(concept.title)}</h3>
                <p>{t(concept.text)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section--tint">
        <div className="container">
          <div className="split-layout split-layout--wide-visual">
            <div className="split-layout__intro">
              <p className="eyebrow">{t("Exploiter un nœud")}</p>
              <h2 className="section-title">{t("Quatre étapes, aucune improvisation.")}</h2>
              <p className="section-lead">
                {t("A public node serves the network but must never expose wallet secrets. Use the signed Debian package instructions; the public source-code release and full build guide are not available here.")}
              </p>
              <Callout tone="pending" title={t("Hardware requirements are not validated")}>
                {t("No minimum CPU, memory, storage, or bandwidth recommendation is claimed. Do not expose RPC publicly or rely on unofficial binaries.")}
              </Callout>
              <Link href="/documentation/installation-noeud" className="text-link">
                {t("Lire le cadre d'installation")}
                <Icon name="arrow" size={17} />
              </Link>
            </div>

            <ol className="step-cards">
              {NODE_STEPS.map((item) => (
                <li className="step-card" key={item.step}>
                  <span className="step-card__number">{item.step}</span>
                  <div>
                    <h3>{t(item.title)}</h3>
                    <p>{t(item.text)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <SectionHeading
            eyebrow={t("Informations publiques")}
            title={t("Verified values and remaining limits")}
            lead={t("Chaque information dispose d'un état explicite. Une absence de donnée n'est jamais remplacée par une estimation.")}
            action={{ href: "/telechargements", label: t("Téléchargements") }}
          />
          <div
            className="spec-table-wrap"
            role="region"
            aria-label={t("Tableau des informations publiques du réseau")}
            tabIndex={0}
          >
            <table className="spec-table">
              <caption className="visually-hidden">
                {t("Disponibilité des informations publiques du réseau BI3LYX")}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{t("Information")}</th>
                  <th scope="col">{t("État")}</th>
                  <th scope="col">{t("Condition de publication")}</th>
                </tr>
              </thead>
              <tbody>
                {NETWORK_INFORMATION.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{t(row.label)}</th>
                    <td>
                      <StatusPill
                        tone={
                          row.state === "Read-only endpoint" ||
                          row.state === "Explorer connected" ||
                          row.state === "Verified in Core source"
                            ? "live"
                            : row.state === "En préparation" ||
                              row.state === "Non disponible" ||
                              row.state === "Not exposed by public API" ||
                              row.state === "Not established by validated production tests"
                            ? "pending"
                            : "neutral"
                        }
                      >
                        {t(row.state)}
                      </StatusPill>
                    </td>
                    <td>{t(row.detail)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="two-col-text">
            <div>
              <h3>{t("Le site reste disponible")}</h3>
              <p>
                {t("La consultation du site ne dépend pas des nœuds BI3LYX. Si le réseau est indisponible, les pages de présentation, la documentation et les annonces restent accessibles.")}
              </p>
            </div>
            <div>
              <h3>{t("Aucune donnée privée")}</h3>
              <p>
                {t("Les statistiques publiques ne doivent jamais révéler l'adresse IP d'un opérateur, une clé privée, une phrase de récupération ou l'identité d'un wallet.")}
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
