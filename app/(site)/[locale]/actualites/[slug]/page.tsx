import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { notFound } from "next/navigation";
import { ContentBlocks } from "@/components/ContentBlocks";
import { Icon } from "@/components/Icon";
import { PageHero } from "@/components/PageHero";
import { StatusPill } from "@/components/StatusPill";
import { formatDate } from "@/lib/content";
import { getLocalizedNewsPost, getLocalizedNewsPosts, NEWS_POSTS } from "@/lib/news";
import { tx } from "@/lib/i18n/messages";
import { localizedMetadata } from "@/lib/i18n/metadata";
import { isLocale, type Locale } from "@/lib/i18n/routing";
import { SITE } from "@/lib/site";

type NewsArticleProps = {
  params: Promise<{ locale: string; slug: string }>;
};

export function generateStaticParams() {
  return NEWS_POSTS.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: NewsArticleProps): Promise<Metadata> {
  const { locale: localeParam, slug } = await params;
  if (!isLocale(localeParam)) notFound();
  const post = getLocalizedNewsPost(slug, localeParam);
  if (!post) return { title: "Annonce introuvable" };
  return localizedMetadata(
    localeParam,
    `/actualites/${post.slug}`,
    post.title,
    post.excerpt,
    "article",
  );
}

export default async function NewsArticlePage({ params }: NewsArticleProps) {
  const { locale: localeParam, slug } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale: Locale = localeParam;
  const t = (source: string) => tx(locale, source);
  const post = getLocalizedNewsPost(slug, locale);

  if (!post) notFound();

  const others = getLocalizedNewsPosts(locale)
    .filter((item) => item.slug !== post.slug)
    .slice(0, 2);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: post.title,
    description: post.excerpt,
    datePublished: `${post.date}T12:00:00Z`,
    dateModified: `${post.date}T12:00:00Z`,
    inLanguage: locale,
    author: { "@type": "Organization", name: post.author },
    publisher: {
      "@type": "Organization",
      name: SITE.name,
      logo: { "@type": "ImageObject", url: `${SITE.url}/icon.svg` },
    },
    mainEntityOfPage: `${SITE.url}/${locale}/actualites/${post.slug}`,
  };

  return (
    <>
      <PageHero
        locale={locale}
        eyebrow={post.tag}
        parent={{ href: "/actualites", label: t("Actualités") }}
        title={post.title}
        lead={post.excerpt}
        status={{ tone: "live", label: t("Annonce officielle") }}
      >
        <span className="article-meta-inline">
          <time dateTime={post.date}>{formatDate(post.date, locale)}</time>
          <span aria-hidden="true">·</span>
          <span>{post.readingTime} {t("de lecture")}</span>
          <span aria-hidden="true">·</span>
          <span>{post.author}</span>
        </span>
      </PageHero>

      <section className="section section--compact-top">
        <div className="container article-layout">
          <article className="article-body">
            <div className="article-body__meta">
              <span className={`tag tag--${post.tag.toLowerCase()}`}>{post.tag}</span>
              <time dateTime={post.date}>{formatDate(post.date, locale)}</time>
              <span>{post.author}</span>
            </div>

            <ContentBlocks blocks={post.body} locale={locale} />

            <div className="article-share">
              <span className="mono">{t("RÉFÉRENCE OFFICIELLE")}</span>
              <p>
                {t("Cette annonce est publiée sur le site officiel BI3LYX. En cas de doute sur une information, seule cette source fait référence.")}
              </p>
              <Link href="/actualites" className="text-link">
                {t("Toutes les annonces")}
                <Icon name="arrow" size={16} />
              </Link>
            </div>
          </article>

          <aside className="article-sidebar">
            <div className="article-sidebar__panel">
              <p className="mono">{t("À RETENIR")}</p>
              <h2>{t("Annonce vérifiée")}</h2>
              <StatusPill tone="live">{post.tag}</StatusPill>
              <dl>
                <div>
                  <dt>{t("Publication")}</dt>
                  <dd>{formatDate(post.date, locale)}</dd>
                </div>
                <div>
                  <dt>{t("Auteur")}</dt>
                  <dd>{post.author}</dd>
                </div>
                <div>
                  <dt>{t("Source")}</dt>
                  <dd>{SITE.domain}</dd>
                </div>
              </dl>
            </div>

            <div className="article-sidebar__panel article-sidebar__panel--muted">
              <p className="mono">{t("SÉCURITÉ")}</p>
              <h2>{t("Jamais votre phrase")}</h2>
              <p>
                {t("BI3LYX ne demandera jamais votre phrase de récupération. Aucune annonce ne vous demandera de la transmettre.")}
              </p>
              <Link href="/wallet" className="text-link">
                {t("Consignes wallet")}
                <Icon name="arrow" size={15} />
              </Link>
            </div>
          </aside>
        </div>
      </section>

      <section className="section section--tint">
        <div className="container">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{t("Continuer la lecture")}</p>
              <h2 className="section-title">{t("Autres annonces officielles")}</h2>
            </div>
          </div>
          <div className="news-grid news-grid--2">
            {others.map((item) => (
              <article className="news-card" key={item.slug}>
                <div className="news-card__meta">
                  <span className={`tag tag--${item.tag.toLowerCase()}`}>{item.tag}</span>
                  <time dateTime={item.date}>{formatDate(item.date, locale)}</time>
                </div>
                <h3 className="news-card__title">
                  <Link href={`/actualites/${item.slug}`}>{item.title}</Link>
                </h3>
                <p className="news-card__excerpt">{item.excerpt}</p>
                <div className="news-card__footer">
                  <span>{item.readingTime} {t("de lecture")}</span>
                  <Link href={`/actualites/${item.slug}`} className="text-link">
                    {t("Lire")}
                    <Icon name="arrow" size={16} />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </>
  );
}
