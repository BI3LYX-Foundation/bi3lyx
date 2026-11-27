"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LOCALES, LOCALE_COOKIE, LOCALE_SETTINGS, localizedPath, pathWithoutLocale, type Locale } from "@/lib/i18n/routing";
import { tx } from "@/lib/i18n/messages";
import { Icon } from "@/components/Icon";

export function LocaleSwitcher({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const currentPath = pathWithoutLocale(pathname, locale);

  return (
    <nav className="locale-switcher" aria-label={tx(locale, "Choose language")}>
      <details className="locale-switcher__details">
        <summary
          className="locale-switcher__summary"
          aria-label={`${tx(locale, "Choose language")}: ${LOCALE_SETTINGS[locale].languageName}`}
        >
          <span>{LOCALE_SETTINGS[locale].label}</span>
          <Icon name="arrow" size={13} />
        </summary>
        <div className="locale-switcher__menu">
          {LOCALES.map((targetLocale) => {
            const href = localizedPath(targetLocale, currentPath);
            const active = targetLocale === locale;

            return (
              <Link
                key={targetLocale}
                href={href}
                lang={LOCALE_SETTINGS[targetLocale].htmlLang}
                hrefLang={LOCALE_SETTINGS[targetLocale].htmlLang}
                aria-current={active ? "page" : undefined}
                className={`locale-switcher__link${active ? " is-active" : ""}`}
                onClick={(event) => {
                  const secure = window.location.protocol === "https:" ? "; Secure" : "";
                  document.cookie = `${LOCALE_COOKIE}=${targetLocale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
                  event.currentTarget.closest("details")?.removeAttribute("open");
                }}
              >
                {LOCALE_SETTINGS[targetLocale].label}
              </Link>
            );
          })}
        </div>
      </details>
    </nav>
  );
}
