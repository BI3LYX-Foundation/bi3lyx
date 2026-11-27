import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { HomeActionArt, HomeProductShowcase } from "@/components/HomeArtwork";
import { Icon } from "@/components/Icon";
import { NewsCard } from "@/components/NewsCard";
import { NetworkLiveMetrics } from "@/components/NetworkLiveMetrics";
import { SectionHeading } from "@/components/PageHero";
import { StatusPill } from "@/components/StatusPill";
import { tx } from "@/lib/i18n/messages";
import { localizedMetadata } from "@/lib/i18n/metadata";
import { isLocale, type Locale } from "@/lib/i18n/routing";
import { getLatestNews } from "@/lib/news";

type PageProps = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  return localizedMetadata(
    localeParam,
    "/",
    tx(localeParam, "Site officiel de l'écosystème BI3"),
    tx(
      localeParam,
      "Découvrez BI3LYX : la monnaie BI3, sa blockchain, le wallet officiel, l'explorateur public et la documentation. Un site indépendant du réseau, sans donnée simulée.",
    ),
  );
}

const PILLARS = [
  {
    icon: "cube" as const,
    label: "Monnaie",
    title: "BI3, la monnaie native",
    text: "BI3 is the native coin of the independent BI3LYX Mainnet, initially distributed through proof-of-work mining.",
    status: "Principes publiés",
    tone: "neutral" as const,
    href: "/blockchain#bi3",
    link: "Comprendre BI3",
  },
  {
    icon: "layers" as const,
    label: "Blockchain",
    title: "Une blockchain indépendante, Mainnet actif",
    text: "The live Mainnet uses proof of work. Consensus and network parameters on this site are derived from the current Core source.",
    status: "Consensus documenté",
    tone: "neutral" as const,
    href: "/blockchain",
    link: "Explorer la blockchain",
  },
  {
    icon: "wallet" as const,
    label: "Wallet",
    title: "Vos clés restent locales",
    text: "Version release 1.0.0 du wallet disponible pour Debian 13 amd64. Vérifiez l'empreinte SHA-256 et la signature OpenPGP avant installation.",
    status: "Version release disponible",
    tone: "live" as const,
    href: "/wallet",
    link: "Découvrir le wallet",
  },
];

const PRINCIPLES = [
  {
    number: "01",
    title: "Aucune donnée inventée",
    text: "The explorer displays live Mainnet blocks and transactions through a read-only RPC. Address history and balances are unavailable without an address index.",
  },
  {
    number: "02",
    title: "Une séparation stricte",
    text: "Le site est indépendant de la blockchain. Il ne détient aucune clé, ne signe aucune transaction et ne dépend pas du consensus pour rester consultable.",
  },
  {
    number: "03",
    title: "La validation avant la diffusion",
    text: "Signed Debian preview packages are published with verification instructions; no stable release is claimed.",
  },
];

