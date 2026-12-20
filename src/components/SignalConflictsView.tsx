"use client";

import { useCallback, useEffect, useState } from "react";
import { formatCents, formatExactUsd, formatPct, formatUsd } from "@/lib/format";
import { walkAskBookByUsd } from "@/lib/execution-engine";
import type { MarketOrderBookResponse, MarketSignalRow } from "@/lib/types";
import { ClobDepthLadder } from "./Charts";
import { DataAttributionPill, HackathonBadge } from "./CoinStatsBrand";
import { CloseIcon, ExternalLinkIcon, RefreshIcon } from "./Icons";
import { LedgerSkeleton } from "./Skeletons";
import { useToast } from "./Toast";
import { InfoTooltip } from "./Tooltip";

interface SignalsPayload {
  success: boolean;
  computedAt: string;
  counts: {
    total: number;
    conflicts: number;
    aligned: number;
    insufficient: number;
  };
  conflicts: MarketSignalRow[];
  aligned: MarketSignalRow[];
  insufficient: MarketSignalRow[];
  macro: {
    coins: Array<{
      id: string;
      symbol: string;
      name: string;
      icon?: string;
      price: number;
      priceChange1d: number;
      priceChange1w: number;
    }>;
    globalMarket: {
      marketCap: number;
      volume: number;
      btcDominance: number;
      marketCapChange: number;
    } | null;
    fearGreed: { value: number; classification: string } | null;
    news: Array<{ id: string; title: string; source: string; link: string; feedDate: number }>;
  };
}

function signalTone(sig: string): string {
  if (/BULLISH|STRONG_YES|WEAK_YES/i.test(sig)) return "stamp stamp-pass";
  if (/BEARISH|STRONG_NO|WEAK_NO/i.test(sig)) return "stamp stamp-fail";
  return "stamp stamp-neutral";
}

