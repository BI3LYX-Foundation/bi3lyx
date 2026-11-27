import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { Icon } from "@/components/Icon";
import { NewsCard } from "@/components/NewsCard";
import { PageHero } from "@/components/PageHero";
import { StatusPill } from "@/components/StatusPill";
import { getLocalizedNewsPosts } from "@/lib/news";
import { tx } from "@/lib/i18n/messages";
import { localizedMetadata } from "@/lib/i18n/metadata";
import { isLocale, type Locale } from "@/lib/i18n/routing";

type PageProps = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  return localizedMetadata(
    localeParam,
    "/actualites",
    tx(localeParam, "Actualités"),
    tx(localeParam, "Annonces officielles BI3LYX : état du projet, wallet, explorateur public et décisions de sécurité. Aucun calendrier non confirmé."),
  );
}

export default async function NewsPage({ params }: PageProps) {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale: Locale = localeParam;
  const t = (source: string) => tx(locale, source);
  const sorted = getLocalizedNewsPosts(locale).sort((a, b) =>
    a.date < b.date ? 1 : a.date > b.date ? -1 : 0,
  );
  const [featured, ...rest] = sorted;

  return (
    <>
      <PageHero
        locale={locale}
        eyebrow="Actualités"
        title={
          <>
            {t("Les annonces")} <span className="accent">{t("officielles")}</span> {t("du projet.")}.
          </>
        }
        lead={t("Retrouvez les publications validées sur l'état du projet, les services et la sécurité. Cette section ne relaie pas de rumeur et n'annonce aucune date non confirmée.")}
        status={{ tone: "live", label: t("Canal d'annonce officiel") }}
      >
        <a href={`/${locale}/feed.xml`} className="btn btn-brand">
          {t("S'abonner au flux RSS")}
          <Icon name="external" size={16} />
        </a>
        <Link href="/documentation" className="btn btn-outline-ink">
          {t("Consulter la documentation")}
        </Link>
      </PageHero>

      <section className="section section--compact-top">
        <div className="container">
          <div className="news-layout">
            <div>
              {featured ? (
                <div className="news-feature">
                  <div className="news-feature__meta">
                    <StatusPill tone="live">{t("À la une")}</StatusPill>
                    <span className={`tag tag--${featured.tag.toLowerCase()}`}>
                      {featured.tag}
                    </span>
                  </div>
                  <NewsCard post={featured} featured locale={locale} />
                </div>
              ) : null}

              <div className="news-list">
                {rest.map((post) => (
                  <NewsCard key={post.slug} post={post} locale={locale} />
                ))}
              </div>
            </div>

            <aside className="news-sidebar">
              <div className="news-sidebar__panel">
                <p className="mono">{t("FLUX OFFICIEL")}</p>
                <h2>{t("Rester informé sans intermédiaire.")}</h2>
                <p>
                  {t("Le flux RSS reprend les annonces publiées sur ce site. Il ne nécessite aucun compte et ne collecte aucune donnée personnelle.")}
                </p>
                <a href={`/${locale}/feed.xml`} className="btn btn-outline-ink btn-sm">
                  <Icon name="external" size={16} />
                  {t("Ouvrir le flux RSS")}
                </a>
              </div>

              <div className="news-sidebar__panel news-sidebar__panel--muted">
                <p className="mono">{t("RÈGLE DE PUBLICATION")}</p>
                <ul className="list-check">
                  <li>{t("Une annonce est datée et attribuée au projet.")}</li>
                  <li>{t("Une intention n'est pas présentée comme une mise en service.")}</li>
                  <li>{t("Les corrections sont publiées, jamais masquées.")}</li>
                </ul>
              </div>

              <div className="news-sidebar__panel news-sidebar__panel--dark">
                <Icon name="shield" size={22} />
                <h2>{t("Vigilance phishing")}</h2>
                <p>
                  {t("Aucun canal de messagerie privé n'est officiel à ce stade. Ne partagez jamais votre phrase de récupération, même avec un compte se présentant comme BI3LYX.")}
                </p>
                <Link href="/wallet" className="text-link text-link--light">
                  {t("Règles de sécurité")}
                  <Icon name="arrow" size={15} />
                </Link>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </>
  );
}