export default async function HomePage({ params }: PageProps) {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale: Locale = localeParam;
  const t = (source: string) => tx(locale, source);
  const latestNews = getLatestNews(3, locale);
  const pillars = PILLARS.map((pillar) => ({
    ...pillar,
    label: t(pillar.label),
    title: t(pillar.title),
    text: t(pillar.text),
    status: t(pillar.status),
    link: t(pillar.link),
  }));
  const principles = PRINCIPLES.map((principle) => ({
    ...principle,
    title: t(principle.title),
    text: t(principle.text),
  }));

  return (
    <>
      <section className="home-hero">
        <svg className="home-hero__wave" viewBox="0 0 1600 150" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 50C176 8 250 128 442 74s280-87 458-39 254 62 397 22S1517 20 1600 45v105H0V50Z" fill="#f3f7f5" />
          <path d="M0 49C176 7 250 127 442 73s280-87 458-39 254 62 397 22S1517 19 1600 44" fill="none" stroke="#eac25d" strokeWidth="3" />
          <path d="M0 75c176-42 250 78 442 24s280-87 458-39 254 62 397 22 220-38 303-16" fill="none" stroke="#087f68" strokeOpacity=".7" strokeWidth="2" />
        </svg>
        <div className="container position-relative">
          <div className="home-hero__layout">
            <div className="home-hero__copy">
              <span className="home-hero__badge">
                <Icon name="cube" size={22} />
                {t("BI3LYX Blockchain")}
              </span>
              <h1 className="home-hero__title">
                BI3L<span>YX</span>
              </h1>
              <h2 className="home-hero__subtitle">
                {t("La blockchain, simple à comprendre.")}
              </h2>
              <p className="home-hero__lead">
                {t(
                  "Un écosystème unifié : blockchain, wallet multiplateforme, explorateur et outils pour les développeurs.",
                )}
              </p>
              <div className="home-hero__actions">
                <Link href="/telechargements" className="btn btn-brand btn-lg">
                  <Icon name="download" size={21} />
                  {t("État des téléchargements")}
                </Link>
                <Link href="/blockchain" className="btn btn-home-outline btn-lg">
                  <span className="home-play" aria-hidden="true">▶</span>
                  {t("Découvrir BI3LYX")}
                </Link>
              </div>
              <ul className="home-platforms" aria-label={t("Plateformes ciblées, versions en validation")}>
                <li>
                  <Icon name="linux" size={30} />
                  <span>Debian / Linux</span>
                </li>
                <li>
                  <Icon name="windows" size={30} />
                  <span>Windows</span>
                </li>
                <li>
                  <Icon name="android" size={30} />
                  <span>Android</span>
                </li>
              </ul>
            </div>
            <div className="home-hero__visual">
              <HomeProductShowcase locale={locale} />
            </div>
          </div>
        </div>
      </section>

      <section className="home-discovery">
        <div className="container">
          <div className="home-benefits" aria-label={t("Principes de l'écosystème BI3LYX")}>
            <div className="home-benefit">
              <Icon name="shield" size={40} />
              <span><strong>{t("Sécurité")}</strong><small>{t("Aucune clé hébergée ici")}</small></span>
            </div>
            <div className="home-benefit">
              <Icon name="layers" size={40} />
              <span><strong>{t("Multiplateforme")}</strong><small>{t("Linux, Windows, Android")}</small></span>
            </div>
            <div className="home-benefit">
              <Icon name="cube" size={40} />
              <span><strong>{t("Blockchain")}</strong><small>{t("Aucune donnée simulée")}</small></span>
            </div>
            <div className="home-benefit">
              <Icon name="search" size={40} />
              <span><strong>{t("Explorateur")}</strong><small>{t("Read-only Mainnet explorer")}</small></span>
            </div>
            <div className="home-benefit">
              <Icon name="wallet" size={40} />
              <span><strong>{t("Wallet")}</strong><small>{t("Versions en validation")}</small></span>
            </div>
            <div className="home-benefit">
              <Icon name="source" size={40} />
              <span><strong>{t("Ouverte")}</strong><small>{t("Documentation et outils")}</small></span>
            </div>
          </div>

          <div className="home-action-grid">
            <article className="home-action-card home-action-card--dark">
              <HomeActionArt kind="explorer" className="home-action-card__art" />
              <div className="home-action-card__copy">
                <span className="home-action-card__icon"><Icon name="cube" size={34} /></span>
                <h2>{t("Explorer la blockchain")}</h2>
                <p>{t("The explorer displays live Mainnet blocks and transactions through a read-only RPC. Address history and balances are unavailable without an address index.")}</p>
                <Link href="/explorer" className="btn btn-brand">
                  {t("Voir l'explorateur")} <Icon name="arrow" size={17} />
                </Link>
              </div>
            </article>
            <article className="home-action-card home-action-card--mint">
              <HomeActionArt kind="wallet" className="home-action-card__art" />
              <div className="home-action-card__copy">
                <span className="home-action-card__icon"><Icon name="wallet" size={34} /></span>
                <h2>{t("BI3LYX Wallet")}</h2>
                <p>{t("Un wallet conçu pour Linux, Windows et Android. La release Linux 1.0.0 est disponible; Windows et Android restent en validation.")}</p>
                <Link href="/telechargements" className="btn btn-brand">
                  {t("État des téléchargements")} <Icon name="download" size={17} />
                </Link>
              </div>
            </article>
            <article className="home-action-card home-action-card--dark">
              <HomeActionArt kind="developers" className="home-action-card__art" />
              <div className="home-action-card__copy">
                <span className="home-action-card__icon"><Icon name="source" size={34} /></span>
                <h2>{t("Pour les développeurs")}</h2>
                <p>{t("Documentation, ressources du projet et intégrations à venir, sans paramètres techniques inventés.")}</p>
                <Link href="/documentation" className="btn btn-brand">
                  {t("Voir la documentation")} <Icon name="arrow" size={17} />
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <SectionHeading
            eyebrow={t("L'écosystème")}
            title={t("Trois briques, un même niveau d'exigence.")}
            lead={t("La monnaie, le réseau et le portefeuille avancent ensemble. Chaque composant est présenté avec son état réel de publication.")}
          />

          <div className="pillar-grid">
            {pillars.map((pillar) => (
              <article className="pillar-card" key={pillar.title}>
                <div className="pillar-card__top">
                  <span className="icon-tile">
                    <Icon name={pillar.icon} size={22} />
                  </span>
                  <span className="pillar-card__label">{pillar.label}</span>
                </div>
                <h3>{pillar.title}</h3>
                <p>{pillar.text}</p>
                <div className="pillar-card__footer">
                  <StatusPill tone={pillar.tone}>{pillar.status}</StatusPill>
                  <Link href={pillar.href} className="text-link">
                    {pillar.link}
                    <Icon name="arrow" size={16} />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section--tint">
        <div className="container">
          <div className="split-layout">
            <div className="split-layout__intro">
              <p className="eyebrow">{t("Notre méthode")}</p>
              <h2 className="section-title">
                {t("Publier moins, mais publier juste.")}
              </h2>
              <p className="section-lead">
                {t("Un site officiel n'est pas un écran de démonstration. Chaque chiffre, chaque version et chaque caractéristique technique doit pouvoir être vérifié.")}
              </p>
              <div className="split-layout__callout">
                <span className="mono">{t("RÈGLE ÉDITORIALE")}</span>
                <p>
                  {t("En cas d'information non confirmée, le site affiche un état « en préparation » plutôt qu'une valeur provisoire.")}
                </p>
              </div>
              <Link href="/documentation/presentation-bi3lyx" className="text-link">
                {t("Lire les engagements de publication")}
                <Icon name="arrow" size={17} />
              </Link>
            </div>

            <div className="principle-list">
              {principles.map((principle) => (
                <article className="principle-item" key={principle.number}>
                  <span className="principle-item__number">{principle.number}</span>
                  <div>
                    <h3>{principle.title}</h3>
                    <p>{principle.text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="wallet-band">
            <div className="wallet-band__copy">
              <StatusPill tone="live">{t("Version release disponible")}</StatusPill>
              <h2 className="section-title">
                {t("Version release 1.0.0 du wallet disponible pour Debian 13 amd64.")}
              </h2>
              <p>
                {t("Le téléchargement du wallet BI3LYX est disponible en version release pour Debian 13 amd64. Le paquet du mineur reste disponible séparément.")}
              </p>
              <ul className="list-check list-check--light">
                <li>{t("Téléchargez le paquet wallet publié sur la page Téléchargements; vérifiez l'empreinte SHA-256 et la signature OpenPGP avant installation.")}</li>
                <li>{t("Ne saisissez jamais une phrase de récupération sur un site web.")}</li>
                <li>{t("Les versions Windows et Android ne sont pas encore publiées.")}</li>
              </ul>
              <div className="wallet-band__actions">
                <Link href="/wallet" className="btn btn-mint">
                  {t("Découvrir le wallet")}
                  <Icon name="arrow" size={17} />
                </Link>
                <Link href="/documentation/utilisation-wallet" className="text-link text-link--light">
                  {t("Lire les bonnes pratiques")}
                </Link>
              </div>
            </div>

            <div className="phrase-card">
              <div className="phrase-card__header">
                <span className="mono">BI3LYX CORE QT</span>
                <StatusPill tone="live">{t("Version release disponible")}</StatusPill>
              </div>
              <p className="phrase-card__notice">
                {t("Version release 1.0.0 du wallet disponible pour Debian 13 amd64.")}
              </p>
              <p>{t("Le téléchargement du wallet BI3LYX est disponible en version release pour Debian 13 amd64.")}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section section--tint">
        <div className="container">
          <div className="network-dashboard">
            <NetworkLiveMetrics locale={locale} />
            <p className="network-dashboard__note">
              <Icon name="alert" size={16} />
              {t("Live figures are read from Core; peer count is this node's connections, not a census of the network.")}
            </p>
            <Link href="/explorer" className="btn btn-outline-ink">
              {t("Ouvrir l'explorateur")}
              <Icon name="arrow" size={17} />
            </Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <SectionHeading
            eyebrow={t("Actualités")}
            title={t("Les annonces officielles.")}
            lead={t("Publications du projet, état des services et décisions de sécurité. Aucun calendrier n'est annoncé tant qu'il n'est pas confirmé.")}
            action={{ href: "/actualites", label: t("Toutes les actualités") }}
          />
          <div className="news-grid">
            {latestNews.map((post, index) => (
              <NewsCard key={post.slug} post={post} featured={index === 0} locale={locale} />
            ))}
          </div>
        </div>
      </section>

      <section className="section section--tight">
        <div className="container">
          <div className="cta-grid">
            <article className="cta-panel">
              <span className="icon-tile icon-tile--light">
                <Icon name="book" size={22} />
              </span>
              <div>
                <p className="eyebrow">{t("Documentation")}</p>
                <h2>{t("Comprendre avant d'utiliser.")}</h2>
                <p>
                  {t("Documentation du protocole, du réseau, du nœud, du wallet, de l'API en lecture seule et du développement.")}
                </p>
              </div>
              <Link href="/documentation" className="text-link">
                {t("Consulter la documentation")}
                <Icon name="arrow" size={17} />
              </Link>
            </article>

            <article className="cta-panel cta-panel--dark">
              <span className="icon-tile icon-tile--dark">
                <Icon name="download" size={22} />
              </span>
              <div>
                <p className="eyebrow">{t("Téléchargements")}</p>
                <h2>{t("Un paquet Debian signé est disponible.")}</h2>
                <p>
                  {t("Le wallet release 1.0.0 et le mineur preview sont disponibles en Debian; Windows, Android et les versions stables restent en validation.")}
                </p>
              </div>
              <Link href="/telechargements" className="text-link text-link--light">
                {t("Voir l'état des téléchargements")}
                <Icon name="arrow" size={17} />
              </Link>
            </article>
          </div>
        </div>
      </section>
    </>
  );
}
