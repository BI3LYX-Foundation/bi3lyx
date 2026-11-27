"use client";

import { useEffect, useState, type FormEvent } from "react";
import { StatusPill } from "@/components/StatusPill";
import { tx } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/routing";

type IndexStatus = {
  chainHeight: number;
  indexedHeight: number;
  initialBlockDownload: boolean;
  peerCount: number | null;
  networkHashps: number | null;
  updatedAt: number;
  isFresh: boolean;
};

type AddressHistory = {
  txid: string;
  block_height: number;
  received_sats: number;
  sent_sats: number;
};

type AddressResult = {
  address: string;
  total_received_sats: number;
  total_sent_sats: number;
  balance_sats: number;
  transaction_count: number;
  hasMore: boolean;
  offset: number;
  history: AddressHistory[];
};

type IndexedBlock = {
  height: number;
  hash: string;
  timestamp: number;
  sizeBytes: number;
  difficulty: number;
  coinbaseRewardSats: number;
  transactionCount: number;
};

type DailyStat = {
  day: string;
  blocks: number;
  transactions: number;
  average_difficulty: number;
  coinbase_reward_sats: number;
};

type MiningReward = {
  address: string;
  reward_sats: number;
  blocks_mined: number;
};

type Mempool = {
  size: number;
  updatedAt: number | null;
  transactions: Array<{ txid: string; time: number; vsize: number; fee_sats: number | null }>;
};

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error("explorer-index-unavailable");
  return response.json() as Promise<T>;
}

