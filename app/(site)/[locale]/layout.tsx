import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import "bootstrap/dist/css/bootstrap.min.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/noto-sans-arabic";
import "@fontsource-variable/noto-sans-sc";
import "@fontsource-variable/space-grotesk";
import "@/styles/base.css";
import "@/styles/layout.css";
import "@/styles/components.css";
import "@/styles/explorer.css";
import "@/styles/content.css";
import "@/styles/responsive.css";
import "@/styles/home.css";
import "@/styles/rtl.css";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { tx } from "@/lib/i18n/messages";
import { isLocale, LOCALES, LOCALE_SETTINGS, type Locale } from "@/lib/i18n/routing";
import { SITE } from "@/lib/site";

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

const LANGUAGE_URLS = Object.fromEntries(
  LOCALES.map((locale) => [locale, `${SITE.url}/${locale}`]),
);
LANGUAGE_URLS["x-default"] = `${SITE.url}/en`;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();

  const locale: Locale = localeParam;
  const title = tx(locale, SITE.title);
  const description = tx(locale, SITE.description);
  const imageAlt = tx(locale, "BI3LYX — Site officiel de l'écosystème BI3");
  const feedTitle = tx(locale, "Actualités BI3LYX");
  const canonical = `/${locale}`;

  return {
    metadataBase: new URL(SITE.url),
    title: { default: title, template: "%s — BI3LYX" },
    description,
    applicationName: SITE.name,
    keywords: tx(locale, "SEO keywords").split(", "),
    authors: [{ name: "BI3LYX", url: SITE.url }],
    creator: "BI3LYX",
    alternates: {
      canonical,
      languages: LANGUAGE_URLS,
      types: {
        "application/rss+xml": [{ url: `/${locale}/feed.xml`, title: feedTitle }],
      },
    },
    manifest: `/${locale}/manifest.webmanifest`,
    openGraph: {
      type: "website",
      locale: LOCALE_SETTINGS[locale].openGraphLocale,
      url: canonical,
      siteName: SITE.name,
      title,
      description,
      images: [{ url: `/${locale}/opengraph-image`, width: 1200, height: 630, alt: imageAlt }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`/${locale}/opengraph-image`],
    },
    robots: { index: true, follow: true },
    category: "technology",
  };
}

export const viewport: Viewport = {
  themeColor: "#F5F7F4",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale = localeParam;
  const direction = LOCALE_SETTINGS[locale].direction;
  const description = tx(locale, SITE.description);

  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE.name,
    url: SITE.url,
    description,
    inLanguage: locale,
  };

  return (
    <html lang={LOCALE_SETTINGS[locale].htmlLang} dir={direction}>
      <body>
        <a className="skip-link" href="#contenu">
          {tx(locale, "Skip to main content")}
        </a>
        <SiteHeader locale={locale} />
        <main id="contenu">{children}</main>
        <SiteFooter locale={locale} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
      </body>
    </html>
  );
}
