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
  CopyabilityAssessment,
  TraderArchetype,
  TraderBestWorstPosition,
  TraderCategoryStat,
  TraderPosition,
  TraderScoreDetail,
  TraderSummary,
  TraderTrade,
  WalletTokenBalance,
} from "@/lib/types";
import { TraderEquityCurve } from "./Charts";
import { DataAttributionPill, HackathonBadge } from "./CoinStatsBrand";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  CheckIcon,
  EmptyLedgerArt,
  LinkIcon,
  WarnTriangleIcon,
} from "./Icons";
import { AutopsySheetSkeleton, LedgerSkeleton } from "./Skeletons";
import { useToast } from "./Toast";
import { InfoTooltip } from "./Tooltip";

interface TraderListRow {
  trader: TraderSummary;
  assessment: CopyabilityAssessment;
}

interface TraderDossierPayload {
  success: boolean;
  profile: TraderSummary;
  assessment: CopyabilityAssessment;
  scoreDetail: TraderScoreDetail | null;
  categories: TraderCategoryStat[];
  bestPositions: TraderBestWorstPosition[];
  worstPositions: TraderBestWorstPosition[];
  openPositions: TraderPosition[];
  trades: TraderTrade[];
  pnlHistory: Array<{ date: string; pnl: number }>;
  walletFootprint: {
    polygonTokens: WalletTokenBalance[];
    polygonTotalUsd: number;
    ethereumChecked: boolean;
    ethereumTokens: WalletTokenBalance[];
    ethereumTotalUsd: number;
  };
  fetchedAt: string;
}

function archetypeStamp(arch: TraderArchetype): string {
  if (arch === "COPYABLE_SPECIALIST") return "stamp stamp-pass";
  if (arch === "HFT_MARKET_MAKER" || arch === "BOND_SCALPER" || arch === "HOT_STREAK_LOSER") {
    return "stamp stamp-fail";
  }
  return "stamp stamp-warn";
}

function scoreBannerClass(score: number): string {
  if (score >= 65) return "autopsy-banner autopsy-banner-pass";
  if (score >= 45) return "autopsy-banner autopsy-banner-warn";
  return "autopsy-banner autopsy-banner-fail";
}

