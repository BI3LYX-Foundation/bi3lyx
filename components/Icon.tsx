import type { ReactNode } from "react";
import type { NavIcon } from "@/lib/site";

const ICON_PATHS: Record<NavIcon, ReactNode> = {
  home: (
    <>
      <path d="M3.5 11.2 12 4l8.5 7.2V20a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1v-8.8Z" />
    </>
  ),
  cube: (
    <>
      <path d="M12 2.8 20.2 7.5v9L12 21.2 3.8 16.5v-9L12 2.8Z" />
      <path d="M4.2 7.6 12 12l7.8-4.4M12 12v9" />
    </>
  ),
  wallet: (
    <>
      <rect x="3" y="6" width="18" height="14" rx="2.5" />
      <path d="M3 9.5h18M6 6V5a2 2 0 0 1 2-2h8.5" />
      <circle cx="17" cy="14.5" r="1.1" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.7 8.3-2.1 5.3-5.3 2.1 2.1-5.3 5.3-2.1Z" />
    </>
  ),
  network: (
    <>
      <circle cx="12" cy="4.5" r="2.2" />
      <circle cx="5" cy="19" r="2.2" />
      <circle cx="19" cy="19" r="2.2" />
      <path d="M12 6.7v3.8m0 0 5.8 6.8M12 10.5l-5.8 6.8" />
    </>
  ),
  book: (
    <>
      <path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v18H6a2 2 0 0 0-2 2V4.5Z" />
      <path d="M4 20a2 2 0 0 1 2-2h14M8 7h8M8 11h5" />
    </>
  ),
  news: (
    <>
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <path d="M8 9h8M8 13h8M8 17h4" />
    </>
  ),
  download: (
    <>
      <path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3 19 6v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  key: (
    <>
      <circle cx="8.5" cy="15.5" r="3.5" />
      <path d="M11 13 20 4m-3 3 3 3m-5-1 2 2" />
    </>
  ),
  terminal: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m7 9 3 3-3 3M13 15h4" />
    </>
  ),
  file: (
    <>
      <path d="M6 3h8l4 4v14H6V3Z" />
      <path d="M14 3v5h4M9 13h6M9 17h6" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m16.5 16.5 4.5 4.5" />
    </>
  ),
  block: (
    <>
      <path d="M12 3 21 8v8l-9 5-9-5V8l9-5Z" />
      <path d="M3 8l9 5 9-5M12 13v8" />
    </>
  ),
  transaction: (
    <>
      <path d="M4 8h13m0 0-3-3m3 3-3 3M20 16H7m0 0 3-3m-3 3 3 3" />
    </>
  ),
  address: (
    <>
      <circle cx="12" cy="8" r="4.5" />
      <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
    </>
  ),
  height: (
    <>
      <path d="M5 20V10h3v10M11 20V4h3v16M17 20v-7h3v7M3 20h18" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3 22 20H2L12 3Z" />
      <path d="M12 9v5" />
      <circle cx="12" cy="17" r="0.6" fill="currentColor" stroke="none" />
    </>
  ),
  check: (
    <>
      <path d="m5 12 4.5 4.5L19 6" />
    </>
  ),
  arrow: (
    <>
      <path d="M4 12h16M14 6l6 6-6 6" />
    </>
  ),
  external: (
    <>
      <path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5" />
    </>
  ),
  menu: (
    <>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </>
  ),
  close: (
    <>
      <path d="m6 6 12 12M18 6 6 18" />
    </>
  ),
  linux: (
    <>
      <path d="M12 3c-2.5 0-4 2-4 4.5 0 1.5.5 2.5-.5 4S5 15 5 17c0 2 2 4 7 4s7-2 7-4c0-2-1.5-3.5-2.5-5s-.5-2.5-.5-4C16 5 14.5 3 12 3Z" />
      <circle cx="10" cy="8" r="0.7" fill="currentColor" stroke="none" />
      <circle cx="14" cy="8" r="0.7" fill="currentColor" stroke="none" />
      <path d="M10.5 10.5h3L12 12l-1.5-1.5Z" />
    </>
  ),
  windows: (
    <>
      <path d="M4 5.5 11 4v7H4V5.5ZM13 3.7 20 3v8h-7V3.7ZM4 13h7v7l-7-1.5V13ZM13 13h7v8l-7-1v-7Z" />
    </>
  ),
  android: (
    <>
      <path d="M6 14a6 6 0 0 1 12 0v4H6v-4Z" />
      <path d="M8 4l1.5 3M16 4l-1.5 3M5 15v3M19 15v3" />
      <circle cx="9.5" cy="13" r="0.6" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="13" r="0.6" fill="currentColor" stroke="none" />
    </>
  ),
  source: (
    <>
      <path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" />
    </>
  ),
  layers: (
    <>
      <path d="M12 3 21 8l-9 5-9-5 9-5Z" />
      <path d="m3 12 9 5 9-5M3 16l9 5 9-5" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3.5 9h17M3.5 15h17M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3Z" />
    </>
  ),
};

type IconProps = {
  name: NavIcon;
  size?: number;
  className?: string;
  title?: string;
};

export function Icon({ name, size = 20, className, title }: IconProps) {
  return (
    <svg
      className={["icon", `icon-${name}`, className].filter(Boolean).join(" ")}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {ICON_PATHS[name]}
    </svg>
  );
}
