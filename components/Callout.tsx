import type { ReactNode } from "react";
import { Icon } from "@/components/Icon";
import type { CalloutTone } from "@/lib/content";

const TONE_ICON = {
  info: "check",
  warning: "alert",
  pending: "clock",
} as const;

export function Callout({
  tone = "info",
  title,
  children,
}: {
  tone?: CalloutTone;
  title: string;
  children: ReactNode;
}) {
  return (
    <aside className={`callout callout--${tone}`}>
      <span className="callout__icon" aria-hidden="true">
        <Icon name={TONE_ICON[tone]} size={18} />
      </span>
      <div>
        <p className="callout__title">{title}</p>
        <div className="callout__body">{children}</div>
      </div>
    </aside>
  );
}