function formatBI3(satoshis: number, locale: Locale): string {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 8 }).format(satoshis / 100_000_000)} BI3`;
}

export function ExplorerIndexedData({ locale }: { locale: Locale }) {
  const [status, setStatus] = useState<IndexStatus | null>(null);
  const [blocks, setBlocks] = useState<IndexedBlock[]>([]);
  const [hasMoreBlocks, setHasMoreBlocks] = useState(false);
  const [mempool, setMempool] = useState<Mempool | null>(null);
  const [stats, setStats] = useState<DailyStat[]>([]);
  const [rewards, setRewards] = useState<MiningReward[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const [address, setAddress] = useState("");
  const [addressResult, setAddressResult] = useState<AddressResult | null>(null);
  const [addressError, setAddressError] = useState(false);
  const [addressLoading, setAddressLoading] = useState(false);
  const t = (source: string) => tx(locale, source);

  useEffect(() => {
    let active = true;
    Promise.all([
      getJson<IndexStatus | null>("/api/explorer?type=index-status"),
      getJson<IndexedBlock[]>("/api/explorer?type=blocks&limit=20"),
      getJson<Mempool>("/api/explorer?type=mempool"),
      getJson<DailyStat[]>("/api/explorer?type=stats&days=30"),
      getJson<MiningReward[]>("/api/explorer?type=mining-rewards&days=30"),
    ]).then(([nextStatus, nextBlocks, nextMempool, nextStats, nextRewards]) => {
      if (!active) return;
      setStatus(nextStatus ? {
        ...nextStatus,
        isFresh: Date.now() - nextStatus.updatedAt < 60_000,
      } : null);
      setBlocks(nextBlocks);
      setHasMoreBlocks(nextBlocks.length === 20);
      setMempool(nextMempool);
      setStats(nextStats);
      setRewards(nextRewards);
    }).catch(() => {
      if (active) setUnavailable(true);
    });
    return () => { active = false; };
  }, []);

  async function loadAddress(offset = 0) {
    setAddressError(false);
    setAddressLoading(true);
    try {
      const params = new URLSearchParams({ type: "address", address: address.trim(), limit: "50", offset: String(offset) });
      const result = await getJson<AddressResult>(`/api/explorer?${params.toString()}`);
      setAddressResult(offset === 0 || !addressResult
        ? result
        : { ...result, history: [...addressResult.history, ...result.history] });
    } catch {
      setAddressError(true);
    } finally {
      setAddressLoading(false);
    }
  }

  async function submitAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await loadAddress();
  }

  async function loadOlderBlocks() {
    const before = blocks.at(-1)?.height;
    if (before === undefined) return;
    try {
      const older = await getJson<IndexedBlock[]>(`/api/explorer?type=blocks&before=${before}&limit=20`);
      setBlocks((current) => [...current, ...older]);
      setHasMoreBlocks(older.length === 20);
    } catch {
      setUnavailable(true);
    }
  }

  const maxTransactions = Math.max(1, ...stats.map((item) => item.transactions));
  const indexCaughtUp = status !== null &&
    status.indexedHeight >= status.chainHeight &&
    !status.initialBlockDownload &&
    status.isFresh;
  const indexLabel = status
    ? t(indexCaughtUp ? "Indexer up to date" : "Indexer catching up")
    : t("Indexer unavailable");
  const chartPoints = stats.map((item, index) => {
    const x = stats.length <= 1 ? 50 : (index / (stats.length - 1)) * 100;
    const y = 90 - (item.transactions / maxTransactions) * 80;
    return `${x},${y}`;
  }).join(" ");

  return (
    <section className="explorer-indexed" aria-label={t("Indexed explorer data")}>
      <div className="data-panel data-panel--wide">
        <div className="data-panel__header">
          <h2>{t("Explorer index")}</h2>
          <StatusPill tone={indexCaughtUp ? "live" : status ? "pending" : "warning"}>
            {indexLabel}
          </StatusPill>
        </div>
        {status ? (
          <div className="explorer-indexed__metrics">
            <p>{t("Indexed height")}: <strong>{status.indexedHeight.toLocaleString(locale)}</strong> / {status.chainHeight.toLocaleString(locale)}</p>
            <p>{t("Connected peers")}: <strong>{status.peerCount ?? "—"}</strong></p>
            <p>{t("Estimated network hashrate")}: <strong>{status.networkHashps === null ? "—" : `${status.networkHashps.toLocaleString(locale)} H/s`}</strong></p>
          </div>
        ) : (
          <p role="status">{t("Address, mempool, and historical data require the indexer service to be running.")}</p>
        )}
      </div>

      <div className="explorer-indexed__grid">
        <div className="data-panel">
          <h2>{t("Search BI3 address")}</h2>
          <form className="lookup-form" onSubmit={(event) => submitAddress(event)}>
            <label className="form-label" htmlFor="explorer-address">{t("BI3 Mainnet address")}</label>
            <div className="lookup-form__row">
              <input
                id="explorer-address"
                className="form-control"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                maxLength={90}
                autoComplete="off"
                spellCheck={false}
                required
              />
              <button type="submit" className="btn btn-brand" disabled={addressLoading}>
                {t(addressLoading ? "Searching…" : "Search address")}
              </button>
            </div>
          </form>
          {addressError && <p role="alert">{t("Address data is unavailable or the address is invalid.")}</p>}
          {addressResult && (
            <div className="explorer-indexed__address">
              <p className="mono explorer-hash">{addressResult.address}</p>
              <p>{t("Unspent balance (may include immature rewards)")}: <strong>{formatBI3(addressResult.balance_sats, locale)}</strong></p>
              <p>{t("Total received")}: {formatBI3(addressResult.total_received_sats, locale)}</p>
              <p>{t("Total sent")}: {formatBI3(addressResult.total_sent_sats, locale)}</p>
              <p>{t("Transactions")}: {addressResult.transaction_count.toLocaleString(locale)}</p>
              <ul className="explorer-transactions">
                {addressResult.history.map((item) => (
                  <li key={`${item.txid}:${item.block_height}`}>
                    <span>{t("Block")} {item.block_height}</span>
                    <code>{item.txid}</code>
                    <span>
                      +{formatBI3(item.received_sats, locale)} / −{formatBI3(item.sent_sats, locale)}
                    </span>
                  </li>
                ))}
              </ul>
              {addressResult.hasMore && (
                <button
                  type="button"
                  className="btn btn-outline-ink"
                  disabled={addressLoading}
                  onClick={() => void loadAddress(addressResult.offset + addressResult.history.length)}
                >
                  {t("Load older address activity")}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="data-panel">
          <div className="data-panel__header">
            <h2>{t("Mempool")}</h2>
            <StatusPill tone={mempool ? "live" : "pending"}>{mempool?.size.toLocaleString(locale) ?? "—"}</StatusPill>
          </div>
          {mempool?.transactions.map((item) => (
            <p className="mono explorer-hash" key={item.txid}>{item.txid}</p>
          ))}
          {mempool && mempool.size > mempool.transactions.length && (
            <p>{t("Showing the newest 100 indexed mempool entries.")}</p>
          )}
        </div>
      </div>

      <div className="explorer-indexed__grid">
        <div className="data-panel">
          <h2>{t("Recent indexed blocks")}</h2>
          {blocks.map((block) => (
            <article className="explorer-block" key={block.hash}>
              <strong>{t("Block")} {block.height}</strong>
              <p className="mono explorer-hash">{block.hash}</p>
              <p>{t("Transactions")}: {block.transactionCount} · {t("Size")}: {block.sizeBytes.toLocaleString(locale)} bytes</p>
              <p>{t("Difficulty")}: {block.difficulty.toLocaleString(locale, { maximumFractionDigits: 8 })}</p>
              <p>{t("Coinbase total (subsidy + fees)")}: {formatBI3(block.coinbaseRewardSats, locale)}</p>
              <time dateTime={new Date(block.timestamp * 1000).toISOString()}>
                {new Date(block.timestamp * 1000).toLocaleString(locale)}
              </time>
            </article>
          ))}
          {hasMoreBlocks && (
            <button type="button" className="btn btn-outline-ink" onClick={() => void loadOlderBlocks()}>
              {t("Load older blocks")}
            </button>
          )}
        </div>

        <div className="data-panel">
          <h2>{t("Transactions per day (30 days)")}</h2>
          {stats.length > 0 ? (
            <svg className="explorer-indexed__chart" viewBox="0 0 100 100" role="img" aria-label={t("Daily transaction activity chart")}>
              <polyline points={chartPoints} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
          ) : <p>{t("No indexed historical statistics are available yet.")}</p>}
          <p>{t("Last indexed day")}: {stats.at(-1)?.day ?? "—"}</p>
            <div className="explorer-indexed__stats">
              {stats.slice(-7).map((item) => (
                <p key={item.day}>
                  {item.day} · {item.blocks} {t("Blocs")} · {item.transactions} {t("Transactions")} ·
                  {" "}{t("Average difficulty")}: {item.average_difficulty.toLocaleString(locale, { maximumFractionDigits: 4 })} ·
                  {" "}{t("Daily coinbase rewards")}: {formatBI3(item.coinbase_reward_sats, locale)}
                </p>
              ))}
            </div>
            <h3>{t("Mining rewards by address")}</h3>
            {rewards.length > 0 ? rewards.slice(0, 10).map((reward) => (
              <p className="explorer-hash" key={reward.address}>
                {reward.address} · {formatBI3(reward.reward_sats, locale)} · {reward.blocks_mined} {t("Blocks mined")}
              </p>
            )) : <p>{t("No indexed historical statistics are available yet.")}</p>}
        </div>
      </div>
      {unavailable && status && <p className="explorer-address-note" role="status">{t("Address, mempool, and historical data require the indexer service to be running.")}</p>}
    </section>
  );
}
