import type { CSSProperties } from "react";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { tx } from "@/lib/i18n/messages";
import { type Locale } from "@/lib/i18n/routing";

type LogoProps = {
  inverted?: boolean;
  linked?: boolean;
  className?: string;
  style?: CSSProperties;
  locale?: Locale;
};

export function BrandMark({
  inverted = false,
  size = 64,
}: {
  inverted?: boolean;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size * 0.78}
      viewBox="0 0 64 50"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={inverted ? "brand-mark brand-mark--inverted" : "brand-mark"}
    >
      <path
        d="M7 3h31c12 0 18 7 18 15 0 5-2.4 8.5-6.7 10.7C55 30.6 58 34.6 58 40c0 8-6.4 13-18.2 13H1l9.1-11H39c4 0 6-1.1 6-3.4 0-2.4-2-3.6-6-3.6H16l9-10h13c4 0 6-1.2 6-3.7 0-2.4-2-3.6-6-3.6H16L7 3Z"
        fill="#f3bd42"
      />
      <path d="M5 3h14l9 10H14L5 3Z" fill="#fff1b8" />
    </svg>
  );
}

export function Logo({
  inverted = false,
  linked = true,
  className,
  style,
  locale = "en",
}: LogoProps) {
  const content = (
    <>
      <BrandMark inverted={inverted} />
      <span className="brand-type">
        <span className="brand-wordmark" aria-hidden="true">
          BI<span className="brand-three">3</span>LYX
        </span>
        <span className="brand-tagline" aria-hidden="true">
          {tx(locale, "Blockchain & Wallet")}
        </span>
      </span>
    </>
  );

  const classes = [
    "brand",
    inverted ? "brand--inverted" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  if (!linked) {
    return (
      <span className={classes} style={style}>
        {content}
        <span className="visually-hidden">{tx(locale, "BI3LYX — official website")}</span>
      </span>
    );
  }

  return (
    <span className={`${classes} brand--linked`} style={style}>
      <Link href="/" className="brand__link" aria-label={tx(locale, "BI3LYX — Home")}>
        <BrandMark inverted={inverted} />
        <span className="brand-type">
          <span className="brand-wordmark" aria-hidden="true">
            BI<span className="brand-three">3</span>LYX
          </span>
        </span>
      </Link>
      <span className="brand-tagline" aria-hidden="true">
        {tx(locale, "Blockchain & Wallet")}
      </span>
    </span>
  );
}
