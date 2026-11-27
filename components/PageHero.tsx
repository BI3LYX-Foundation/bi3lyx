import type { ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { StatusPill, type StatusTone } from "@/components/StatusPill";
import { tx } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/routing";

type PageHeroProps = {
  locale: Locale;
  eyebrow: string;
  title: ReactNode;
  lead: ReactNode;
  status?: { tone: StatusTone; label: string };
  parent?: { href: string; label: string };
  children?: ReactNode;
};

export function PageHero({
  locale,
  eyebrow,
  title,
  lead,
  status,
  parent,
  children,
}: PageHeroProps) {
  return (
    <section className="page-hero">
      <div className="page-hero__grid" aria-hidden="true" />
      <div className="container position-relative">
        <nav aria-label={tx(locale, "Fil d'Ariane")} className="breadcrumb-line">
          <Link href="/">{tx(locale, "Accueil")}</Link>
          <span aria-hidden="true">/</span>
          {parent ? (
            <>
              <Link href={parent.href}>{parent.label}</Link>
              <span aria-hidden="true">/</span>
            </>
          ) : null}
          <span aria-current="page">{eyebrow}</span>
        </nav>
        <div className="page-hero__content">
          {status ? <StatusPill tone={status.tone}>{status.label}</StatusPill> : null}
          <h1 className="page-hero__title">{title}</h1>
          <p className="page-hero__lead">{lead}</p>
          {children ? <div className="page-hero__actions">{children}</div> : null}
        </div>
      </div>
    </section>
  );
}

type SectionHeadingProps = {
  eyebrow?: string;
  title: ReactNode;
  lead?: ReactNode;
  align?: "start" | "center";
  action?: { href: string; label: string };
};

export function SectionHeading({
  eyebrow,
  title,
  lead,
  align = "start",
  action,
}: SectionHeadingProps) {
  return (
    <div className={`section-heading section-heading--${align}`}>
      <div>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h2 className="section-title">{title}</h2>
        {lead ? <p className="section-lead">{lead}</p> : null}
      </div>
      {action ? (
        <Link href={action.href} className="text-link section-heading__action">
          {action.label}
          <Icon name="arrow" size={17} />
        </Link>
      ) : null}
    </div>
  );
}
