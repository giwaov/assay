"use client";

import { useCallback, useEffect, useState } from "react";
import {
  formatCents,
  formatExactUsd,
  formatPct,
  formatSignedUsd,
  formatUsd,
  shortAddress,
} from "@/lib/format";
import type {
  PortfolioRiskAudit,
  PortfolioRiskRating,
  PositionRiskStatus,
  TraderSummary,
  WalletTokenBalance,
} from "@/lib/types";
import { AnimatedNumber } from "./AnimatedNumber";
import { DataAttributionPill, HackathonBadge } from "./CoinStatsBrand";
import { ArrowRightIcon, CheckIcon, EmptyLedgerArt, LinkIcon } from "./Icons";
import { PortfolioSkeleton } from "./Skeletons";
import { useToast } from "./Toast";
import { InfoTooltip } from "./Tooltip";

interface PortfolioApiPayload {
  success: boolean;
  address: string;
  profile: TraderSummary | null;
  audit: PortfolioRiskAudit;
  polygonCollateral: {
    tokens: WalletTokenBalance[];
    totalUsd: number;
  };
  fetchedAt: string;
}

interface SampleWallet {
  address: string;
  label: string;
  positionsValue: number;
}

function ratingStamp(r: PortfolioRiskRating): string {
  if (r === "HEALTHY") return "stamp stamp-pass";
  if (r === "LIQUIDITY_TRAP" || r === "SMART_MONEY_OPPOSED") return "stamp stamp-fail";
  return "stamp stamp-warn";
}

function ratingBanner(r: PortfolioRiskRating): string {
  if (r === "HEALTHY") return "autopsy-banner autopsy-banner-pass";
  if (r === "LIQUIDITY_TRAP" || r === "SMART_MONEY_OPPOSED") {
    return "autopsy-banner autopsy-banner-fail";
  }
  return "autopsy-banner autopsy-banner-warn";
}

function posRiskStamp(status: PositionRiskStatus): string {
  if (status === "CLEAR") return "stamp stamp-pass";
  if (status === "LIQUIDITY_TRAP" || status === "SMART_MONEY_OPPOSED") {
    return "stamp stamp-fail";
  }
  return "stamp stamp-warn";
}

