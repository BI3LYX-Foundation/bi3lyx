import type { Metadata } from "next";
import { LOCALES, LOCALE_SETTINGS, localizedPath, type Locale } from "@/lib/i18n/routing";
import { SITE } from "@/lib/site";

export function localizedMetadata(
  locale: Locale,
  path: string,
  title: string,
  description: string,
  type: "website" | "article" = "website",
): Metadata {
  const canonical = localizedPath(locale, path);
  const languages = Object.fromEntries(
    LOCALES.map((language) => [language, `${SITE.url}${localizedPath(language, path)}`]),
  );
  languages["x-default"] = `${SITE.url}${localizedPath("en", path)}`;
  const image = `/${locale}/opengraph-image`;

  return {
    metadataBase: new URL(SITE.url),
    title,
    description,
    alternates: { canonical, languages },
    openGraph: {
      type,
      locale: LOCALE_SETTINGS[locale].openGraphLocale,
      url: canonical,
      siteName: SITE.name,
      title,
      description,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
