import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { Callout } from "@/components/Callout";
import { Icon } from "@/components/Icon";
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
    "/wallet",
    tx(localeParam, "Wallet"),
    tx(localeParam, "Version release 1.0.0 du wallet BI3LYX disponible pour Debian 13 amd64."),
  );
}

const SECURITY_PRINCIPLES = [
  {
    icon: "key" as const,
    title: "Conservation locale",
    text: "Les clés privées sont prévues pour rester sur l'appareil de l'utilisateur. Aucun serveur du site ne les héberge.",
  },
  {
    icon: "shield" as const,
    title: "Phrase de récupération",
    text: "The published Core Qt package does not support 24-word BIP39 recovery. The separate light-wallet code is experimental and is not for Mainnet funds.",
  },
  {
    icon: "file" as const,
    title: "Binaires vérifiables",
    text: "Tout futur binaire sera accompagné d'empreintes et d'une signature vérifiables avant publication.",
  },
];

const PLATFORMS: Array<{
  id: string;
  name: string;
  icon: "linux" | "windows" | "android";
  format: string;
  note: string;
  version?: string;
  downloadUrl?: string;
}> = [
  {
    id: "linux",
    name: "Linux",
    icon: "linux" as const,
    format: "Paquet Debian · 64 bits",
    note: "Version release 1.0.0. Vérifiez l'empreinte SHA-256 et la signature OpenPGP avant installation.",
    version: "1.0.0",
    downloadUrl: "/downloads/bi3lyx-wallet-1.0.0-amd64.deb",
  },
  {
    id: "windows",
    name: "Windows",
    icon: "windows" as const,
    format: "Installateur en cours de validation",
    note: "La procédure d'installation et de vérification sera publiée avant l'ouverture du téléchargement.",
  },
  {
    id: "android",
    name: "Android",
    icon: "android" as const,
    format: "Canal de distribution à annoncer",
    note: "N'installez aucune application se présentant comme officielle avant l'annonce du canal validé.",
  },
];

export default async function WalletPage({ params }: PageProps) {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale: Locale = localeParam;
  const t = (source: string) => tx(locale, source);

  return (
    <>
      <PageHero
        locale={locale}
        eyebrow="Wallet"
        title={
          <>
            {t("Vos clés,")} <span className="accent">{t("votre appareil")}</span>, {t("votre responsabilité.")}
          </>
        }
        lead={t("Version release 1.0.0 du wallet BI3LYX disponible pour Debian 13 amd64.")}
        status={{ tone: "live", label: t("Version release disponible") }}
      >
        <Link href="/telechargements" className="btn btn-brand">
          {t("Voir l'état des téléchargements")}
          <Icon name="arrow" size={17} />
        </Link>
        <Link href="/documentation/utilisation-wallet" className="btn btn-outline-ink">
          {t("Lire le guide du wallet")}
        </Link>
      </PageHero>

      <section className="section section--compact-top section--tint">
        <div className="container">
          <div className="alert-banner" role="status">
            <span className="alert-banner__icon">
              <Icon name="check" size={20} />
            </span>
            <div>
              <strong>{t("Wallet Debian 13 disponible en version release 1.0.0")}</strong>
              <p>
                {t("Téléchargez le wallet BI3LYX Core Qt pour Debian 13 amd64. Vérifiez l'empreinte SHA-256 et la signature OpenPGP avant installation.")}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="section section--compact-top">
        <div className="container">
          <SectionHeading
            eyebrow={t("Sécurité")}
            title={t("Trois principes non négociables.")}
            lead={t("La sécurité d'un portefeuille repose d'abord sur la confidentialité des clés et la vérification des logiciels.")}
          />
          <div className="card-grid card-grid--3">
            {SECURITY_PRINCIPLES.map((item) => (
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
          <SectionHeading
            eyebrow={t("Plateformes")}
            title={t("Linux, Windows et Android.")}
            lead={t("Wallet Debian 13 disponible en version release. Windows et Android restent en validation.")}
            action={{ href: "/telechargements", label: t("Toutes les catégories") }}
          />
          <div className="platform-grid">
            {PLATFORMS.map((platform) => (
              <article className="platform-card" key={platform.id}>
                <div className="platform-card__header">
                  <span className="platform-card__icon">
                    <Icon name={platform.icon} size={26} />
                  </span>
                  <StatusPill tone={platform.downloadUrl ? "live" : "pending"}>
                    {t(platform.downloadUrl ? "Version release disponible" : platform.id === "linux" ? "Téléchargement suspendu" : "En validation")}
                  </StatusPill>
                </div>
                <h3>{platform.name}</h3>
                <p className="platform-card__format">{t(platform.format)}</p>
                <p className="platform-card__note">{t(platform.note)}</p>
                <div className="platform-card__footer">
                  <span className="platform-card__version">
                    {t("Version")} · {platform.version ?? "—"}
                  </span>
                  {platform.downloadUrl ? (
                    <a className="btn btn-brand btn-sm" href={platform.downloadUrl} download>
                      <Icon name="download" size={16} />
                      {t("Télécharger")}
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-disabled btn-sm"
                      disabled
                      aria-label={platform.id === "linux"
                        ? t("Téléchargement suspendu")
                        : t("Bientôt disponible — téléchargement {platform} indisponible jusqu'à validation").replace("{platform}", t(platform.name))}
                    >
                      <Icon name="download" size={16} />
                      {t(platform.id === "linux" ? "Indisponible" : "Bientôt disponible")}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="split-layout split-layout--wide-visual">
            <div className="split-layout__intro">
              <p className="eyebrow">{t("Sauvegarde et récupération")}</p>
              <h2 className="section-title">
              {t("La récupération BIP39 en 24 mots n'est pas disponible.")}
              </h2>
              <p className="section-lead">
                {t("Le paquet Core Qt publié ne prend pas en charge la récupération BIP39 en 24 mots. Le wallet léger séparé reste expérimental et ne doit pas servir à recevoir ou conserver des fonds Mainnet.")}
              </p>
            </div>
            <div>
              <Callout tone="warning" title={t("Récupération non disponible dans la préversion")}>
                {t("Aucune procédure de récupération BIP39 vérifiée pour le paquet publié n'est disponible. N'utilisez pas une phrase ou un outil tiers pour un wallet contenant des fonds.")}
              </Callout>
              <Callout tone="info" title={t("Avant d'utiliser un wallet avec des fonds")}>
                {t("Identifiez et vérifiez sa méthode de sauvegarde locale. Ne désinstallez pas le wallet et ne supprimez pas ses données sans une sauvegarde testée.")}
              </Callout>
            </div>
          </div>
        </div>
      </section>

      <section className="section section--tight">
        <div className="container">
          <div className="dark-panel">
            <div className="dark-panel__intro">
              <StatusPill tone="live">{t("Garde-fous")}</StatusPill>
              <h2>{t("Ce que ce site ne fera jamais.")}</h2>
              <p>
                {t("Cette page est une vitrine, pas un portefeuille. Les limites sont volontaires et font partie de l'architecture.")}
              </p>
            </div>
            <ul className="never-list">
              <li>
                <Icon name="close" size={17} />
                {t("Demander votre clé privée ou votre phrase de récupération.")}
              </li>
              <li>
                <Icon name="close" size={17} />
                {t("Signer une transaction à votre place.")}
              </li>
              <li>
                <Icon name="close" size={17} />
                {t("Héberger un wallet connecté à vos fonds.")}
              </li>
              <li>
                <Icon name="close" size={17} />
                {t("Publier un binaire sans procédure de vérification.")}
              </li>
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}
