"use client";

import { usePathname } from "next/navigation";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { Icon } from "@/components/Icon";
import { tx } from "@/lib/i18n/messages";
import { getLocaleFromPathname, type Locale } from "@/lib/i18n/routing";

export default function NotFound() {
  const pathname = usePathname() ?? "/";
  const locale: Locale = getLocaleFromPathname(pathname) ?? "en";

  return (
    <section className="not-found">
      <div className="container">
        <div className="not-found__inner">
          <p className="not-found__code">404</p>
          <h1>{tx(locale, "Cette page n'existe pas.")}</h1>
          <p>
            {tx(locale, "Le lien est peut-être obsolète, ou la page n'a pas encore été publiée. Aucune donnée n'est générée pour combler l'absence.")}
          </p>
          <div className="not-found__actions">
            <Link href="/" className="btn btn-brand">
              {tx(locale, "Retour à l'accueil")}
              <Icon name="arrow" size={17} />
            </Link>
            <Link href="/documentation" className="btn btn-outline-ink">
              {tx(locale, "Consulter la documentation")}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
