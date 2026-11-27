import { LocaleLink as Link } from "@/components/LocaleLink";
import { formatDate } from "@/lib/content";
import { tx } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/routing";
import type { NewsPost } from "@/lib/news";

export function NewsCard({ post, featured = false, locale }: { post: NewsPost; featured?: boolean; locale: Locale }) {
  return (
    <article className={`news-card ${featured ? "news-card--featured" : ""}`.trim()}>
      <div className="news-card__meta">
        <span className={`tag tag--${post.tag.toLowerCase()}`}>{post.tag}</span>
        <time dateTime={post.date}>{formatDate(post.date, locale)}</time>
      </div>
      <h3 className="news-card__title">
        <Link href={`/actualites/${post.slug}`}>{post.title}</Link>
      </h3>
      <p className="news-card__excerpt">{post.excerpt}</p>
      <div className="news-card__footer">
        <span>{post.readingTime} {tx(locale, "de lecture")}</span>
        <Link
          href={`/actualites/${post.slug}`}
          className="text-link"
          aria-label={tx(locale, "Lire l'annonce : {title}").replace("{title}", post.title)}
        >
          {tx(locale, "Lire")}
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M2 8h11M9 4l4 4-4 4"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Link>
      </div>
    </article>
  );
}
