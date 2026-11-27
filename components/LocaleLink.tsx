"use client";

import Link, { type LinkProps } from "next/link";
import { usePathname } from "next/navigation";
import type { AnchorHTMLAttributes } from "react";
import { DEFAULT_LOCALE, getLocaleFromPathname, localizedPath } from "@/lib/i18n/routing";

type LocaleLinkProps = Omit<
  AnchorHTMLAttributes<HTMLAnchorElement>,
  "href"
> &
  Omit<LinkProps, "href"> & {
    href: string;
  };

export function LocaleLink({ href, ...props }: LocaleLinkProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
  const localizedHref = href.startsWith("/") && !href.startsWith("//")
    ? localizedPath(locale, href)
    : href;

  return <Link href={localizedHref} {...props} />;
}
