"use client";

import { useEffect, useState, type FormEvent } from "react";
import { StatusPill } from "@/components/StatusPill";
import type { ExplorerBlock, ExplorerOverview } from "@/lib/explorer-service";
import { tx } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/routing";

type LookupResult =
  | ExplorerBlock
  | {
      txid: string;
      height: number;
      timestamp: number;
      confirmations: number;
      inputs: Array<{
        input: { coinbase?: string; txid?: string; vout?: number };
        previousOutput: { address: string | null; value_sats: number } | null;
      }>;
      outputs: Array<{ output: { n?: number }; valueSats: number | null; address: string | null }>;
    };

function isBlock(value: LookupResult): value is ExplorerBlock {
  return "transactions" in value;
}

function formatBI3(value: number, locale: Locale): string {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 8 }).format(value)} BI3`;
}

export function ExplorerLookup({ locale }: { locale: Locale }) {
  const [overview, setOverview] = useState<ExplorerOverview | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [lookupType, setLookupType] = useState<"block" | "transaction">("block");
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<LookupResult | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/explorer?type=overview", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("unavailable");
        return response.json() as Promise<ExplorerOverview>;
      })
      .then(setOverview)
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      });
    return () => controller.abort();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);
    setFeedback(null);
    const value = query.trim();
    const blockHash = /^[a-f0-9]{64}$/iu.test(value);
    const blockHeight = /^(0|[1-9]\d{0,7})$/u.test(value) && Number(value) <= 10_000_000;
    const transactionId = /^[a-f0-9]{64}$/iu.test(value);
    if (lookupType === "block" ? !blockHash && !blockHeight : !transactionId) {
      setFeedback(tx(locale, lookupType === "block"
        ? "Enter a block height or 64-character hash."
        : "Enter a 64-character transaction ID."));
      return;
    }

    setSearching(true);
    const params = lookupType === "block"
      ? new URLSearchParams(blockHash ? { type: "block", hash: value } : { type: "block", height: value })
      : new URLSearchParams({ type: "indexed-transaction", txid: value });
    try {
      const response = await fetch(`/api/explorer?${params.toString()}`);
      const data = await response.json() as LookupResult | { error?: string };
      if (!response.ok) {
        const error = "error" in data ? data.error : undefined;
        if (error === "Block not found.") throw new Error(tx(locale, "Block not found."));
        if (error === "Transaction not found in indexed data.") {
          throw new Error(tx(locale, "Transaction not found in indexed data."));
        }
        throw new Error(tx(locale, "Explorer data could not be loaded."));
      }
      setResult(data as LookupResult);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : tx(locale, "Explorer data could not be loaded."));
    } finally {
      setSearching(false);
    }
  }

  const statusText = overview
    ? tx(locale, "Explorer connected")
    : tx(locale, loadError ? "Explorer temporarily unavailable" : "Loading current Mainnet data…");

  return (
    <div className="explorer-lookup">
      <div className="explorer-lookup__header">
        <div>
          <p className="mono">{tx(locale, "Mainnet explorer")}</p>
          <h2>{statusText}</h2>
        </div>
        <StatusPill tone={overview ? "live" : loadError ? "warning" : "pending"}>
          {statusText}
        </StatusPill>
      </div>

      {overview ? (
        <>
          <div className="explorer-data-grid">
            <article className="data-panel">
              <h3>{tx(locale, "Chain height")}</h3>
              <p className="data-metric">{overview.height}</p>
            </article>
            <article className="data-panel data-panel--wide">
              <h3>{tx(locale, "Best block")}</h3>
              <p className="mono explorer-hash">{overview.bestBlockHash}</p>
            </article>
            <article className="data-panel">
              <h3>{tx(locale, "Connected peers")}</h3>
              <p className="data-metric">{overview.peerCount}</p>
            </article>
            <article className="data-panel">
              <h3>{tx(locale, "Difficulty")}</h3>
              <p className="data-metric">{overview.difficulty.toLocaleString(locale, { maximumFractionDigits: 8 })}</p>
            </article>
          </div>

          <div className="data-panel data-panel--wide">
            <div className="data-panel__header">
              <h3>{tx(locale, "Recent blocks")}</h3>
              <StatusPill tone="live">{overview.blocks.length}</StatusPill>
            </div>
            <p className="form-hint">
              {tx(locale, "Coinbase output totals are not a spendability or account-balance check; the Genesis reward is unspendable.")}
            </p>
            {overview.blocks.map((block) => (
              <article className="explorer-block" key={block.hash}>
                <div className="explorer-block__heading">
                  <strong>{tx(locale, "Block")} {block.height}</strong>
                  <time dateTime={new Date(block.timestamp * 1000).toISOString()}>
                    {new Date(block.timestamp * 1000).toLocaleString(locale)}
                  </time>
                </div>
                <p className="mono explorer-hash">{block.hash}</p>
                <p>{tx(locale, "Transactions")}: {block.transactionCount}</p>
                <p>{tx(locale, "Size")}: {block.sizeBytes.toLocaleString(locale)} bytes</p>
                <p>{tx(locale, "Difficulty")}: {block.difficulty.toLocaleString(locale, { maximumFractionDigits: 8 })}</p>
                <p>{tx(locale, "Coinbase total (subsidy + fees)")}: {formatBI3(block.coinbaseReward, locale)}</p>
                {block.transactionsTruncated && <p className="form-hint">{tx(locale, "Showing a maximum of 50 transactions per block.")}</p>}
                <ul className="explorer-transactions">
                  {block.transactions.map((transaction) => (
                    <li key={transaction.txid}>
                      <code>{transaction.txid}</code>
                      {transaction.isCoinbase && <span className="status-pill status-pill--live">{tx(locale, "Coinbase")}</span>}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </>
      ) : (
        <p role="status">{tx(locale, loadError ? "Explorer data could not be loaded." : "Loading current Mainnet data…")}</p>
      )}

      <div className="explorer-search">
        <div className="lookup-tabs" role="tablist" aria-label={tx(locale, "Search")}>
          <button type="button" role="tab" aria-selected={lookupType === "block"} onClick={() => {
            setLookupType("block"); setFeedback(null); setResult(null);
          }}>{tx(locale, "Search block")}</button>
          <button type="button" role="tab" aria-selected={lookupType === "transaction"} onClick={() => {
            setLookupType("transaction"); setFeedback(null); setResult(null);
          }}>{tx(locale, "Search transaction")}</button>
        </div>
        <form className="lookup-form" onSubmit={handleSubmit}>
          <label className="form-label" htmlFor="explorer-query">
            {tx(locale, lookupType === "block" ? "Block height or 64-character hash" : "64-character transaction ID")}
          </label>
          <div className="lookup-form__row">
            <input
              id="explorer-query"
              className="form-control"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              maxLength={64}
              autoComplete="off"
              spellCheck={false}
            />
            <button type="submit" className="btn btn-brand" disabled={searching}>
              {tx(locale, searching ? "Searching…" : "Search")}
            </button>
          </div>
        </form>

        {feedback && <p className="lookup-feedback__box lookup-feedback__box--error" role="alert">{feedback}</p>}
        {result && (
          <div className="data-panel" role="status">
            {isBlock(result) ? (
              <>
                <h3>{tx(locale, "Block")} {result.height}</h3>
                <p className="mono explorer-hash">{result.hash}</p>
                <p>{tx(locale, "Transactions")}: {result.transactionCount}</p>
                <p>{tx(locale, "Difficulty")}: {result.difficulty.toLocaleString(locale, { maximumFractionDigits: 8 })}</p>
                <p>{tx(locale, "Coinbase total (subsidy + fees)")}: {formatBI3(result.coinbaseReward, locale)}</p>
                  <p>{tx(locale, "Size")}: {result.sizeBytes.toLocaleString(locale)} bytes</p>
                  <p>{tx(locale, "Timestamp")}: {new Date(result.timestamp * 1000).toLocaleString(locale)}</p>
                {result.transactionsTruncated && <p className="form-hint">{tx(locale, "Showing a maximum of 50 transactions per block.")}</p>}
                {result.transactions.map((transaction) => <p className="mono explorer-hash" key={transaction.txid}>{transaction.txid}{transaction.isCoinbase ? ` · ${tx(locale, "Coinbase")}` : ""}</p>)}
              </>
            ) : (
              <>
                <h3>{tx(locale, "Transactions")}</h3>
                <p className="mono explorer-hash">{result.txid}</p>
                <p>{tx(locale, "Block")} {result.height}</p>
                <p>{tx(locale, "Confirmations")}: {result.confirmations.toLocaleString(locale)}</p>
                <h4>{tx(locale, "Inputs")}</h4>
                {result.inputs.map((item, index) => (
                  <p className="explorer-hash" key={`${item.input.txid ?? "coinbase"}:${item.input.vout ?? index}`}>
                    {item.input.coinbase
                      ? tx(locale, "Coinbase")
                      : `${item.previousOutput?.address ?? item.input.txid ?? "—"} · ${item.previousOutput ? formatBI3(item.previousOutput.value_sats / 100_000_000, locale) : "—"}`}
                  </p>
                ))}
                <h4>{tx(locale, "Outputs")}</h4>
                {result.outputs.map((item) => (
                  <p className="explorer-hash" key={item.output.n}>
                    {item.address ?? "—"} · {item.valueSats === null ? "—" : formatBI3(item.valueSats / 100_000_000, locale)}
                  </p>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