export function WhaleForensicsView({
  initialWallet,
  onWalletChange,
  onAuditPortfolio,
}: {
  initialWallet?: string | null;
  onWalletChange?: (addr: string | null) => void;
  onAuditPortfolio?: (addr: string) => void;
}) {
  const { pushToast } = useToast();
  const [board, setBoard] = useState<"pnl30d" | "score" | "pnl">("pnl30d");
  const [queryInput, setQueryInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");

  const [rows, setRows] = useState<TraderListRow[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedAddress, setSelectedAddress] = useState<string | null>(
    initialWallet && /^0x[a-fA-F0-9]{40}$/.test(initialWallet) ? initialWallet : null
  );
  const [dossier, setDossier] = useState<TraderDossierPayload | null>(null);
  const [loadingDossier, setLoadingDossier] = useState(false);
  const [dossierError, setDossierError] = useState<string | null>(null);
  const [checkingEth, setCheckingEth] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const loadTraders = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const qs = new URLSearchParams({ board });
      if (appliedQuery) qs.set("q", appliedQuery);
      const res = await fetch(`/api/traders?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      const list: TraderListRow[] = json.traders ?? [];
      setRows(list);
      if (list.length > 0) {
        setSelectedAddress((prev) => {
          if (prev && /^0x[a-fA-F0-9]{40}$/.test(prev)) return prev;
          return list[0].trader.walletAddress;
        });
      } else {
        setSelectedAddress((prev) =>
          prev && /^0x[a-fA-F0-9]{40}$/.test(prev) ? prev : null
        );
      }
    } catch (e) {
      setListError(e instanceof Error ? e.message : "Failed to load traders");
    } finally {
      setLoadingList(false);
    }
  }, [board, appliedQuery]);

  useEffect(() => {
    loadTraders();
  }, [loadTraders]);

  const fetchDossier = useCallback(async (addr: string, includeEth = false) => {
    if (!includeEth) {
      setLoadingDossier(true);
      setDossierError(null);
    } else {
      setCheckingEth(true);
    }
    try {
      const url = `/api/trader/${encodeURIComponent(addr)}${includeEth ? "?includeEth=true" : ""}`;
      const res = await fetch(url);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setDossier(json);
    } catch (e) {
      setDossierError(e instanceof Error ? e.message : "Failed to audit wallet");
    } finally {
      setLoadingDossier(false);
      setCheckingEth(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedAddress) {
      setDossier(null);
      return;
    }
    onWalletChange?.(selectedAddress);
    fetchDossier(selectedAddress, false);
  }, [selectedAddress, fetchDossier, onWalletChange]);

  const handleCopyShareLink = () => {
    if (!selectedAddress || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.search = new URLSearchParams({
      tab: "whales",
      wallet: selectedAddress,
    }).toString();
    navigator.clipboard?.writeText(url.toString());
    setCopiedLink(true);
    pushToast("Deep-linked whale forensics URL copied");
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = queryInput.trim();
    if (/^0x[a-fA-F0-9]{40}$/.test(cleaned)) {
      setSelectedAddress(cleaned);
    }
    setAppliedQuery(cleaned);
  };

  const assessment = dossier?.assessment;
  const profile = dossier?.profile;

  return (
    <div>
      <section className="instrument-head">
        <div>
          <div className="instrument-kicker-row">
            <HackathonBadge />
            <DataAttributionPill label="CoinStats 7-Endpoint Trader + Wallet API" />
          </div>
          <h1 className="instrument-title">
            Separate copyable forecasters from market-making bots.
          </h1>
          <p className="instrument-lead">
            Inspect any Polymarket leaderboard wallet or 0x address across trade cadence, real
            ROI, slippage survival, category concentration, and multi-chain wallet provenance.
          </p>
        </div>
      </section>

      <section className="control-strip" aria-label="Trader lookup and cohort filters">
        <div className="pill-row" role="group" aria-label="Trader cohort">
          <button
            type="button"
            className="pill-btn"
            aria-pressed={board === "pnl30d" && !appliedQuery}
            onClick={() => {
              setAppliedQuery("");
              setQueryInput("");
              setBoard("pnl30d");
            }}
          >
            30d PnL leaderboard (traps)
          </button>
          <button
            type="button"
            className="pill-btn"
            aria-pressed={board === "score" && !appliedQuery}
            onClick={() => {
              setAppliedQuery("");
              setQueryInput("");
              setBoard("score");
            }}
          >
            Highest skill score
          </button>
          <button
            type="button"
            className="pill-btn"
            aria-pressed={board === "pnl" && !appliedQuery}
            onClick={() => {
              setAppliedQuery("");
              setQueryInput("");
              setBoard("pnl");
            }}
          >
            All-time whales
          </button>
        </div>

        <form onSubmit={handleSearchSubmit} className="control-group">
          <input
            type="search"
            className="search-box"
            style={{ minWidth: 245 }}
            placeholder="0x address or handle…"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
          />
          <button type="submit" className="btn-primary">
            Audit wallet
          </button>
          {appliedQuery && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setQueryInput("");
                setAppliedQuery("");
              }}
            >
              Clear
            </button>
          )}
        </form>
      </section>

      {listError && (
        <div className="error-note" role="alert">
          <strong>Trader query error:</strong> {listError}
        </div>
      )}

      <div className="workbench-grid">
        {/* Left Pane: Audited Trader Directory */}
        <section className="ledger-panel" aria-label="Audited Polymarket traders">
          <div className="ledger-head">
            <span>
              {appliedQuery
                ? `Search results for "${appliedQuery}"`
                : board === "pnl30d"
                  ? "Top 30-day PnL leaderboard"
                  : board === "score"
                    ? "Top skill-scored wallets (25+ decided)"
                    : "Top all-time PnL whales"}
            </span>
            <span className="mono" style={{ fontSize: 12, fontWeight: 400 }}>
              {rows.length} wallets
            </span>
          </div>

          {loadingList ? (
            <LedgerSkeleton rows={6} />
          ) : rows.length === 0 ? (
            <div className="empty-state">
              <EmptyLedgerArt />
              <div className="empty-state-title">No matching traders found</div>
              <p className="empty-state-sub">
                Paste a full 42-character Polymarket 0x address or clear your search filter.
              </p>
            </div>
          ) : (
            <div className="ledger-list">
              {rows.map(({ trader, assessment: a }) => {
                const isSelected = selectedAddress === trader.walletAddress;
                const label =
                  trader.displayName && !trader.displayName.startsWith("0x")
                    ? trader.displayName
                    : shortAddress(trader.walletAddress);

                return (
                  <button
                    key={trader.walletAddress}
                    type="button"
                    className="ledger-row"
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => setSelectedAddress(trader.walletAddress)}
                  >
                    <div className="ledger-row-top">
                      <div>
                        <div className="ledger-question">{label}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: "var(--color-muted)" }}>
                          {shortAddress(trader.walletAddress)}
                        </div>
                      </div>
                      <span className={archetypeStamp(a.archetype)}>{a.archetypeLabel}</span>
                    </div>

                    <div className="ledger-metrics">
                      <div className="metric-cell">
                        <span className="metric-k">Copy score</span>
                        <span
                          className={`metric-v ${
                            a.score >= 65
                              ? "metric-v-pass"
                              : a.score < 40
                                ? "metric-v-fail"
                                : "metric-v-warn"
                          }`}
                        >
                          {a.score} / 100
                        </span>
                      </div>
                      <div className="metric-cell">
                        <span className="metric-k">Real ROI</span>
                        <span className="metric-v">{formatPct(trader.roi, 2)}</span>
                      </div>
                      <div className="metric-cell">
                        <span className="metric-k">Win rate</span>
                        <span className="metric-v">{formatPct(trader.winRate, 1)}</span>
                      </div>
                      <div className="metric-cell">
                        <span className="metric-k">Lifetime PnL</span>
                        <span
                          className={`metric-v ${
                            trader.pnl >= 0 ? "metric-v-pass" : "metric-v-fail"
                          }`}
                        >
                          {formatUsd(trader.pnl)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Pane: Deep Forensic Dossier */}
        <section className="autopsy-sheet" aria-label="Trader copyability dossier">
          {loadingDossier ? (
            <AutopsySheetSkeleton />
          ) : dossierError ? (
            <div className="error-note">{dossierError}</div>
          ) : !dossier || !profile || !assessment ? (
            <div className="empty-state">
              <EmptyLedgerArt />
              <div className="empty-state-title">Select a Polymarket wallet to audit</div>
              <p className="empty-state-sub">
                Choose any leaderboard trader or paste a 0x address to run 7-endpoint copyability
                forensics and on-chain Polygon provenance.
              </p>
            </div>
          ) : (
            <>
              <div className={scoreBannerClass(assessment.score)}>
                <div className="autopsy-banner-top">
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className={archetypeStamp(assessment.archetype)}>
                      {assessment.archetypeLabel}
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>
                      {assessment.verdictLabel}
                    </span>
                  </div>
                  <span
                    className="mono"
                    style={{
                      fontSize: 18,
                      fontWeight: 600,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <span>Copyability {assessment.score} / 100</span>
                    <InfoTooltip text="Composite human-mirrorability score combining real ROI, trade cadence, burst-bot detection, win rate, and slippage survival." />
                  </span>
                </div>

                <h2 className="autopsy-title">
                  {profile.displayName && !profile.displayName.startsWith("0x")
                    ? profile.displayName
                    : shortAddress(profile.walletAddress)}
                </h2>
                <div
                  className="mono"
                  style={{
                    fontSize: 12,
                    color: "var(--color-muted)",
                    marginBottom: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 8,
                  }}
                >
                  <span>{profile.walletAddress}</span>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className="btn-secondary" onClick={handleCopyShareLink}>
                      {copiedLink ? <CheckIcon size={13} /> : <LinkIcon size={13} />}
                      <span>{copiedLink ? "Copied link" : "Share"}</span>
                    </button>
                    {onAuditPortfolio && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => onAuditPortfolio(profile.walletAddress)}
                      >
                        <span>Audit open positions</span>
                        <ArrowRightIcon size={13} />
                      </button>
                    )}
                  </div>
                </div>
                <p className="autopsy-ruling">{assessment.summary}</p>
              </div>

              {/* Band 1: Core Forensic Metrics & Findings */}
              <div className="sheet-band">
                <div className="stat-strip">
                  <div className="stat-block">
                    <span className="stat-block-label">Lifetime realized PnL</span>
                    <div
                      className={`stat-block-val ${
                        profile.pnl >= 0 ? "metric-v-pass" : "metric-v-fail"
                      }`}
                    >
                      {formatUsd(profile.pnl)}
                    </div>
                    <div className="stat-block-sub">
                      30d: {formatUsd(profile.pnl30d)}
                    </div>
                  </div>
                  <div className="stat-block">
                    <span className="stat-block-label">Return on capital</span>
                    <div className="stat-block-val">{formatPct(profile.roi, 2)}</div>
                    <div className="stat-block-sub">
                      Win rate {formatPct(profile.winRate, 1)}
                    </div>
                  </div>
                  <div className="stat-block">
                    <span className="stat-block-label">Trade velocity</span>
                    <div className="stat-block-val">
                      {(profile.tradesTotal ?? 0).toLocaleString()}
                    </div>
                    <div className="stat-block-sub">
                      {assessment.cadence.medianIntervalSec !== null
                        ? `Median gap ${
                            assessment.cadence.medianIntervalSec < 120
                              ? `${Math.round(assessment.cadence.medianIntervalSec)}s`
                              : `${Math.round(assessment.cadence.medianIntervalSec / 60)}m`
                          }`
                        : `${(profile.decidedCount ?? 0).toLocaleString()} resolved`}
                    </div>
                  </div>
                  <div className="stat-block">
                    <span className="stat-block-label">Slippage breakeven</span>
                    <div
                      className={`stat-block-val ${
                        assessment.breakevenSlippagePct >= 4
                          ? "metric-v-pass"
                          : "metric-v-fail"
                      }`}
                    >
                      {assessment.breakevenSlippagePct.toFixed(2)}¢
                    </div>
                    <div className="stat-block-sub">Max follower fill drag</div>
                  </div>
                </div>

                <div className="flag-list">
                  {assessment.findings.map((f, idx) => (
                    <div
                      key={idx}
                      className={`flag-item ${
                        f.severity === "critical"
                          ? "flag-critical"
                          : f.severity === "warn"
                            ? "flag-warn"
                            : "flag-pass"
                      }`}
                    >
                      <span
                        className="flag-icon"
                        style={{
                          color:
                            f.severity === "critical"
                              ? "var(--color-fail)"
                              : f.severity === "warn"
                                ? "var(--color-warn)"
                                : "var(--color-pass)",
                        }}
                      >
                        {f.severity === "critical" ? (
                          <AlertCircleIcon size={15} />
                        ) : f.severity === "warn" ? (
                          <WarnTriangleIcon size={15} />
                        ) : (
                          <CheckCircleIcon size={15} />
                        )}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="flag-title">{f.title}</div>
                        <div className="flag-detail">{f.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Band 2: Copy-Trade Slippage Decay Table */}
              <div className="sheet-band">
                <div className="band-head">
                  <h3 className="band-title">Human copy-trade slippage decay simulation</h3>
                  <span className="band-meta">
                    Projected net return on $1,000 mirrored bankroll across entry delays
                  </span>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Entry execution scenario</th>
                        <th className="num">Fill drag</th>
                        <th className="num">Projected ROI</th>
                        <th className="num">Est. $1,000 outcome</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assessment.slippageCurve.map((pt) => (
                        <tr key={pt.label}>
                          <td>{pt.label}</td>
                          <td className="num">{pt.dragPct.toFixed(1)}¢</td>
                          <td
                            className={`num ${
                              pt.projectedRoiPct > 0 ? "metric-v-pass" : "metric-v-fail"
                            }`}
                          >
                            {formatPct(pt.projectedRoiPct, 2, true)}
                          </td>
                          <td
                            className={`num ${
                              pt.projected1kPnlUsd > 0 ? "metric-v-pass" : "metric-v-fail"
                            }`}
                          >
                            {formatSignedUsd(pt.projected1kPnlUsd, 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Band 3: 90-Day Cumulative PnL Curve */}
              <div className="sheet-band">
                <div className="band-head">
                  <h3 className="band-title">90-day cumulative PnL trajectory</h3>
                  <span className="band-meta">
                    Max drawdown {formatUsd(assessment.drawdown.maxDrawdownUsd)}, positive days{" "}
                    {Math.round(assessment.drawdown.positiveDaysPct)}%
                  </span>
                </div>
                <TraderEquityCurve history={dossier.pnlHistory} />
              </div>

              {/* Band 4: Cross-Chain Wallet Provenance (Unique CoinStats Multi-Chain Superpower) */}
              <div className="sheet-band">
                <div className="band-head">
                  <h3 className="band-title">On-chain wallet provenance (CoinStats Wallet API)</h3>
                  {!dossier.walletFootprint.ethereumChecked && (
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={checkingEth}
                      onClick={() => fetchDossier(profile.walletAddress, true)}
                    >
                      {checkingEth ? "Scanning Ethereum…" : "Scan Ethereum mainnet too"}
                    </button>
                  )}
                </div>

                <div className="parity-grid">
                  <div className="parity-col parity-col-pm">
                    <div className="parity-venue">
                      <span>Polygon wallet balances</span>
                      <span className="mono">
                        {formatExactUsd(dossier.walletFootprint.polygonTotalUsd, 2)}
                      </span>
                    </div>
                    {dossier.walletFootprint.polygonTokens.length === 0 ? (
                      <p style={{ fontSize: 12.5, color: "var(--color-muted)" }}>
                        No liquid ERC-20 / POL balance detected on Polygon outside open market
                        positions.
                      </p>
                    ) : (
                      dossier.walletFootprint.polygonTokens.slice(0, 5).map((tok) => (
                        <div key={tok.coinId + tok.symbol} className="parity-meta-row">
                          <span>
                            {tok.symbol} ({tok.amount.toLocaleString(undefined, { maximumFractionDigits: 2 })})
                          </span>
                          <span className="mono">{formatExactUsd(tok.usdValue, 2)}</span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="parity-col parity-col-kalshi">
                    <div className="parity-venue">
                      <span>Ethereum mainnet footprint</span>
                      <span className="mono">
                        {dossier.walletFootprint.ethereumChecked
                          ? formatExactUsd(dossier.walletFootprint.ethereumTotalUsd, 2)
                          : "On demand"}
                      </span>
                    </div>
                    {!dossier.walletFootprint.ethereumChecked ? (
                      <p style={{ fontSize: 12.5, color: "var(--color-muted)" }}>
                        Click &ldquo;Scan Ethereum mainnet too&rdquo; to check whether this trader
                        operates a dedicated Polygon-only burner or a seasoned multi-chain wallet.
                      </p>
                    ) : dossier.walletFootprint.ethereumTokens.length === 0 ? (
                      <p style={{ fontSize: 12.5, color: "var(--color-muted)" }}>
                        $0.00 detected on Ethereum mainnet — consistent with a dedicated
                        Polymarket-only wallet.
                      </p>
                    ) : (
                      dossier.walletFootprint.ethereumTokens.slice(0, 5).map((tok) => (
                        <div key={tok.coinId + tok.symbol} className="parity-meta-row">
                          <span>
                            {tok.symbol} ({tok.amount.toLocaleString(undefined, { maximumFractionDigits: 3 })})
                          </span>
                          <span className="mono">{formatExactUsd(tok.usdValue, 2)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Band 5: Category Edge & Best/Worst Calls */}
              {dossier.categories.length > 0 && (
                <div className="sheet-band">
                  <div className="band-head">
                    <h3 className="band-title">Category edge concentration</h3>
                    <span className="band-meta">
                      Sorted by net PnL (highest first)
                      {dossier.scoreDetail
                        ? `, CoinStats tier ${dossier.scoreDetail.tier} (${dossier.scoreDetail.totalScore}/100)`
                        : ""}
                    </span>
                  </div>
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Category</th>
                          <th className="num">Markets</th>
                          <th className="num">Win rate</th>
                          <th className="num">ROI</th>
                          <th className="num">Total PnL</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...dossier.categories]
                          .sort((a, b) => b.totalPnl - a.totalPnl)
                          .slice(0, 6)
                          .map((cat) => (
                            <tr key={cat.tagId}>
                              <td>{cat.label}</td>
                              <td className="num">{cat.marketsTraded.toLocaleString()}</td>
                              <td className="num">{formatPct(cat.winRate, 1)}</td>
                              <td className="num">{formatPct(cat.roi, 1)}</td>
                              <td
                                className={`num ${
                                  cat.totalPnl >= 0 ? "metric-v-pass" : "metric-v-fail"
                                }`}
                              >
                                {formatUsd(cat.totalPnl)}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Band 6: Recent Timestamped Fills (Cadence Evidence) */}
              {dossier.trades.length > 0 && (
                <div className="sheet-band">
                  <div className="band-head">
                    <h3 className="band-title">Recent execution tape (cadence audit)</h3>
                    <span className="band-meta">
                      Avg clip {formatExactUsd(assessment.cadence.avgClipUsd, 2)}
                    </span>
                  </div>
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Market & outcome</th>
                          <th>Side</th>
                          <th className="num">Price</th>
                          <th className="num">Size USD</th>
                          <th className="num">Time (UTC)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dossier.trades.slice(0, 8).map((tr) => (
                          <tr key={tr.tradeId}>
                            <td>
                              <div style={{ fontWeight: 500 }}>{tr.marketTitle}</div>
                              <div style={{ fontSize: 11.5, color: "var(--color-muted)" }}>
                                {tr.outcome}
                              </div>
                            </td>
                            <td className="mono">{tr.side}</td>
                            <td className="num">{formatCents(tr.price, 1)}</td>
                            <td className="num">{formatExactUsd(tr.usdValue, 2)}</td>
                            <td className="num" style={{ fontSize: 11.5, color: "var(--color-muted)" }}>
                              {tr.timestamp.slice(5, 19).replace("T", " ")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
