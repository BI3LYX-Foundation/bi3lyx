"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { StatusPill } from "@/components/StatusPill";
import type { ExplorerOverview } from "@/lib/explorer-service";
import { tx } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/routing";

type LiveMetrics = Pick<ExplorerOverview, "height" | "bestBlockHash" | "peerCount" | "difficulty">;

function isLiveMetrics(value: unknown): value is LiveMetrics {
  if (typeof value !== "object" || value === null) return false;
  const metrics = value as Record<string, unknown>;
  return Number.isSafeInteger(metrics.height) &&
    typeof metrics.bestBlockHash === "string" &&
    /^[a-f0-9]{64}$/iu.test(metrics.bestBlockHash) &&
    Number.isSafeInteger(metrics.peerCount) &&
    typeof metrics.difficulty === "number" &&
    Number.isFinite(metrics.difficulty) &&
    metrics.difficulty > 0;
}

export function NetworkLiveMetrics({ locale }: { locale: Locale }) {
  const [metrics, setMetrics] = useState<LiveMetrics | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/explorer?type=overview", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("unavailable");
        const value: unknown = await response.json();
        if (!isLiveMetrics(value)) throw new Error("invalid-response");
        setMetrics(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  const status = metrics
    ? tx(locale, "Explorer connected")
    : tx(locale, failed ? "Explorer temporarily unavailable" : "Loading current Mainnet data…");
  const values = metrics
    ? [
        metrics.height.toLocaleString(locale),
        metrics.bestBlockHash,
        metrics.peerCount.toLocaleString(locale),
        metrics.difficulty.toLocaleString(locale, { maximumFractionDigits: 8 }),
      ]
    : ["—", "—", "—", "—"];
  const labels = ["Chain height", "Best block", "Connected peers", "Difficulty"] as const;
  const icons = ["height", "network", "terminal", "clock"] as const;

  return (
    <>
      <div className="network-dashboard__header">
        <div>
          <p className="mono">{tx(locale, "LIVE MAINNET DATA")}</p>
          <h2>{status}</h2>
        </div>
        <StatusPill tone={metrics ? "live" : failed ? "warning" : "pending"}>{status}</StatusPill>
      </div>
      <div className="network-dashboard__metrics">
        {labels.map((label, index) => (
          <div className="network-metric" key={label}>
            <span className="network-metric__icon">
              <Icon name={icons[index]} size={18} />
            </span>
            <span className="network-metric__label">{tx(locale, label)}</span>
            <span className={`network-metric__value${index === 1 ? " mono explorer-hash" : ""}`}>
              {values[index]}
            </span>
            <span className="network-metric__state">{status}</span>
          </div>
        ))}
      </div>
    </>
  );
}
