import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { StatusPill } from "@/components/StatusPill";
import { tx } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/routing";
import { FOOTER_NAV, PROJECT_STATUS, SITE } from "@/lib/site";

export function SiteFooter({ locale }: { locale: Locale }) {
  const year = new Date().getFullYear();

  return (
    <footer className="site-footer">
      <div className="site-footer__glow" aria-hidden="true" />
      <div className="container position-relative">
        <div className="site-footer__top">
          <div className="site-footer__brand">
            <Logo inverted linked={false} locale={locale} />
            <p>
              {tx(
                locale,
                "Site officiel de l'écosystème BI3LYX. Une vitrine indépendante du réseau, dédiée à la monnaie BI3, à sa blockchain et à son portefeuille.",
              )}
            </p>
            <div className="site-footer__status">
              <StatusPill tone="live">{tx(locale, "Site consultable")}</StatusPill>
              <StatusPill tone="pending">{tx(locale, "Explorateur en préparation")}</StatusPill>
            </div>
          </div>

          <div className="site-footer__nav">
            {FOOTER_NAV.map((group) => (
              <nav key={group.title} aria-label={tx(locale, group.title)}>
                <p className="site-footer__heading">{tx(locale, group.title)}</p>
                <ul>
                  {group.links.map((link) => (
                    <li key={link.href}>
                      <Link href={link.href}>{tx(locale, link.label)}</Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}

            <div>
              <p className="site-footer__heading">{tx(locale, "État des services")}</p>
              <ul className="site-footer__status-list">
                {Object.values(PROJECT_STATUS).map((status) => (
                  <li key={status.label}>
                    <span className={`service-dot service-dot--${status.tone}`} aria-hidden="true" />
                    <span>{tx(locale, status.label)}</span>
                    <span className="site-footer__status-value">{tx(locale, status.value)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="site-footer__security">
          <Icon name="shield" size={20} />
          <p>
            {tx(
              locale,
              "Aucun wallet, aucune clé privée et aucune phrase de récupération ne sont hébergés sur ce site. Ne partagez jamais votre phrase de récupération, même avec un service prétendant être officiel.",
            )}
          </p>
          <Link href="/wallet" className="text-link">
            {tx(locale, "Sécurité du wallet")}
          </Link>
        </div>

        <div className="site-footer__bottom">
          <p>© {year} BI3LYX. {tx(locale, "All rights reserved.")}</p>
          <p>
            {SITE.domain} · {tx(locale, SITE.phase)} · {tx(locale, "Aucun binaire présenté comme stable sans validation.")}
          </p>
        </div>
      </div>
    </footer>
  );
}
