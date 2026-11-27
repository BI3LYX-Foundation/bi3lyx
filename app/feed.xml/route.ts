import { getLocalizedNewsPosts } from "@/lib/news";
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

export function GET() {
  const sorted = getLocalizedNewsPosts("en").sort((a, b) =>
    a.date < b.date ? 1 : a.date > b.date ? -1 : 0,
  );
  const items = sorted
    .map((post) => {
      const url = `${SITE.url}/en/actualites/${post.slug}`;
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

  const latest = sorted[0]?.date ?? "2026-11-12";
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(tx("en", "Actualités BI3LYX"))}</title>
    <link>${SITE.url}/en/actualites</link>
    <description>${escapeXml(tx("en", SITE.description))}</description>
    <language>en</language>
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
