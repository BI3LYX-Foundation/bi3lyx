import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { Callout } from "@/components/Callout";
import { Icon } from "@/components/Icon";
import { PageHero } from "@/components/PageHero";
import { StatusPill } from "@/components/StatusPill";
import {
  DOWNLOAD_CATEGORIES,
  DOWNLOAD_STATUS_LABEL,
} from "@/lib/downloads";
import { tx } from "@/lib/i18n/messages";
import { localizedMetadata } from "@/lib/i18n/metadata";
import { isLocale, type Locale } from "@/lib/i18n/routing";

type PageProps = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  return localizedMetadata(
    localeParam,
    "/telechargements",
    tx(localeParam, "Téléchargements"),
    tx(localeParam, "The signed BI3LYX wallet release 1.0.0 and the signed Debian miner preview are available for Debian 13 amd64; Windows and Android remain under validation."),
  );
}

const VERIFICATION_STEPS = [
  {
    icon: "file" as const,
    title: "Empreinte SHA-256",
    text: "Téléchargez SHA256SUMS et comparez les empreintes des paquets avant installation.",
  },
  {
    icon: "shield" as const,
    title: "Signature détachée",
    text: "Vérifiez SHA256SUMS.asc avec la clé publique BI3LYX publiée ici; la signature OpenPGP porte sur le manifeste SHA256SUMS.",
  },
  {
    icon: "news" as const,
    title: "Annonce associée",
    text: "Chaque version devra être annoncée avec son numéro, ses correctifs et sa procédure de mise à jour.",
  },
];

