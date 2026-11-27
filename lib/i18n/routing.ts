export const LOCALES = ["en", "fr", "ar", "zh-CN", "ru", "fa", "es"] as const;

export type Locale = "en" | "fr" | "zh-CN" | "ru" | "fa" | "ar" | "es";
export type TextDirection = "ltr" | "rtl";

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "bi3lyx-locale";

export const LOCALE_SETTINGS: Record<
  Locale,
  {
    label: string;
    languageName: string;
    direction: TextDirection;
    htmlLang: string;
    openGraphLocale: string;
  }
> = {
  en: {
    label: "English",
    languageName: "English",
    direction: "ltr",
    htmlLang: "en",
    openGraphLocale: "en_US",
  },
  fr: {
    label: "Français",
    languageName: "French",
    direction: "ltr",
    htmlLang: "fr",
    openGraphLocale: "fr_FR",
  },
  ar: {
    label: "العربية",
    languageName: "Arabic",
    direction: "rtl",
    htmlLang: "ar",
    openGraphLocale: "ar_AR",
  },
  "zh-CN": {
    label: "简体中文",
    languageName: "Chinese (Simplified)",
    direction: "ltr",
    htmlLang: "zh-CN",
    openGraphLocale: "zh_CN",
  },
  ru: {
    label: "Русский",
    languageName: "Russian",
    direction: "ltr",
    htmlLang: "ru",
    openGraphLocale: "ru_RU",
  },
  fa: {
    label: "فارسی",
    languageName: "Persian",
    direction: "rtl",
    htmlLang: "fa",
    openGraphLocale: "fa_IR",
  },
  es: {
    label: "Español",
    languageName: "Spanish",
    direction: "ltr",
    htmlLang: "es",
    openGraphLocale: "es_ES",
  },
};

export function isLocale(value: string): value is Locale {
  return LOCALES.some((locale) => locale === value);
}

export function localizedPath(locale: Locale, pathname: string): string {
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const suffixIndex = path.search(/[?#]/u);
  const pathOnly = suffixIndex < 0 ? path : path.slice(0, suffixIndex);
  const suffix = suffixIndex < 0 ? "" : path.slice(suffixIndex);
  const segments = pathOnly.split("/").filter(Boolean);
  const unprefixed = isLocale(segments[0] ?? "") ? segments.slice(1) : segments;
  const localized = `/${locale}${unprefixed.length ? `/${unprefixed.join("/")}` : ""}`;
  return `${localized}${suffix}`;
}

export function getLocaleFromPathname(pathname: string): Locale | undefined {
  const segment = pathname.split("/").filter(Boolean)[0];
  return segment && isLocale(segment) ? segment : undefined;
}

export function pathWithoutLocale(pathname: string, locale: Locale): string {
  const prefix = `/${locale}`;
  const path = pathname === prefix ? "/" : pathname.startsWith(`${prefix}/`)
    ? pathname.slice(prefix.length)
    : pathname;
  return path || "/";
}

export function localizeSlug(locale: Locale, slug: string): string {
  const translatedSegments = slug.split("/").filter(Boolean);
  return localizedPath(locale, `/${translatedSegments.join("/")}`);
}