function prettySignal(sig: string): string {
  return sig.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

function prettyRecommendation(rec: string): string {
  if (rec === "STRONG_BUY") return "Yes: Strong buy";
  if (rec === "BUY") return "Yes: Buy";
  if (rec === "STRONG_SELL") return "No: Strong buy";
  if (rec === "SELL") return "No: Buy";
  return prettySignal(rec);
}

function formatRejectionReason(reason: string | null | undefined): string {
  if (!reason) return "Below threshold";
  const volMatch = reason.match(/signal volume\s+([\d.]+)\s*<\s*([\d.]+)/i);
  if (volMatch) {
    const actual = Math.round(Number(volMatch[1])).toLocaleString("en-US");
    const min = Math.round(Number(volMatch[2])).toLocaleString("en-US");
    return `Volume $${actual} (< $${min} min)`;
  }
  const walMatch = reason.match(/(\d+)\s+distinct wallet/i);
  if (walMatch) {
    return `${walMatch[1]} wallet (min 2 required)`;
  }
  return reason;
}

export function SignalConflictsView() {
  const { pushToast } = useToast();
  const [data, setData] = useState<SignalsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [inspectSlug, setInspectSlug] = useState<string | null>(null);
  const [inspectQuestion, setInspectQuestion] = useState<string>("");
  const [inspectBook, setInspectBook] = useState<MarketOrderBookResponse | null>(null);
  const [loadingBook, setLoadingBook] = useState(false);

  const loadSignals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/signals");
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load signals");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSignals();
  }, [loadSignals]);

  const handleInspectBook = async (row: MarketSignalRow) => {
    setInspectSlug(row.slug);
    setInspectQuestion(row.question);
    setInspectBook(null);
    setLoadingBook(true);
    try {
      const res = await fetch(`/api/audit?pmSlug=${encodeURIComponent(row.slug)}`);
      const json = await res.json();
      if (json.success && json.orderBook) {
        setInspectBook(json.orderBook);
      }
    } finally {
      setLoadingBook(false);
    }
  };

  return (
    <div>
      <section className="instrument-head">
        <div>
          <div className="instrument-kicker-row">
            <HackathonBadge />
            <DataAttributionPill label="CoinStats Signals & Market Data" />
          </div>
          <h1 className="instrument-title">
            See when big-money whales and smart money bet opposite sides.
          </h1>
          <p className="instrument-lead">
            Raw whale volume misleads when historically sharp wallets fade the move. Assay separates
            active whale-versus-smart-money conflicts from aligned conviction and single-wallet noise.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            loadSignals();
            pushToast("Refreshing live CoinStats market signals…", "info");
          }}
          disabled={loading}
        >
          <RefreshIcon size={13} />
          <span>{loading ? "Updating…" : "Refresh signals"}</span>
        </button>
      </section>

      {/* Macro & Crypto Anchor Bar with authentic CoinStats coin logos */}
      {data?.macro && (
        <section className="macro-strip" aria-label="Live CoinStats macro and crypto anchor">
          {data.macro.coins.slice(0, 3).map((c) => (
            <div key={c.id} className="tally-cell">
              <span className="tally-label">
                {c.icon && (
                  <img
                    src={c.icon}
                    alt={c.symbol}
                    className="coin-avatar"
                    width={18}
                    height={18}
                  />
                )}
                <span>
                  {c.name} ({c.symbol})
                </span>
              </span>
              <div className="tally-value">{formatExactUsd(c.price, c.price > 500 ? 0 : 2)}</div>
              <div
                className={`tally-sub mono ${
                  c.priceChange1d >= 0 ? "metric-v-pass" : "metric-v-fail"
                }`}
              >
                24h {formatPct(c.priceChange1d, 2, true)}
              </div>
            </div>
          ))}
          {data.macro.globalMarket && (
            <div className="tally-cell">
              <span className="tally-label">Crypto market cap</span>
              <div className="tally-value">{formatUsd(data.macro.globalMarket.marketCap)}</div>
              <div className="tally-sub mono">
                BTC dom {data.macro.globalMarket.btcDominance.toFixed(1)}%
              </div>
            </div>
          )}
          {data.macro.fearGreed && (
            <div className="tally-cell">
              <span className="tally-label">Fear & Greed index</span>
              <div
                className={`tally-value ${
                  data.macro.fearGreed.value <= 25
                    ? "metric-v-fail"
                    : data.macro.fearGreed.value >= 75
                      ? "metric-v-pass"
                      : ""
                }`}
              >
                {data.macro.fearGreed.value} / 100
              </div>
              <div className="tally-sub">{data.macro.fearGreed.classification}</div>
            </div>
          )}
        </section>
      )}

      {error && (
        <div className="error-note" role="alert">
          <strong>Signal feed error:</strong> {error}
        </div>
      )}

      {loading && !data ? (
        <div className="signal-columns">
          <div className="ledger-panel">
            <LedgerSkeleton rows={4} />
          </div>
          <div className="ledger-panel">
            <LedgerSkeleton rows={4} />
          </div>
        </div>
      ) : data ? (
        <>
          <div className="signal-columns">
            {/* Left Column: Active Disagreements */}
            <section className="ledger-panel" aria-label="Whale vs smart money conflicts">
              <div className="ledger-head">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span>Active disagreements (whales vs. smart money)</span>
                  <InfoTooltip text="Markets where large-capital whales and historically high-ROI Smart Money wallets hold opposing directional convictions." />
                </span>
                <span className="stamp stamp-fail">{data.counts.conflicts} conflicts</span>
              </div>
              {data.conflicts.length === 0 ? (
                <div className="empty-note">
                  No active head-on whale vs. smart-money disagreements right now.
                </div>
              ) : (
                <div>
                  {data.conflicts.map((row) => (
                    <article key={row.conditionId} className="signal-row">
                      <div className="ledger-row-top">
                        <div>
                          <div className="ledger-question">{row.question}</div>
                          <div style={{ fontSize: 12, color: "var(--color-muted)", marginTop: 2 }}>
                            Yes priced at <span className="mono">{formatCents(row.currentPrice)}</span>{" "}
                            with {row.signalWallets} tracked wallets ({formatUsd(row.signalVolume)} signal vol)
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => handleInspectBook(row)}
                        >
                          Check book
                        </button>
                      </div>

                      <div className="signal-sides">
                        <div className="signal-side-box">
                          <div style={{ fontSize: 11.5, color: "var(--color-muted)" }}>
                            Whale capital
                          </div>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              marginTop: 4,
                              gap: 8,
                            }}
                          >
                            <span className={signalTone(row.whaleSignal)}>
                              {prettySignal(row.whaleSignal)}
                            </span>
                            <span className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                              {formatUsd(row.whaleVolume)}
                            </span>
                          </div>
                        </div>

                        <div className="signal-side-box">
                          <div style={{ fontSize: 11.5, color: "var(--color-muted)" }}>
                            Smart-money wallets
                          </div>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              marginTop: 4,
                              gap: 8,
                            }}
                          >
                            <span className={signalTone(row.smartMoneySignal)}>
                              {prettySignal(row.smartMoneySignal)}
                            </span>
                            <span className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                              {formatUsd(row.smartMoneyVolume)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Right Column: Aligned Conviction + Filtered Low-Confidence Noise */}
            <div style={{ display: "grid", gap: 16 }}>
              <section className="ledger-panel" aria-label="Aligned whale and smart money conviction">
                <div className="ledger-head">
                  <span>Aligned conviction (sufficient depth & wallets)</span>
                  <span className="stamp stamp-pass">{data.counts.aligned} markets</span>
                </div>
                {data.aligned.length === 0 ? (
                  <div className="empty-note">No aligned signals meet depth thresholds now.</div>
                ) : (
                  <div>
                    {data.aligned.slice(0, 8).map((row) => (
                      <article key={row.conditionId} className="signal-row">
                        <div className="ledger-row-top">
                          <div>
                            <div className="ledger-question">{row.question}</div>
                            <div style={{ fontSize: 12, color: "var(--color-muted)", marginTop: 2 }}>
                              Yes {formatCents(row.currentPrice)}, {row.signalWallets} wallets,{" "}
                              {formatUsd(row.signalVolume)} signal volume
                            </div>
                          </div>
                          <span
                            className={
                              row.recommendation.includes("BUY")
                                ? "stamp stamp-pass"
                                : "stamp stamp-fail"
                            }
                          >
                            {prettyRecommendation(row.recommendation)}
                          </span>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <span className={signalTone(row.whaleSignal)}>
                              Whales: {prettySignal(row.whaleSignal)}
                            </span>
                            <span className={signalTone(row.smartMoneySignal)}>
                              Smart: {prettySignal(row.smartMoneySignal)}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => handleInspectBook(row)}
                          >
                            Check book
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              {/* Filtered Low-Confidence Noise */}
              <section className="ledger-panel" aria-label="Filtered low-confidence whale signals">
                <div className="ledger-head">
                  <span>Filtered noise (insufficient wallet diversity or volume)</span>
                  <span className="stamp stamp-warn">{data.counts.insufficient} filtered</span>
                </div>
                <div style={{ padding: "8px 14px 12px" }}>
                  <p style={{ fontSize: 12.5, color: "var(--color-muted)", marginBottom: 8 }}>
                    These markets triggered raw whale alerts but failed CoinStats diversity checks
                    (&lt;$10K signal volume or single wallet).
                  </p>
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Market</th>
                          <th>Rejection reason</th>
                          <th className="num">Yes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.insufficient.slice(0, 6).map((row) => (
                          <tr key={row.conditionId}>
                            <td style={{ fontSize: 12.5 }}>{row.question}</td>
                            <td className="mono" style={{ fontSize: 11.5, color: "var(--color-warn)", whiteSpace: "nowrap" }}>
                              {formatRejectionReason(row.insufficientReason)}
                            </td>
                            <td className="num">{formatCents(row.currentPrice)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            </div>
          </div>

          {/* Live CoinStats News Rail */}
          {data.macro.news.length > 0 && (
            <section
              className="ledger-panel"
              style={{ marginTop: 16 }}
              aria-label="Live CoinStats news wire"
            >
              <div className="ledger-head">
                <span>Live CoinStats crypto wire</span>
                <span style={{ fontSize: 12, fontWeight: 400, color: "var(--color-muted)" }}>
                  Context for crypto-linked binary contracts
                </span>
              </div>
              <div style={{ padding: "6px 14px" }}>
                {data.macro.news.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      gap: 14,
                      padding: "8px 0",
                      borderBottom: "1px solid var(--color-rule)",
                      fontSize: 13,
                    }}
                  >
                    <a
                      href={item.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                    >
                      <span>{item.title}</span>
                      <ExternalLinkIcon size={11} />
                    </a>
                    <span style={{ fontSize: 12, color: "var(--color-muted)", whiteSpace: "nowrap" }}>
                      {item.source}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      ) : null}

      {/* Live Orderbook Quick-Inspect Drawer */}
      {inspectSlug && (
        <div
          className="drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Live order book inspection"
          onClick={() => setInspectSlug(null)}
        >
          <div className="drawer-pane" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <h2 style={{ fontFamily: "var(--font-display)", fontSize: 19, fontWeight: 400 }}>
                  Live Polymarket CLOB depth
                </h2>
                <div style={{ fontSize: 12.5, color: "var(--color-muted)", marginTop: 2 }}>
                  {inspectQuestion}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setInspectSlug(null)}
                aria-label="Close order book drawer"
              >
                <CloseIcon size={15} />
              </button>
            </div>
            <div className="drawer-body">
              {loadingBook ? (
                <p style={{ fontSize: 13, color: "var(--color-muted)" }}>
                  Fetching live CLOB bids & asks from CoinStats…
                </p>
              ) : inspectBook ? (
                (() => {
                  const yesWalk = walkAskBookByUsd(inspectBook.books.yes.asks, 2500);
                  const noWalk = walkAskBookByUsd(inspectBook.books.no.asks, 2500);

                  return (
                    <>
                      <div>
                        <div className="band-head">
                          <h3 className="band-title">YES asks ($2,500 taker stress test)</h3>
                          <span className="mono" style={{ fontSize: 12, color: "var(--color-muted)" }}>
                            VWAP {formatCents(yesWalk.vwapPrice)} (+{yesWalk.slippageBps.toFixed(0)} bps)
                          </span>
                        </div>
                        <p style={{ fontSize: 12, color: "var(--color-ink-secondary)", marginBottom: 8 }}>
                          Filled {Math.round(yesWalk.filledContracts).toLocaleString()} contracts for{" "}
                          {formatExactUsd(yesWalk.spentUsd, 0)} across {yesWalk.levelsSwept} levels.
                          {yesWalk.budgetExhausted
                            ? ` Top 25 book levels only hold ${formatExactUsd(yesWalk.spentUsd, 0)} of the $2,500 target.`
                            : ""}
                        </p>
                        <ClobDepthLadder walk={yesWalk} sideLabel="YES" />
                      </div>
                      <div style={{ borderTop: "1px solid var(--color-rule)", paddingTop: 14 }}>
                        <div className="band-head">
                          <h3 className="band-title">NO asks ($2,500 taker stress test)</h3>
                          <span className="mono" style={{ fontSize: 12, color: "var(--color-muted)" }}>
                            VWAP {formatCents(noWalk.vwapPrice)} (+{noWalk.slippageBps.toFixed(0)} bps)
                          </span>
                        </div>
                        <p style={{ fontSize: 12, color: "var(--color-ink-secondary)", marginBottom: 8 }}>
                          Filled {Math.round(noWalk.filledContracts).toLocaleString()} contracts for{" "}
                          {formatExactUsd(noWalk.spentUsd, 0)} across {noWalk.levelsSwept} levels.
                          {noWalk.budgetExhausted
                            ? ` Top 25 book levels only hold ${formatExactUsd(noWalk.spentUsd, 0)} of the $2,500 target.`
                            : ""}
                        </p>
                        <ClobDepthLadder walk={noWalk} sideLabel="NO" />
                      </div>
                    </>
                  );
                })()
              ) : (
                <p style={{ fontSize: 13, color: "var(--color-muted)" }}>
                  Order book unavailable for this contract.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