export function PortfolioAuditView({
  initialWallet,
  onWalletChange,
  onInspectForensics,
}: {
  initialWallet?: string | null;
  onWalletChange?: (addr: string | null) => void;
  onInspectForensics?: (addr: string) => void;
}) {
  const { pushToast } = useToast();
  const [addressInput, setAddressInput] = useState<string>(initialWallet ?? "");
  const [activeWallet, setActiveWallet] = useState<string | null>(
    initialWallet && /^0x[a-fA-F0-9]{40}$/.test(initialWallet) ? initialWallet : null
  );
  const [samples, setSamples] = useState<SampleWallet[]>([]);
  const [payload, setPayload] = useState<PortfolioApiPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // Load 4 live active wallets from CoinStats skill cohort as zero-friction demo presets
  useEffect(() => {
    let cancelled = false;
    fetch("/api/traders?board=score")
      .then((r) => r.json())
      .then((json) => {
        if (cancelled || !json.success) return;
        const rows: Array<{ trader: TraderSummary }> = json.traders ?? [];
        const picked = rows
          .filter((r) => (r.trader.positionsValue ?? 0) > 200)
          .slice(0, 4)
          .map((r) => ({
            address: r.trader.walletAddress,
            label:
              r.trader.displayName && !r.trader.displayName.startsWith("0x")
                ? r.trader.displayName
                : shortAddress(r.trader.walletAddress),
            positionsValue: r.trader.positionsValue ?? 0,
          }));
        setSamples(picked);
        if (!activeWallet && !initialWallet && picked.length > 0) {
          setActiveWallet(picked[0].address);
          setAddressInput(picked[0].address);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const runAudit = useCallback(async (addr: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/portfolio/${encodeURIComponent(addr)}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setPayload(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to audit wallet positions");
      setPayload(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeWallet) return;
    onWalletChange?.(activeWallet);
    runAudit(activeWallet);
  }, [activeWallet, runAudit, onWalletChange]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = addressInput.trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(cleaned)) {
      setError("Enter a valid 42-character Polymarket 0x EVM address.");
      return;
    }
    setActiveWallet(cleaned);
  };

  const handleCopyShareLink = () => {
    if (!activeWallet || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.search = new URLSearchParams({
      tab: "portfolio",
      wallet: activeWallet,
    }).toString();
    navigator.clipboard?.writeText(url.toString());
    setCopiedLink(true);
    pushToast("Deep-linked portfolio risk URL copied");
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const audit = payload?.audit;
  const displayName =
    payload?.profile?.displayName && !payload.profile.displayName.startsWith("0x")
      ? payload.profile.displayName
      : activeWallet
        ? shortAddress(activeWallet)
        : "Portfolio";

  return (
    <div>
      <section className="instrument-head">
        <div>
          <div className="instrument-kicker-row">
            <HackathonBadge />
            <DataAttributionPill label="CoinStats Positions, CLOB & Wallet API" />
          </div>
          <h1 className="instrument-title">
            Stress-test open Polymarket positions against live exit bids.
          </h1>
          <p className="instrument-lead">
            Paste any Polymarket 0x wallet to walk resting Polymarket CLOB bids for your real
            liquidation value, catch Smart Money opposition, and measure single-market concentration.
          </p>
        </div>
      </section>

      <section className="control-strip" aria-label="Portfolio wallet audit controls">
        <form onSubmit={handleSubmit} className="control-group" style={{ flex: 1 }}>
          <label htmlFor="portfolio-wallet-input" className="control-label">
            Polymarket 0x wallet
          </label>
          <input
            id="portfolio-wallet-input"
            type="text"
            className="search-box mono"
            style={{ minWidth: 280, flex: "1 1 360px", maxWidth: 440, fontSize: 12.5 }}
            placeholder="0x… (paste any Polymarket wallet)"
            value={addressInput}
            onChange={(e) => setAddressInput(e.target.value)}
          />
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? "Walking live exit bids…" : "Audit open positions"}
          </button>
        </form>

        {samples.length > 0 && (
          <div className="control-group">
            <span className="control-label">Live wallets</span>
            <div className="pill-row">
              {samples.map((s) => (
                <button
                  key={s.address}
                  type="button"
                  className="pill-btn"
                  aria-pressed={activeWallet?.toLowerCase() === s.address.toLowerCase()}
                  onClick={() => {
                    setAddressInput(s.address);
                    setActiveWallet(s.address);
                  }}
                >
                  {s.label} ({formatUsd(s.positionsValue)})
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="error-note" role="alert">
          <strong>Portfolio audit error:</strong> {error}
        </div>
      )}

      {loading && !payload && <PortfolioSkeleton />}

      {payload && audit && (
        <section className="autopsy-sheet" aria-label="Portfolio risk clearing sheet">
          <div className={ratingBanner(audit.riskRating)}>
            <div className="autopsy-banner-top">
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className={ratingStamp(audit.riskRating)}>{audit.riskLabel}</span>
                <span className="mono" style={{ fontSize: 12, color: "var(--color-muted)" }}>
                  {payload.address}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="btn-secondary" onClick={handleCopyShareLink}>
                  {copiedLink ? <CheckIcon size={13} /> : <LinkIcon size={13} />}
                  <span>{copiedLink ? "Copied link" : "Share"}</span>
                </button>
                {onInspectForensics && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => onInspectForensics(payload.address)}
                  >
                    <span>Whale forensics</span>
                    <ArrowRightIcon size={13} />
                  </button>
                )}
              </div>
            </div>
            <h2 className="autopsy-title">{displayName} — Open Position Clearing Audit</h2>
            <p className="autopsy-ruling">{audit.ruling}</p>
          </div>

          <div className="sheet-band">
            <div className="band-head">
              <h3 className="band-title">Mark-to-market vs. live CLOB exit liquidity</h3>
              <span className="band-meta">
                {audit.clobAuditedCount} of {audit.openCount} active positions bid-walked live
              </span>
            </div>

            <div className="stat-strip">
              <div className="stat-block">
                <span className="stat-block-label">Open mark value</span>
                <div className="stat-block-val">
                  <AnimatedNumber value={audit.totalPaperValueUsd} format={(n) => formatUsd(n)} />
                </div>
                <div className="stat-block-sub">
                  {audit.openCount} active positions · Unrealized{" "}
                  {formatSignedUsd(audit.totalUnrealizedPnlUsd, 0)}
                </div>
              </div>

              <div className="stat-block">
                <span className="stat-block-label">
                  <span>Realizable CLOB exit</span>
                  <InfoTooltip text="Exact cash proceeds computed by walking live resting Polymarket bids downward across the top 6 largest open positions." />
                </span>
                <div className="stat-block-val">
                  {audit.clobAuditedCount > 0 ? (
                    <AnimatedNumber value={audit.auditedRealizableUsd} format={(n) => formatUsd(n)} />
                  ) : (
                    "—"
                  )}
                </div>
                <div className="stat-block-sub">
                  vs. {formatUsd(audit.auditedPaperValueUsd)} mark on top {audit.clobAuditedCount}{" "}
                  books
                </div>
              </div>

              <div className="stat-block">
                <span className="stat-block-label">
                  <span>Exit slippage haircut</span>
                  <InfoTooltip text="Immediate liquidation loss relative to mark-to-market value if exited into current resting CLOB bids." />
                </span>
                <div
                  className={`stat-block-val ${
                    audit.exitHaircutPct >= 8
                      ? "metric-v-fail"
                      : audit.exitHaircutPct >= 2
                        ? "metric-v-warn"
                        : "metric-v-pass"
                  }`}
                >
                  {audit.totalExitHaircutUsd > 0.5 ? (
                    <AnimatedNumber
                      value={audit.totalExitHaircutUsd}
                      format={(n) => `-${formatExactUsd(n, 0)}`}
                    />
                  ) : (
                    "$0"
                  )}
                </div>
                <div className="stat-block-sub">
                  -{audit.exitHaircutPct.toFixed(1)}% liquidation impact on bids
                </div>
              </div>

              <div className="stat-block">
                <span className="stat-block-label">Concentration & opposition</span>
                <div
                  className={`stat-block-val ${
                    audit.smartMoneyOpposedCount > 0
                      ? "metric-v-fail"
                      : audit.largestPositionPct >= 50
                        ? "metric-v-warn"
                        : "metric-v-pass"
                  }`}
                >
                  {audit.largestPositionPct.toFixed(0)}% top
                </div>
                <div className="stat-block-sub">
                  {audit.smartMoneyOpposedCount} opposed by Smart Money · Polygon{" "}
                  {formatUsd(payload.polygonCollateral.totalUsd)}
                </div>
              </div>
            </div>
          </div>

          <div className="sheet-band">
            <div className="band-head">
              <h3 className="band-title">Per-position exit liquidity & Smart Money audit</h3>
              <span className="band-meta">Sorted by largest open USD exposure</span>
            </div>

            {audit.positions.length === 0 ? (
              <div className="empty-state">
                <EmptyLedgerArt />
                <div className="empty-state-title">No active open positions</div>
                <p className="empty-state-sub">
                  This wallet holds no active Polymarket positions above $0.01 right now. Try one
                  of the live wallets above.
                </p>
              </div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Market & clearing note</th>
                      <th>Side</th>
                      <th className="num">Mark USD</th>
                      <th className="num">CLOB exit</th>
                      <th className="num">Exit slip</th>
                      <th>Smart Money</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audit.positions.map((pos) => (
                      <tr key={`${pos.marketSlug}-${pos.outcome}`}>
                        <td style={{ minWidth: 250 }}>
                          <div style={{ fontWeight: 500, color: "var(--color-ink)" }}>
                            {pos.marketTitle}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--color-muted)", marginTop: 2 }}>
                            {pos.riskNote}
                          </div>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <span className="mono">
                            {pos.outcome} @ {formatCents(pos.currentPrice, 1)}
                          </span>
                          <div style={{ fontSize: 11.5, color: "var(--color-muted)" }}>
                            {Math.round(pos.size).toLocaleString()} sh ({pos.portfolioSharePct.toFixed(1)}%)
                          </div>
                        </td>
                        <td className="num">
                          <div>{formatExactUsd(pos.paperValueUsd, 0)}</div>
                          <div
                            style={{
                              fontSize: 11.5,
                              color:
                                pos.cashPnlUsd >= 0 ? "var(--color-pass)" : "var(--color-fail)",
                            }}
                          >
                            {formatSignedUsd(pos.cashPnlUsd, 0)} ({formatPct(pos.percentPnl, 0)})
                          </div>
                        </td>
                        <td className="num">
                          {pos.bidWalk ? (
                            <>
                              <div>{formatExactUsd(pos.realizableValueUsd, 0)}</div>
                              <div style={{ fontSize: 11.5, color: "var(--color-muted)" }}>
                                {pos.bidWalk.levelsSwept} bid lvl ·{" "}
                                {formatCents(pos.bidWalk.exitVwap, 1)}
                              </div>
                            </>
                          ) : (
                            <span style={{ color: "var(--color-muted)" }}>Mark est.</span>
                          )}
                        </td>
                        <td
                          className={`num ${
                            pos.exitHaircutPct >= 8
                              ? "metric-v-fail"
                              : pos.exitHaircutPct >= 2
                                ? "metric-v-warn"
                                : "metric-v-pass"
                          }`}
                        >
                          {pos.bidWalk
                            ? `-${pos.exitHaircutPct.toFixed(1)}% (${pos.bidWalk.exitSlippageBps.toFixed(0)} bps)`
                            : "—"}
                        </td>
                        <td style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                          {pos.smartMoneySignal ? (
                            <span
                              className={
                                pos.smartMoneyOpposed ? "metric-v-fail" : "metric-v-pass"
                              }
                            >
                              {pos.smartMoneySignal.replace(/_/g, " ")}
                            </span>
                          ) : (
                            <span style={{ color: "var(--color-muted)" }}>No signal</span>
                          )}
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <span className={posRiskStamp(pos.riskStatus)}>{pos.riskLabel}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {payload.polygonCollateral.tokens.length > 0 && (
            <div className="sheet-band">
              <div className="band-head">
                <h3 className="band-title">On-chain Polygon collateral (CoinStats Wallet API)</h3>
                <span className="band-meta">
                  Total verified balance: {formatExactUsd(payload.polygonCollateral.totalUsd, 2)}
                </span>
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {payload.polygonCollateral.tokens.slice(0, 6).map((t) => (
                  <div
                    key={`${t.coinId}-${t.symbol}`}
                    style={{
                      border: "1px solid var(--color-rule)",
                      backgroundColor: "var(--color-surface-subtle)",
                      padding: "6px 10px",
                      fontSize: 12.5,
                    }}
                  >
                    <strong>{t.symbol || t.name}</strong>{" "}
                    <span className="mono">{formatExactUsd(t.usdValue, 2)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