export default async function DownloadsPage({ params }: PageProps) {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale: Locale = localeParam;
  const t = (source: string) => tx(locale, source);

  return (
    <>
      <PageHero
        locale={locale}
        eyebrow="Téléchargements"
        title={
          <>
            {t("Wallet et mineur Debian disponibles")} <span className="accent">{t("en version signée")}</span>.
          </>
        }
        lead={t("The signed BI3LYX wallet release 1.0.0 and the signed Debian miner preview are available for Debian 13 amd64; Windows and Android remain under validation.")}
        status={{ tone: "live", label: t("2 paquets Debian disponibles") }}
      >
        <Link href="/documentation/installation-noeud" className="btn btn-brand">
          {t("Préparer un nœud")}
          <Icon name="arrow" size={17} />
        </Link>
        <Link href="/documentation/utilisation-wallet" className="btn btn-outline-ink">
          {t("Guide du wallet")}
        </Link>
      </PageHero>

      <section className="section section--compact-top">
        <div className="container">
          <div className="alert-banner" role="status">
            <span className="alert-banner__icon">
              <Icon name="check" size={20} />
            </span>
            <div>
              <strong>{t("Wallet release 1.0.0 disponible")}</strong>
              <p>
                {t("Le paquet du mineur reste disponible. Il nécessite un nœud Core local déjà installé et synchronisé.")}
              </p>
            </div>
          </div>

          <div className="verification-grid">
            {VERIFICATION_STEPS.map((step, index) => (
              <article className="verification-card" key={step.title}>
                <span className="verification-card__index">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <Icon name={step.icon} size={22} />
                <h2>{t(step.title)}</h2>
                <p>{t(step.text)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section--compact-top">
        <div className="container">
          <div className="downloads-heading">
            <div>
              <p className="eyebrow">{t("Catalogue officiel")}</p>
              <h2 className="section-title">{t("Catégories et état de publication.")}</h2>
              <p className="section-lead">
                {t("Le wallet release 1.0.0 et le mineur preview sont disponibles pour Debian 13 amd64. Windows et Android restent en validation.")}
              </p>
            </div>
            <StatusPill tone="live">{t("2 paquets Debian disponibles")}</StatusPill>
          </div>

          <div className="download-categories">
            {DOWNLOAD_CATEGORIES.map((category) => (
              <section className="download-category" key={category.id} aria-labelledby={`cat-${category.id}`}>
                <div className="download-category__header">
                  <span className="icon-tile">
                    <Icon name={category.icon} size={22} />
                  </span>
                  <div>
                    <h3 id={`cat-${category.id}`}>{t(category.title)}</h3>
                    <p>{t(category.description)}</p>
                  </div>
                </div>

                <div className="download-rows">
                  {category.items.map((item) => {
                    const detailId = `download-${item.id}-detail`;
                    return (
                      <div className="download-row" key={item.id}>
                        <span className="download-row__icon">
                          <Icon name={item.icon} size={20} />
                        </span>
                        <div className="download-row__info">
                          <p className="download-row__name">{t(item.name)}</p>
                          <p className="download-row__format">{t(item.format)}</p>
                          <p className="download-row__detail" id={detailId}>
                            {t(item.detail)}
                          </p>
                        </div>
                        <div className="download-row__meta">
                          <span className="download-row__version">
                            {t("Version")} · {item.version ?? "—"}
                          </span>
                          <StatusPill
                            tone={item.status === "available" ? "live" : item.status === "validation" ? "pending" : "neutral"}
                          >
                            {t(item.statusLabel ?? DOWNLOAD_STATUS_LABEL[item.status])}
                          </StatusPill>
                        </div>
                        {item.status === "available" && item.downloadUrl ? (
                          <a
                            className="btn btn-brand btn-sm download-row__button"
                            href={item.downloadUrl}
                            download
                            aria-describedby={detailId}
                          >
                            <Icon name="download" size={16} />
                            {t("Télécharger")}
                          </a>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-disabled btn-sm download-row__button"
                            disabled
                            aria-describedby={detailId}
                          >
                            <Icon name="download" size={16} />
                            {t("Indisponible")}
                          </button>
                        )}
                        {item.status === "available" && (
                          <div className="download-row__verification">
                            <a href="/downloads/SHA256SUMS" download>{t("Manifeste SHA-256")}</a>
                            {" · "}
                            <a href="/downloads/SHA256SUMS.asc" download>{t("Signature OpenPGP")}</a>
                            {" · "}
                            <a href="/downloads/bi3lyx-signing-public-2026.asc" download>{t("Clé publique BI3LYX")}</a>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </div>
      </section>

      <section className="section section--tint" id="miner-install">
        <div className="container">
          <div className="split-layout">
            <div className="split-layout__intro">
              <p className="eyebrow">{t("Miner setup and safety")}</p>
              <h2 className="section-title">{t("Open solo CPU mining is permitted for users with a synced local Core node and a public BI3 Mainnet address. Mining starts manually, has no pool, and does not guarantee a reward.")}</h2>
              <p className="section-lead">
                {t("The miner is a signed Debian preview package, not a stable release. Verify both the detached signature and package checksums before installing.")}
              </p>
              <p>{t("Le paquet du mineur reste disponible. Il nécessite un nœud Core local déjà installé et synchronisé.")}</p>
              <pre className="command-block"><code>{`cd ~/Downloads
gpg --import bi3lyx-signing-public-2026.asc
gpg --verify SHA256SUMS.asc SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
sudo apt install ./bi3lyx-miner_0.1.0~preview2_amd64.deb`}</code></pre>
              <p>{t("Core must be running locally and fully synced. The miner reads the automatically generated .cookie from the same datadir for local RPC authentication; never copy or publish that cookie or expose RPC publicly.")}</p>
              <p>{t("Without --datadir, the miner uses ~/.bi3lyx. If Core uses another data directory, pass the same directory with --datadir. Choose one or two threads; the miner caps use at two. Press Ctrl+C to stop.")}</p>
              <p>{t("Replace bi3... in the examples with your own valid public BI3 Mainnet address.")}</p>
              <pre className="command-block"><code>{`bi3lyx-miner --address 'bi3...' --threads 1
bi3lyx-miner --address 'bi3...' --datadir "$HOME/.bi3lyx-mainnet" --threads 2`}</code></pre>
              <Callout tone="warning" title={t("No wallet secret required")}>
                {t("The miner needs only your public BI3 payout address. It never needs a wallet private key, seed/recovery phrase or wallet backup. --bootstrap-once is not for normal mining and must never be used after block 1 is active.")}
              </Callout>
            </div>
            <div className="release-panel">
              <div className="release-panel__header">
                <span className="mono">{t("Package verification")}</span>
                <StatusPill tone="live">{t("Signed release")}</StatusPill>
              </div>
              <div className="release-panel__body">
                <p>{t("A valid OpenPGP signature on the checksum manifest confirms the published checksums. Stop if either signature or checksum verification fails.")}</p>
                <ul className="list-check">
                  <li><a href="/downloads/SHA256SUMS" download>{t("SHA256SUMS")}</a></li>
                  <li><a href="/downloads/SHA256SUMS.asc" download>{t("Detached OpenPGP signature")}</a></li>
                  <li><a href="/downloads/bi3lyx-signing-public-2026.asc" download>{t("BI3LYX public signing key")}</a></li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section section--tint">
        <div className="container">
          <div className="split-layout">
            <div className="split-layout__intro">
              <p className="eyebrow">{t("Sécurité des téléchargements")}</p>
              <h2 className="section-title">
                {t("La source compte autant que le fichier.")}
              </h2>
              <p className="section-lead">
                {t("Published releases and previews are signed. Verify the manifest and package checksums before installation.")}
              </p>
              <ul className="list-check">
                <li>{t("Uniquement les fichiers publiés sur cette page.")}</li>
                <li>{t("Comparer l'empreinte publiée, puis vérifier la signature.")}</li>
                <li>{t("Conserver l'archive d'origine pour toute vérification ultérieure.")}</li>
                <li>{t("Ne jamais installer un wallet depuis un lien reçu par message.")}</li>
              </ul>
              <Callout tone="warning" title={t("Aucun miroir communautaire validé")}>
                {t("Aucun dépôt, paquet ou miroir tiers n'est officiellement reconnu à ce stade. Une telle reconnaissance sera annoncée explicitement.")}
              </Callout>
            </div>

            <div className="release-panel">
              <div className="release-panel__header">
                <span className="mono">{t("RELEASE CHANNEL")}</span>
                <StatusPill tone="live">{t("Release et préversion signées")}</StatusPill>
              </div>
              <div className="release-panel__body">
                <p className="release-panel__big">1</p>
                <p className="release-panel__label">
                  {t("version publiée")}
                  <br />
                  {t("sur le site officiel")}
                </p>
                <dl>
                  <div>
                    <dt>{t("Dernière version stable")}</dt>
                    <dd>{t("1.0.0")}</dd>
                  </div>
                  <div>
                    <dt>{t("Empreintes publiées")}</dt>
                    <dd><a href="/downloads/SHA256SUMS" download>{t("SHA256SUMS")}</a></dd>
                  </div>
                  <div>
                    <dt>{t("Canal de validation")}</dt>
                    <dd><a href="/downloads/SHA256SUMS.asc" download>{t("Signature OpenPGP")}</a></dd>
                  </div>
                </dl>
              </div>
              <p className="release-panel__footer">
                <Icon name="clock" size={16} />
                {t("Wallet release 1.0.0 and miner preview are signed; verify checksums before installation.")}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="section section--tight">
        <div className="container">
          <div className="ending-cta">
            <div>
              <p className="eyebrow">{t("Wallet et mineur Debian disponibles")}</p>
              <h2>{t("Préparez votre environnement et vos sauvegardes.")}</h2>
              <p>
                {t("La documentation décrit les prérequis, les principes de sécurité et les procédures prévues. Elle indique clairement les étapes qui ne sont pas encore disponibles.")}
              </p>
            </div>
            <div className="ending-cta__actions">
              <Link href="/documentation" className="btn btn-brand">
                {t("Lire la documentation")}
                <Icon name="arrow" size={17} />
              </Link>
              <Link href="/actualites" className="text-link">
                {t("Suivre les annonces")}
                <Icon name="arrow" size={16} />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
