import type { ReactNode } from "react";

export type StatusTone = "live" | "pending" | "neutral" | "warning";

export function StatusPill({
  tone = "neutral",
  children,
  className,
}: {
  tone?: StatusTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`status-pill status-pill--${tone} ${className ?? ""}`.trim()}>
      <span className="status-pill__dot" aria-hidden="true" />
      {children}
    </span>
  );
}
