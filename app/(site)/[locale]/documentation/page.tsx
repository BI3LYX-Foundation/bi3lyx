import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { Icon } from "@/components/Icon";
import { PageHero, SectionHeading } from "@/components/PageHero";
import { StatusPill } from "@/components/StatusPill";
import { formatDate } from "@/lib/content";
import { DOC_PAGES, getLocalizedDoc } from "@/lib/docs";
import { tx } from "@/lib/i18n/messages";
import { localizedMetadata } from "@/lib/i18n/metadata";
import { isLocale, type Locale } from "@/lib/i18n/routing";

type PageProps = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  return localizedMetadata(
    localeParam,
    "/documentation",
    tx(localeParam, "Documentation"),
    tx(localeParam, "Documentation officielle BI3LYX : présentation du projet, installation d'un nœud, utilisation du wallet, réseau, API et guides de développement."),
  );
}

const CATEGORY_ORDER = ["Découvrir", "Exploiter", "Développer"] as const;

const CATEGORY_DESCRIPTIONS: Record<(typeof CATEGORY_ORDER)[number], string> = {
  Découvrir:
    "Le projet, la monnaie BI3, la blockchain et les principes du réseau.",
  Exploiter:
    "Préparer un nœud, sécuriser un wallet et comprendre les procédures.",
  Développer:
    "L'API publique future, l'architecture du site et les règles de contribution.",
};

export default async function DocumentationPage({ params }: PageProps) {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale: Locale = localeParam;
  const t = (source: string) => tx(locale, source);
  const pages = DOC_PAGES.flatMap((page) => {
    const localized = getLocalizedDoc(page.slug, locale);
    return localized ? [localized] : [];
  });

  return (
    <>
      <PageHero
        locale={locale}
        eyebrow="Documentation"
        title={
          <>
            {t("Comprendre, vérifier,")} <span className="accent">{t("puis utiliser")}</span>.
          </>
        }
        lead={t("La documentation officielle BI3LYX rassemble les informations validées sur le projet, le réseau, le wallet et les outils développeur. Les procédures incomplètes sont signalées comme telles.")}
        status={{ tone: "live", label: t("Base documentaire publiée") }}
      >
        <Link href="/documentation/presentation-bi3lyx" className="btn btn-brand">
          {t("Commencer par la présentation")}
          <Icon name="arrow" size={17} />
        </Link>
        <Link href="/documentation/installation-noeud" className="btn btn-outline-ink">
          {t("Installer un nœud")}
        </Link>
      </PageHero>

      <section className="section">
        <div className="container">
          <div className="docs-intro-bar">
            <Icon name="book" size={20} />
            <p>
              <strong>{t("Six guides fondateurs.")}</strong> {t("Cette première base est destinée à évoluer avec les publications techniques. Les éléments non confirmés sont explicitement marqués « en préparation ».")}
            </p>
            <span className="mono">v0.1 · 12.11.2026</span>
          </div>

          {CATEGORY_ORDER.map((category) => {
            const categoryPages = pages.filter((page) => page.category === category).sort(
              (a, b) => a.order - b.order,
            );
            return (
              <div className="docs-category" key={category}>
                <div className="docs-category__header">
                  <div>
                    <p className="eyebrow">{t(category)}</p>
                    <h2>{t(CATEGORY_DESCRIPTIONS[category])}</h2>
                  </div>
                  <span className="docs-category__count">
                    {String(categoryPages.length).padStart(2, "0")}
                  </span>
                </div>

                <div className="docs-grid">
                  {categoryPages.map((page) => (
                    <Link
                      key={page.slug}
                      href={`/documentation/${page.slug}`}
                      className="doc-card"
                    >
                      <div className="doc-card__top">
                        <span className="doc-card__number">
                          {String(page.order).padStart(2, "0")}
                        </span>
                        <StatusPill tone="neutral">{t(page.category)}</StatusPill>
                      </div>
                      <h3>{page.title}</h3>
                      <p>{page.description}</p>
                      <div className="doc-card__footer">
                        <span>{t("Mis à jour le")} {formatDate(page.updated, locale)}</span>
                        <span className="doc-card__arrow" aria-hidden="true">
                          <Icon name="arrow" size={17} />
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="section section--tint">
        <div className="container">
          <SectionHeading
            eyebrow={t("Comment lire")}
            title={t("Les états de publication sont explicites.")}
            lead={t("Une documentation honnête distingue une procédure validée d'une intention d'architecture. Voici comment lire les indications du site.")}
          />
          <div className="card-grid card-grid--3">
            <article className="info-card">
              <StatusPill tone="live">{t("Publié")}</StatusPill>
              <h3>{t("Information validée")}</h3>
              <p>
                {t("L'information peut être utilisée comme référence. Elle reste susceptible d'être précisée sans changer de nature.")}
              </p>
            </article>
            <article className="info-card">
              <StatusPill tone="pending">{t("En préparation")}</StatusPill>
              <h3>{t("Information attendue")}</h3>
              <p>
                {t("Le sujet est identifié, mais la valeur ou la procédure définitive n'est pas encore publiée. Ne l'utilisez pas pour agir.")}
              </p>
            </article>
            <article className="info-card">
              <StatusPill tone="warning">{t("Vigilance")}</StatusPill>
              <h3>{t("Règle de sécurité")}</h3>
              <p>
                {t("Une consigne de prudence qui s'applique immédiatement, même lorsque les logiciels ne sont pas encore disponibles.")}
              </p>
            </article>
          </div>
        </div>
      </section>
    </>
  );
}
