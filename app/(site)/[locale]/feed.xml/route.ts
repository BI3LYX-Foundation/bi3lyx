import { getLocalizedNewsPosts } from "@/lib/news";
import { isLocale, type Locale } from "@/lib/i18n/routing";
import { tx } from "@/lib/i18n/messages";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) {
    return new Response("Not found", { status: 404 });
  }
  const locale: Locale = localeParam;
  const posts = getLocalizedNewsPosts(locale).sort((a, b) =>
    a.date < b.date ? 1 : a.date > b.date ? -1 : 0,
  );
  const items = posts
    .map((post) => {
      const url = `${SITE.url}/${locale}/actualites/${post.slug}`;
      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(`${post.date}T12:00:00Z`).toUTCString()}</pubDate>
      <description>${escapeXml(post.excerpt)}</description>
      <category>${escapeXml(post.tag)}</category>
    </item>`;
    })
    .join("\n");

  const latest = posts[0]?.date ?? "2026-11-12";
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(tx(locale, "Actualités BI3LYX"))}</title>
    <link>${SITE.url}/${locale}/actualites</link>
    <description>${escapeXml(tx(locale, SITE.description))}</description>
    <language>${locale}</language>
    <lastBuildDate>${new Date(`${latest}T12:00:00Z`).toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}
