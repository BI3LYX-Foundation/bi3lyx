import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { notFound } from "next/navigation";
import { ContentBlocks } from "@/components/ContentBlocks";
import { Icon } from "@/components/Icon";
import { PageHero } from "@/components/PageHero";
import { StatusPill } from "@/components/StatusPill";
import { formatDate } from "@/lib/content";
import { DOC_PAGES, getAdjacentDocs, getLocalizedDoc } from "@/lib/docs";
import { tx } from "@/lib/i18n/messages";
import { localizedMetadata } from "@/lib/i18n/metadata";
import { isLocale, type Locale } from "@/lib/i18n/routing";

type DocPageProps = {
  params: Promise<{ locale: string; slug: string }>;
};

export function generateStaticParams() {
  return DOC_PAGES.map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({ params }: DocPageProps): Promise<Metadata> {
  const { locale: localeParam, slug } = await params;
  if (!isLocale(localeParam)) notFound();
  const page = getLocalizedDoc(slug, localeParam);
  if (!page) return { title: "Document introuvable" };
  return localizedMetadata(
    localeParam,
    `/documentation/${page.slug}`,
    page.title,
    page.description,
    "article",
  );
}

const CATEGORY_ORDER = ["Découvrir", "Exploiter", "Développer"] as const;

export default async function DocPage({ params }: DocPageProps) {
  const { locale: localeParam, slug } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale: Locale = localeParam;
  const t = (source: string) => tx(locale, source);
  const page = getLocalizedDoc(slug, locale);

  if (!page) notFound();

  const { previous, next } = getAdjacentDocs(slug);

  return (
    <>
      <PageHero
        locale={locale}
        eyebrow={page.shortTitle}
        parent={{ href: "/documentation", label: t("Documentation") }}
        title={page.title}
        lead={page.lead}
        status={{ tone: "neutral", label: `${t(page.category)} · ${t("Documentation officielle")}` }}
      />

      <section className="section section--compact-top">
        <div className="container docs-layout">
          <aside className="docs-sidebar">
            <p className="mono">{t("DOCUMENTATION")}</p>
            <nav aria-label={t("Sommaire de la documentation")}>
              {CATEGORY_ORDER.map((category) => {
                const categoryPages = DOC_PAGES.filter(
                  (doc) => doc.category === category,
                ).sort((a, b) => a.order - b.order);
                if (categoryPages.length === 0) return null;

                return (
                  <div className="docs-sidebar__group" key={category}>
                    <p className="docs-sidebar__heading">{t(category)}</p>
                    <ul>
                      {categoryPages.map((doc) => (
                        <li key={doc.slug}>
                          <Link
                            href={`/documentation/${doc.slug}`}
                            className={doc.slug === page.slug ? "is-active" : ""}
                            aria-current={doc.slug === page.slug ? "page" : undefined}
                          >
                            {t(doc.shortTitle)}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </nav>
            <div className="docs-sidebar__note">
              <StatusPill tone="pending">{t("Documentation évolutive")}</StatusPill>
              <p>
                {t("Les procédures sont complétées au rythme des validations officielles.")}
              </p>
            </div>
          </aside>

          <article className="docs-article">
            <div className="docs-article__meta">
              <span>{t(page.category)}</span>
              <span aria-hidden="true">·</span>
              <span>{t("Mis à jour le")} {formatDate(page.updated, locale)}</span>
              <span aria-hidden="true">·</span>
              <span>{page.sections.length} {t("sections")}</span>
            </div>

            {page.sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                className="docs-section"
                aria-labelledby={`${section.id}-title`}
              >
                <h2 id={`${section.id}-title`}>{section.title}</h2>
                <ContentBlocks blocks={section.blocks} locale={locale} />
              </section>
            ))}

            <nav className="doc-pager" aria-label={t("Navigation dans la documentation")}>
              {previous ? (
                <Link href={`/documentation/${previous.slug}`} className="doc-pager__link">
                  <span className="doc-pager__direction">
                    <Icon name="arrow" size={15} />
                    {t("Précédent")}
                  </span>
                  <span className="doc-pager__title">{t(previous.title)}</span>
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link
                  href={`/documentation/${next.slug}`}
                  className="doc-pager__link doc-pager__link--next"
                >
                  <span className="doc-pager__direction">
                    {t("Suivant")}
                    <Icon name="arrow" size={15} />
                  </span>
                  <span className="doc-pager__title">{t(next.title)}</span>
                </Link>
              ) : (
                <span />
              )}
            </nav>
          </article>

          <aside className="docs-toc">
            <div className="docs-toc__inner">
              <p className="mono">{t("SUR CETTE PAGE")}</p>
              <nav aria-label={t("Sections de la page")}>
                <ol>
                  {page.sections.map((section) => (
                    <li key={section.id}>
                      <a href={`#${section.id}`}>{section.title}</a>
                    </li>
                  ))}
                </ol>
              </nav>
              <div className="docs-toc__links">
                <Link href="/documentation" className="text-link">
                  {t("Toute la documentation")}
                  <Icon name="arrow" size={15} />
                </Link>
                <Link href="/actualites" className="text-link">
                  {t("Annonces officielles")}
                  <Icon name="arrow" size={15} />
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
