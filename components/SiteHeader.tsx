"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { tx } from "@/lib/i18n/messages";
import { pathWithoutLocale, type Locale } from "@/lib/i18n/routing";

const DESKTOP_NAV = [
  { href: "/", label: "Home", icon: "home" as const },
  { href: "/blockchain", label: "Blockchain", icon: "layers" as const },
  { href: "/wallet", label: "Wallet", icon: "wallet" as const },
  { href: "/explorer", label: "Explorer", icon: "search" as const },
  { href: "/reseau", label: "Ecosystem", icon: "network" as const },
  { href: "/documentation", label: "Resources", icon: "book" as const },
] as const;

const MOBILE_NAV = [
  ...DESKTOP_NAV.slice(0, 4),
  { href: "/reseau", label: "Network", icon: "network" as const },
  { href: "/documentation", label: "Documentation", icon: "book" as const },
  { href: "/actualites", label: "News", icon: "news" as const },
] as const;

function isActive(pathname: string, locale: Locale, href: string) {
  const currentPath = pathWithoutLocale(pathname, locale);
  if (href === "/") return currentPath === "/";
  return currentPath === href || currentPath.startsWith(`${href}/`);
}

export function SiteHeader({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const closeMenu = () => setOpen(false);

  return (
    <header className="site-header">
      <div className="container site-header__inner">
        <Logo locale={locale} />

        <nav className="primary-nav" aria-label={tx(locale, "Navigation principale")}>
          {DESKTOP_NAV.map((item) => {
            const active = isActive(pathname, locale, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`primary-nav__link ${active ? "is-active" : ""}`.trim()}
                aria-current={active ? "page" : undefined}
              >
                <Icon name={item.icon} size={20} />
                <span>{tx(locale, item.label)}</span>
              </Link>
            );
          })}
        </nav>

        <div className="site-header__actions">
          <LocaleSwitcher locale={locale} />
          <Link href="/telechargements" className="btn btn-brand btn-sm header-cta">
            <Icon name="download" size={17} />
            <span>{tx(locale, "Download Wallet")}</span>
          </Link>
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={open}
            aria-controls="mobile-navigation"
            aria-label={tx(locale, open ? "Close menu" : "Open menu")}
            onClick={() => setOpen((value) => !value)}
          >
            <Icon name={open ? "close" : "menu"} size={22} />
          </button>
        </div>
      </div>

      {open ? (
        <div className="mobile-nav" id="mobile-navigation">
          <nav className="container" aria-label={tx(locale, "Navigation mobile")}>
            {MOBILE_NAV.map((item) => {
              const active = isActive(pathname, locale, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`mobile-nav__link ${active ? "is-active" : ""}`.trim()}
                  aria-current={active ? "page" : undefined}
                  onClick={closeMenu}
                >
                  <span>{tx(locale, item.label)}</span>
                  <Icon name="arrow" size={17} />
                </Link>
              );
            })}
            <Link
              href="/telechargements"
              className="btn btn-brand mobile-nav__cta"
              onClick={closeMenu}
            >
              <Icon name="download" size={17} />
              {tx(locale, "Downloads")}
            </Link>
            <LocaleSwitcher locale={locale} />
          </nav>
        </div>
      ) : null}
    </header>
  );
}
