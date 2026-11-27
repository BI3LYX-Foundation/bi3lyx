import type { MetadataRoute } from "next";
import { DOC_PAGES } from "@/lib/docs";
import { NEWS_POSTS } from "@/lib/news";
import { LOCALES, localizedPath } from "@/lib/i18n/routing";
import { SITE } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticRoutes: Array<{
    path: string;
    priority: number;
    changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  }> = [
    { path: "", priority: 1, changeFrequency: "weekly" },
    { path: "/blockchain", priority: 0.9, changeFrequency: "monthly" },
    { path: "/wallet", priority: 0.9, changeFrequency: "monthly" },
    { path: "/explorer", priority: 0.8, changeFrequency: "weekly" },
    { path: "/reseau", priority: 0.8, changeFrequency: "monthly" },
    { path: "/documentation", priority: 0.9, changeFrequency: "weekly" },
    { path: "/actualites", priority: 0.8, changeFrequency: "weekly" },
    { path: "/telechargements", priority: 0.8, changeFrequency: "weekly" },
  ];

  const newestNews = [...NEWS_POSTS].sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.date;
  const localizedEntries = [
    ...staticRoutes.map((route) => ({
      path: route.path,
      lastModified:
        route.path === "/actualites" && newestNews
          ? new Date(`${newestNews}T00:00:00Z`)
          : new Date("2026-11-12T00:00:00Z"),
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    })),
    ...DOC_PAGES.map((doc) => ({
      path: `/documentation/${doc.slug}`,
      lastModified: new Date(`${doc.updated}T00:00:00Z`),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    ...NEWS_POSTS.map((post) => ({
      path: `/actualites/${post.slug}`,
      lastModified: new Date(`${post.date}T00:00:00Z`),
      changeFrequency: "yearly" as const,
      priority: 0.6,
    })),
  ];

  return LOCALES.flatMap((locale) =>
    localizedEntries.map((entry) => {
      const languages = Object.fromEntries(
        LOCALES.map((language) => [
          language,
          `${SITE.url}${localizedPath(language, entry.path)}`,
        ]),
      );
      languages["x-default"] = `${SITE.url}${localizedPath("en", entry.path)}`;

      return {
        url: `${SITE.url}${localizedPath(locale, entry.path)}`,
        lastModified: entry.lastModified,
        changeFrequency: entry.changeFrequency,
        priority: entry.priority,
        alternates: { languages },
      };
    }),
  );
}
