"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { runExecutionAudit } from "@/lib/execution-engine";
import {
  formatCents,
  formatExactUsd,
  formatPct,
  formatShortDate,
  formatSignedUsd,
  formatTimestampUtc,
  formatUsd,
} from "@/lib/format";
import type {
  AuditVerdictCode,
  KalshiOrderBookResponse,
  MarketDetailData,
  MarketOrderBookResponse,
  PairedEventRow,
  PriceHistoryPoint,
} from "@/lib/types";
import {
  ClobDepthLadder,
  EdgeWaterfallChart,
  ProbabilityHistoryChart,
} from "./Charts";
import { AnimatedNumber } from "./AnimatedNumber";
import { DataAttributionPill, HackathonBadge } from "./CoinStatsBrand";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  CopyIcon,
  EmptyLedgerArt,
  ExternalLinkIcon,
  InfoCircleIcon,
  LinkIcon,
  RefreshIcon,
  VenueDot,
  WarnTriangleIcon,
} from "./Icons";
import { AutopsySheetSkeleton, LedgerSkeleton } from "./Skeletons";
import { useToast } from "./Toast";
import { InfoTooltip } from "./Tooltip";

interface AuditApiPayload {
  success: boolean;
  detail: MarketDetailData | null;
  orderBook: MarketOrderBookResponse | null;
  kalshiOrderBook?: KalshiOrderBookResponse | null;
  history: PriceHistoryPoint[];
  cryptoContext: {
    coins: Array<{
      id: string;
      symbol: string;
      name: string;
      icon?: string;
      price: number;
      priceChange1d: number;
      priceChange1w: number;
    }>;
    fearGreed: { value: number; classification: string } | null;
    news: Array<{ id: string; title: string; source: string; link: string; feedDate: number }>;
  } | null;
  fetchedAt: string;
}

const STAKE_PRESETS = [250, 1000, 5000, 10000, 25000];
const CATEGORIES = [
  { id: "all", label: "All categories" },
  { id: "politics", label: "Politics" },
  { id: "crypto", label: "Crypto" },
  { id: "sports", label: "Sports" },
  { id: "tech", label: "Tech" },
  { id: "economy", label: "Economy" },
  { id: "world", label: "World" },
];

function verdictStampClass(v: AuditVerdictCode): string {
  if (v === "EXECUTABLE") return "stamp stamp-pass";
  if (v === "SETTLEMENT_TRAP" || v === "FEE_EATEN" || v === "NO_ARB") return "stamp stamp-fail";
  return "stamp stamp-warn";
}

function bannerClass(v: AuditVerdictCode): string {
  if (v === "EXECUTABLE") return "autopsy-banner autopsy-banner-pass";
  if (v === "SETTLEMENT_TRAP" || v === "FEE_EATEN" || v === "NO_ARB") {
    return "autopsy-banner autopsy-banner-fail";
  }
  return "autopsy-banner autopsy-banner-warn";
}

export function SpreadAuditView({
  onPairsMeta,
  initialPairSlug,
  initialStake,
  initialMode,
  onStateChange,
}: {
  onPairsMeta?: (totalPaired: number, volume24h: number) => void;
  initialPairSlug?: string | null;
  initialStake?: number | null;
  initialMode?: "taker" | "maker" | null;
  onStateChange?: (state: { pair: string | null; stake: number; mode: "taker" | "maker" }) => void;
}) {
  const { pushToast } = useToast();
  const [pairs, setPairs] = useState<PairedEventRow[]>([]);
  const [totalPaired, setTotalPaired] = useState<number>(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState<boolean>(true);
  const [listError, setListError] = useState<string | null>(null);

  const [stakeUsd, setStakeUsd] = useState<number>(initialStake ?? 1000);
  const [mode, setMode] = useState<"taker" | "maker">(initialMode ?? "taker");
  const [sort, setSort] = useState<"gap" | "volume24hr" | "closing">("gap");
  const [category, setCategory] = useState<string>("all");
  const [searchText, setSearchText] = useState<string>("");
  const [appliedSearch, setAppliedSearch] = useState<string>("");

  const [selectedSlug, setSelectedSlug] = useState<string | null>(initialPairSlug ?? null);
  const [deepAudit, setDeepAudit] = useState<AuditApiPayload | null>(null);
  const [bookCache, setBookCache] = useState<Record<string, MarketOrderBookResponse>>({});
  const [kalshiBookCache, setKalshiBookCache] = useState<Record<string, KalshiOrderBookResponse>>({});
  const [loadingDeep, setLoadingDeep] = useState<boolean>(false);
  const [copiedReceipt, setCopiedReceipt] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  const loadPairs = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const qs = new URLSearchParams({ sort, limit: "24" });
      if (category !== "all") qs.set("category", category);
      if (appliedSearch) qs.set("q", appliedSearch);

      const res = await fetch(`/api/pairs?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      const rows: PairedEventRow[] = json.pairs ?? [];
      setPairs(rows);
      setTotalPaired(json.meta?.total ?? rows.length);
      setLastSyncedAt(json.fetchedAt ?? new Date().toISOString());

      const totalVol = (json.venues ?? []).reduce(
        (acc: number, v: { volume24hr: number | null }) => acc + (v.volume24hr ?? 0),
        0
      );
      onPairsMeta?.(json.meta?.total ?? rows.length, totalVol);

      if (rows.length > 0) {
        setSelectedSlug((prev) =>
          prev && rows.some((r) => r.slug === prev) ? prev : rows[0].slug
        );
      } else {
        setSelectedSlug(null);
      }
    } catch (e) {
      setListError(e instanceof Error ? e.message : "Failed to load cross-venue markets");
    } finally {
      setLoadingList(false);
    }
  }, [sort, category, appliedSearch, onPairsMeta]);

  useEffect(() => {
    loadPairs();
  }, [loadPairs]);

  // Compute audits for all loaded rows — using live walked CLOBs whenever fetched
  const auditedRows = useMemo(() => {
    return pairs.map((row) => {
      const cachedBook = bookCache[row.slug] ?? null;
      const cachedKalshiBook = kalshiBookCache[row.slug] ?? null;
      return {
        row,
        hasLiveBook: cachedBook !== null || cachedKalshiBook !== null,
        preview: runExecutionAudit({
          pair: row.pair,
          stakeUsd,
          mode,
          orderBook: cachedBook,
          kalshiOrderBook: cachedKalshiBook,
        }),
      };
    });
  }, [pairs, stakeUsd, mode, bookCache, kalshiBookCache]);

  const selectedEntry = useMemo(() => {
    return auditedRows.find((x) => x.row.slug === selectedSlug) ?? auditedRows[0] ?? null;
  }, [auditedRows, selectedSlug]);

  useEffect(() => {
    if (!selectedEntry) return;
    onStateChange?.({ pair: selectedEntry.row.slug, stake: stakeUsd, mode });
  }, [selectedEntry?.row.slug, stakeUsd, mode, onStateChange]);

  // Fetch deep CLOB orderbook + resolution text + 7d history for selected market
  useEffect(() => {
    if (!selectedEntry) {
      setDeepAudit(null);
      return;
    }
    const pmLeg = selectedEntry.row.pair.legs.find((l) => l.venue === "polymarket");
    const kLeg = selectedEntry.row.pair.legs.find((l) => l.venue === "kalshi");
    const pmSlug = pmLeg?.marketSlug;
    if (!pmSlug) {
      setDeepAudit(null);
      return;
    }

    let cancelled = false;
    setLoadingDeep(true);
    setDeepAudit(null);

    const qs = new URLSearchParams({
      pmSlug,
      category: selectedEntry.row.category || "",
    });
    if (kLeg?.ticker) {
      qs.set("kalshiTicker", kLeg.ticker);
    }

    fetch(`/api/audit?${qs.toString()}`)
      .then((r) => r.json())
      .then((data: AuditApiPayload) => {
        if (!cancelled && data.success) {
          setDeepAudit(data);
          const slugKey = selectedEntry.row.slug;
          if (data.orderBook) {
            const ob = data.orderBook;
            setBookCache((prev) => ({ ...prev, [slugKey]: ob }));
          }
          if (data.kalshiOrderBook) {
            const kob = data.kalshiOrderBook;
            setKalshiBookCache((prev) => ({ ...prev, [slugKey]: kob }));
          }
        }
      })
      .catch(() => {
        if (!cancelled) setDeepAudit(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingDeep(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedEntry?.row.slug]);

  // Full live dual-venue CLOB-walked audit recalculated instantaneously on every slider tick
  const liveAudit = useMemo(() => {
    if (!selectedEntry) return null;
    return runExecutionAudit({
      pair: selectedEntry.row.pair,
      stakeUsd,
      mode,
      orderBook: deepAudit?.orderBook ?? null,
      kalshiOrderBook: deepAudit?.kalshiOrderBook ?? null,
    });
  }, [selectedEntry, stakeUsd, mode, deepAudit]);

  // Tally breakdown across current 24 live pairs
  const tally = useMemo(() => {
    let executable = 0;
    let traps = 0;
    let feeEaten = 0;
    let thin = 0;
    for (const item of auditedRows) {
      const v = item.preview.verdict;
      if (v === "EXECUTABLE") executable++;
      else if (v === "SETTLEMENT_TRAP") traps++;
      else if (v === "FEE_EATEN" || v === "SUB_TBILL" || v === "NO_ARB") feeEaten++;
      else thin++;
    }
    return { executable, traps, feeEaten, thin };
  }, [auditedRows]);

  const pmLeg = selectedEntry?.row.pair.legs.find((l) => l.venue === "polymarket");
  const kalshiLeg = selectedEntry?.row.pair.legs.find((l) => l.venue === "kalshi");

  const handleCopyReceipt = () => {
    if (!selectedEntry || !liveAudit) return;
    const payload = {
      tool: "Assay — Prediction Market Pre-Trade Clearing",
      auditedAt: new Date().toISOString(),
      question: selectedEntry.row.pair.question,
      stakeUsd,
      executionMode: mode,
      verdict: liveAudit.verdict,
      verdictSummary: liveAudit.verdictSummary,
      direction: liveAudit.direction.label,
      contracts: liveAudit.contracts,
      totalOutlayUsd: Number(liveAudit.totalOutlayUsd.toFixed(2)),
      totalFeesUsd: Number(liveAudit.totalFeesUsd.toFixed(2)),
      netProfitUsd: Number(liveAudit.netProfitUsd.toFixed(2)),
      netReturnPct: Number(liveAudit.netReturnPct.toFixed(2)),
      annualizedIrrPct:
        liveAudit.annualizedIrrPct !== null
          ? Number(liveAudit.annualizedIrrPct.toFixed(2))
          : null,
      parityFlags: liveAudit.parityFlags.map((f) => ({
        severity: f.severity,
        title: f.title,
      })),
    };
    navigator.clipboard?.writeText(JSON.stringify(payload, null, 2));
    setCopiedReceipt(true);
    pushToast("Audit receipt JSON copied to clipboard");
    setTimeout(() => setCopiedReceipt(false), 1800);
  };

  const handleCopyShareLink = () => {
    if (!selectedEntry || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.search = new URLSearchParams({
      tab: "spreads",
      pair: selectedEntry.row.slug,
      stake: String(stakeUsd),
      mode,
    }).toString();
    navigator.clipboard?.writeText(url.toString());
    setCopiedLink(true);
    pushToast("Deep-linked spread URL copied");
    setTimeout(() => setCopiedLink(false), 1800);
  };

  return (
    <div>
      <section className="instrument-head">
        <div>
          <div className="instrument-kicker-row">
            <HackathonBadge />
            {lastSyncedAt && (
              <span className="freshness-chip mono">
                <ClockIcon size={11} />
                <span>Synced {lastSyncedAt.slice(11, 19)} UTC</span>
              </span>
            )}
          </div>
          <h1 className="instrument-title">
            Verify a Polymarket–Kalshi spread before you put capital in.
          </h1>
          <p className="instrument-lead">
            Assay walks live Polymarket and Kalshi L2 order books, deducts exact quadratic venue
            fees, and flags expiration or wording mismatches so mirage spreads fail before execution.
          </p>
        </div>
        <div className="head-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              loadPairs();
              pushToast("Refreshing live cross-venue feed…", "info");
            }}
            disabled={loadingList}
          >
            <RefreshIcon size={13} />
            <span>{loadingList ? "Refreshing…" : "Refresh feed"}</span>
          </button>
        </div>
      </section>

      {/* Interactive stake & filter control strip */}
      <section className="control-strip" aria-label="Execution simulation controls">
        <div className="control-group">
          <label htmlFor="stake-input" className="control-label">
            Order size
          </label>
          <div className="stake-input-wrap">
            <span className="stake-prefix">$</span>
            <input
              id="stake-input"
              type="number"
              min={50}
              max={100000}
              step={50}
              value={stakeUsd}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) setStakeUsd(Math.max(50, Math.min(100000, n)));
              }}
              className="stake-number"
            />
          </div>
          <input
            type="range"
            aria-label="Order size slider"
            min={100}
            max={25000}
            step={100}
            value={Math.min(25000, stakeUsd)}
            onChange={(e) => setStakeUsd(Number(e.target.value))}
            className="stake-range"
          />
          <div className="pill-row" role="group" aria-label="Preset stake sizes">
            {STAKE_PRESETS.map((amt) => (
              <button
                key={amt}
                type="button"
                className="pill-btn mono"
                aria-pressed={stakeUsd === amt}
                onClick={() => setStakeUsd(amt)}
              >
                ${amt >= 1000 ? `${amt / 1000}k` : amt}
              </button>
            ))}
          </div>
        </div>

        <div className="control-group">
          <div className="pill-row" role="group" aria-label="Execution mode">
            <button
              type="button"
              className="pill-btn"
              aria-pressed={mode === "taker"}
              onClick={() => setMode("taker")}
            >
              Taker (cross book)
            </button>
            <button
              type="button"
              className="pill-btn"
              aria-pressed={mode === "maker"}
              onClick={() => setMode("maker")}
            >
              Maker (resting)
            </button>
          </div>

          <select
            aria-label="Sort markets"
            className="select-box"
            value={sort}
            onChange={(e) => setSort(e.target.value as "gap" | "volume24hr" | "closing")}
          >
            <option value="gap">Largest headline gap</option>
            <option value="volume24hr">Highest 24h volume</option>
            <option value="closing">Closing soonest</option>
          </select>

          <select
            aria-label="Filter category"
            className="select-box"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setAppliedSearch(searchText.trim());
            }}
            style={{ display: "inline-flex", gap: 6 }}
          >
            <input
              type="search"
              className="search-box"
              style={{ minWidth: 230 }}
              placeholder="Filter events (Bitcoin, Fed…)"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            <button type="submit" className="btn-secondary">
              Search
            </button>
          </form>
        </div>
      </section>

      {/* Live Tally Bar */}
      <section className="tally-bar" aria-label="Audit summary across loaded pairs">
        <div className="tally-cell">
          <span className="tally-label">Cross-venue pairs indexed</span>
          <div className="tally-value">{totalPaired.toLocaleString()}</div>
          <div className="tally-sub">Auditing top {pairs.length} at ${stakeUsd.toLocaleString()}</div>
        </div>
        <div className="tally-cell">
          <span className="tally-label">Executable edge</span>
          <div className="tally-value metric-v-pass">{tally.executable}</div>
          <div className="tally-sub">Clears fees, terms, and 4.5% T-bill</div>
        </div>
        <div className="tally-cell">
          <span className="tally-label">Settlement traps caught</span>
          <div className="tally-value metric-v-fail">{tally.traps}</div>
          <div className="tally-sub">Date mismatch or low match score</div>
        </div>
        <div className="tally-cell">
          <span className="tally-label">Fee-eaten or sub-T-bill</span>
          <div className="tally-value metric-v-warn">{tally.feeEaten}</div>
          <div className="tally-sub">Quadratic fees or long capital lockup</div>
        </div>
        <div className="tally-cell">
          <span className="tally-label">Thin book / capacity</span>
          <div className="tally-value">{tally.thin}</div>
          <div className="tally-sub">Volume too thin for ${stakeUsd.toLocaleString()}</div>
        </div>
      </section>

      {listError && (
        <div className="error-note" role="alert">
          <strong>Live feed error:</strong> {listError}
        </div>
      )}

      {!listError && (
        <div className="workbench-grid">
          {/* Left Pane: Clearing Ledger */}
          <section className="ledger-panel" aria-label="Cross-venue clearing ledger">
            <div className="ledger-head">
              <span>Paired Polymarket ↔ Kalshi contracts</span>
              <span className="mono" style={{ fontSize: 12, fontWeight: 400 }}>
                {mode === "taker" ? "Taker fees" : "Maker fees"}
              </span>
            </div>

            {loadingList ? (
              <LedgerSkeleton rows={6} />
            ) : auditedRows.length === 0 ? (
              <div className="empty-state">
                <EmptyLedgerArt />
                <div className="empty-state-title">No paired contracts match</div>
                <p className="empty-state-sub">
                  Clear the search query or switch category to inspect all live Polymarket–Kalshi
                  markets.
                </p>
              </div>
            ) : (
              <div className="ledger-list" role="listbox" aria-label="Cross-venue market list">
                {auditedRows.map(({ row, preview, hasLiveBook }, idx) => {
                  const pm = row.pair.legs.find((l) => l.venue === "polymarket");
                  const k = row.pair.legs.find((l) => l.venue === "kalshi");
                  const isSelected = selectedEntry?.row.slug === row.slug;
                  const pmPct = Math.max(0, Math.min(100, (pm?.yesPrice ?? 0.5) * 100));
                  const kPct = Math.max(0, Math.min(100, (k?.yesPrice ?? 0.5) * 100));
                  const minSpan = Math.min(pmPct, kPct);
                  const spanWidth = Math.max(2, Math.abs(pmPct - kPct));

                  return (
                    <button
                      key={row.slug}
                      type="button"
                      className="ledger-row"
                      style={{ animationDelay: `${Math.min(idx * 24, 220)}ms` }}
                      aria-current={isSelected ? "true" : undefined}
                      onClick={() => setSelectedSlug(row.slug)}
                    >
                      <div className="ledger-row-top">
                        <span className="ledger-question">{row.pair.question}</span>
                        <span className={verdictStampClass(preview.verdict)}>
                          {preview.verdictLabel}
                        </span>
                      </div>
                      <div className="ledger-metrics">
                        <div className="metric-cell">
                          <span className="metric-k">Polymarket</span>
                          <span className="metric-v">{formatCents(pm?.yesPrice)}</span>
                        </div>
                        <div className="metric-cell">
                          <span className="metric-k">Kalshi</span>
                          <span className="metric-v">{formatCents(k?.yesPrice)}</span>
                        </div>
                        <div className="metric-cell">
                          <span className="metric-k">Headline gap</span>
                          <span
                            className="metric-v"
                            style={{
                              textDecoration:
                                preview.verdict === "SETTLEMENT_TRAP" ? "line-through" : "none",
                              color:
                                preview.verdict === "SETTLEMENT_TRAP"
                                  ? "var(--color-muted)"
                                  : "var(--color-ink)",
                            }}
                          >
                            {preview.headlineSpreadPct.toFixed(1)}¢
                          </span>
                        </div>
                        <div className="metric-cell">
                          <span className="metric-k">
                            {hasLiveBook ? "CLOB net" : "Top-book est."}
                          </span>
                          <span
                            className={`metric-v ${
                              preview.verdict === "EXECUTABLE"
                                ? "metric-v-pass"
                                : preview.netProfitUsd <= 0 || preview.verdict === "SETTLEMENT_TRAP"
                                  ? "metric-v-fail"
                                  : "metric-v-warn"
                            }`}
                          >
                            {preview.verdict === "SETTLEMENT_TRAP"
                              ? "Trap"
                              : formatSignedUsd(preview.netProfitUsd, 0)}
                          </span>
                        </div>
                      </div>
                      <div className="ledger-spread-track" aria-hidden="true">
                        <div
                          className="ledger-spread-span"
                          style={{
                            left: `${minSpan}%`,
                            width: `${spanWidth}%`,
                            backgroundColor:
                              preview.verdict === "EXECUTABLE"
                                ? "var(--color-pass)"
                                : preview.verdict === "SETTLEMENT_TRAP"
                                  ? "var(--color-fail)"
                                  : "var(--color-warn)",
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right Pane: Live Execution & Settlement Autopsy Sheet */}
          <section className="autopsy-sheet" aria-label="Selected market execution autopsy">
            {loadingList && !selectedEntry ? (
              <AutopsySheetSkeleton />
            ) : !selectedEntry || !liveAudit ? (
              <div className="empty-state">
                <EmptyLedgerArt />
                <div className="empty-state-title">Select a paired contract to clear</div>
                <p className="empty-state-sub">
                  Choose any Polymarket–Kalshi pair on the left to inspect its dual-venue L2 order
                  books, quadratic fee waterfall, and settlement parity diff.
                </p>
              </div>
            ) : (
              <>
                {/* Verdict Banner */}
                <div className={bannerClass(liveAudit.verdict)}>
                  <div className="autopsy-banner-top">
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span className={verdictStampClass(liveAudit.verdict)}>
                        {liveAudit.verdictLabel}
                      </span>
                      <span style={{ fontSize: 12.5, color: "var(--color-ink-secondary)" }}>
                        {liveAudit.direction.label}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      {loadingDeep && (
                        <span style={{ fontSize: 12, color: "var(--color-muted)" }}>
                          Walking live CLOB…
                        </span>
                      )}
                      <button type="button" className="btn-secondary" onClick={handleCopyShareLink}>
                        {copiedLink ? <CheckIcon size={13} /> : <LinkIcon size={13} />}
                        <span>{copiedLink ? "Copied link" : "Share"}</span>
                      </button>
                      <button type="button" className="btn-secondary" onClick={handleCopyReceipt}>
                        {copiedReceipt ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
                        <span>{copiedReceipt ? "Copied JSON" : "Receipt"}</span>
                      </button>
                    </div>
                  </div>
                  <h2 className="autopsy-title">{selectedEntry.row.pair.question}</h2>
                  <p className="autopsy-ruling">{liveAudit.verdictSummary}</p>
                </div>

                {/* Band 1: Key Execution Economics */}
                <div className="sheet-band">
                  <div className="band-head">
                    <h3 className="band-title">
                      Execution economics at {formatExactUsd(stakeUsd, 0)} ({mode})
                    </h3>
                    <span className="band-meta">
                      {liveAudit.pmBookWalk && liveAudit.kalshiBookWalk
                        ? `Dual L2 CLOB walked (PM ${liveAudit.pmBookWalk.levelsSwept} lvl · Kalshi ${liveAudit.kalshiBookWalk.levelsSwept} lvl)`
                        : liveAudit.pmBookWalk
                          ? `Live Polymarket L2 CLOB walked (${liveAudit.pmBookWalk.levelsSwept} ask levels)`
                          : "Top-of-book quote"}
                    </span>
                  </div>

                  <div className="stat-strip">
                    <div className="stat-block">
                      <span className="stat-block-label">Net profit at settlement</span>
                      <div
                        className={`stat-block-val ${
                          liveAudit.verdict === "SETTLEMENT_TRAP"
                            ? "metric-v-fail"
                            : liveAudit.netProfitUsd > 0
                              ? "metric-v-pass"
                              : "metric-v-fail"
                        }`}
                      >
                        <AnimatedNumber
                          value={liveAudit.netProfitUsd}
                          format={(n) => formatSignedUsd(n, 2)}
                        />
                      </div>
                      <div className="stat-block-sub">
                        {formatPct(liveAudit.netReturnPct, 2, true)} on outlay
                      </div>
                    </div>

                    <div className="stat-block">
                      <span className="stat-block-label">
                        <span>Annualized IRR</span>
                        <InfoTooltip text="Compounded annualized return over the longest leg's lockup window, benchmarked against a 4.5% risk-free US Treasury rate." />
                      </span>
                      <div
                        className={`stat-block-val ${
                          (liveAudit.annualizedIrrPct ?? 0) >= liveAudit.tbillBenchmarkPct &&
                          liveAudit.verdict !== "SETTLEMENT_TRAP"
                            ? "metric-v-pass"
                            : "metric-v-warn"
                        }`}
                      >
                        {liveAudit.annualizedIrrPct !== null
                          ? liveAudit.annualizedIrrPct > 999
                            ? ">999%"
                            : (
                                <AnimatedNumber
                                  value={liveAudit.annualizedIrrPct}
                                  format={(n) => `${n.toFixed(1)}%`}
                                />
                              )
                          : "—"}
                      </div>
                      <div className="stat-block-sub">
                        {liveAudit.daysToExpiry !== null
                          ? `${Math.round(liveAudit.daysToExpiry)}d lockup vs. 4.5% T-bill`
                          : "Expiry unknown"}
                      </div>
                    </div>

                    <div className="stat-block">
                      <span className="stat-block-label">
                        <span>Quadratic venue fees</span>
                        <InfoTooltip text="Live per-market venue fee schedules pulled from CoinStats: Polymarket C·r·P·(1−P) and Kalshi ceil(M·r·C·P·(1−P))." />
                      </span>
                      <div className="stat-block-val">
                        <AnimatedNumber
                          value={liveAudit.totalFeesUsd}
                          format={(n) => formatExactUsd(n, 2)}
                        />
                      </div>
                      <div className="stat-block-sub">
                        {((liveAudit.pmFeePerContract + liveAudit.kalshiFeePerContract) * 100).toFixed(2)}¢ / contract
                      </div>
                    </div>

                    <div className="stat-block">
                      <span className="stat-block-label">Matched contracts</span>
                      <div className="stat-block-val">
                        <AnimatedNumber
                          value={liveAudit.contracts}
                          format={(n) => Math.round(n).toLocaleString()}
                        />
                      </div>
                      <div className="stat-block-sub">
                        Payout {formatExactUsd(liveAudit.guaranteedPayoutUsd, 0)} if rules align
                      </div>
                    </div>
                  </div>

                  {/* Waterfall chart */}
                  <div style={{ marginBottom: 14 }}>
                    <EdgeWaterfallChart audit={liveAudit} />
                  </div>

                  {/* Exact Accounting Table */}
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Clearing line item</th>
                          <th>Pricing / fee basis</th>
                          <th className="num">Per contract</th>
                          <th className="num">Total USD</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Polymarket ({liveAudit.direction.pmAction})</td>
                          <td className="mono" style={{ fontSize: 12, color: "var(--color-muted)" }}>
                            {liveAudit.pmBookWalk && mode === "taker"
                              ? `CLOB VWAP across ${liveAudit.pmBookWalk.levelsSwept} lvl (+${liveAudit.pmBookWalk.slippageBps.toFixed(0)} bps)`
                              : `Mid ${formatCents(liveAudit.pmMidpointUnit)}`}
                          </td>
                          <td className="num">{formatCents(liveAudit.pmUnitEntry, 2)}</td>
                          <td className="num">
                            {formatExactUsd(liveAudit.contracts * liveAudit.pmUnitEntry, 2)}
                          </td>
                        </tr>
                        <tr>
                          <td>Kalshi ({liveAudit.direction.kalshiAction})</td>
                          <td className="mono" style={{ fontSize: 12, color: "var(--color-muted)" }}>
                            {liveAudit.kalshiBookWalk && mode === "taker"
                              ? `Kalshi L2 VWAP across ${liveAudit.kalshiBookWalk.levelsSwept} lvl (+${liveAudit.kalshiBookWalk.slippageBps.toFixed(0)} bps)`
                              : `Top-of-book ${mode === "taker" ? "ask" : "bid"} (mid ${formatCents(liveAudit.kalshiMidpointUnit)})`}
                          </td>
                          <td className="num">{formatCents(liveAudit.kalshiUnitEntry, 2)}</td>
                          <td className="num">
                            {formatExactUsd(liveAudit.contracts * liveAudit.kalshiUnitEntry, 2)}
                          </td>
                        </tr>
                        <tr>
                          <td>Polymarket fee</td>
                          <td className="mono" style={{ fontSize: 12, color: "var(--color-muted)" }}>
                            {liveAudit.pmFeeFormulaText}
                          </td>
                          <td className="num">{(liveAudit.pmFeePerContract * 100).toFixed(2)}¢</td>
                          <td className="num">{formatExactUsd(liveAudit.pmFeeUsd, 2)}</td>
                        </tr>
                        <tr>
                          <td>Kalshi fee</td>
                          <td className="mono" style={{ fontSize: 12, color: "var(--color-muted)" }}>
                            {liveAudit.kalshiFeeFormulaText}
                          </td>
                          <td className="num">{(liveAudit.kalshiFeePerContract * 100).toFixed(2)}¢</td>
                          <td className="num">{formatExactUsd(liveAudit.kalshiFeeUsd, 2)}</td>
                        </tr>
                        <tr className="total-row">
                          <td>Total capital outlay</td>
                          <td style={{ fontSize: 12, fontWeight: 400, color: "var(--color-muted)" }}>
                            vs. {formatExactUsd(liveAudit.guaranteedPayoutUsd, 2)} guaranteed payout
                          </td>
                          <td className="num">
                            {(
                              (liveAudit.executableCostPerPair +
                                liveAudit.pmFeePerContract +
                                liveAudit.kalshiFeePerContract) *
                              100
                            ).toFixed(2)}
                            ¢
                          </td>
                          <td className="num">{formatExactUsd(liveAudit.totalOutlayUsd, 2)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Band 2: Dual-Venue Live L2 CLOB Depth Walk (Polymarket + Kalshi) */}
                <div className="sheet-band">
                  <div className="band-head">
                    <h3 className="band-title">Order-book depth & liquidity capacity</h3>
                    <span className="band-meta">
                      {liveAudit.pmBookWalk
                        ? `PM ${liveAudit.direction.pmSide.toUpperCase()} depth: ${formatUsd(liveAudit.pmBookWalk.totalDepthUsd)}${
                            liveAudit.kalshiBookWalk
                              ? ` · Kalshi ${liveAudit.direction.kalshiSide.toUpperCase()} depth: ${formatUsd(liveAudit.kalshiBookWalk.totalDepthUsd)}`
                              : ""
                          }`
                        : "Loading live order books…"}
                    </span>
                  </div>

                  {liveAudit.pmBookWalk ? (
                    <ClobDepthLadder
                      walk={liveAudit.pmBookWalk}
                      sideLabel={`PM ${liveAudit.direction.pmSide.toUpperCase()}`}
                      venue="polymarket"
                    />
                  ) : (
                    <p style={{ fontSize: 13, color: "var(--color-muted)" }}>
                      {loadingDeep
                        ? "Fetching live Polymarket CLOB bids and asks from CoinStats…"
                        : "Live Polymarket L2 CLOB depth unavailable for this slug."}
                    </p>
                  )}

                  {liveAudit.kalshiBookWalk && (
                    <div style={{ marginTop: 14 }}>
                      <ClobDepthLadder
                        walk={liveAudit.kalshiBookWalk}
                        sideLabel={`KALSHI ${liveAudit.direction.kalshiSide.toUpperCase()}`}
                        venue="kalshi"
                      />
                    </div>
                  )}

                  <div
                    style={{
                      marginTop: 12,
                      padding: "9px 12px",
                      backgroundColor: liveAudit.kalshiCapacityTight
                        ? "var(--color-warn-bg)"
                        : "var(--color-surface-subtle)",
                      borderLeft: `3px solid ${
                        liveAudit.kalshiCapacityTight ? "var(--color-warn)" : "var(--color-pass)"
                      }`,
                      fontSize: 12.5,
                      color: "var(--color-ink-secondary)",
                    }}
                  >
                    <strong style={{ color: "var(--color-ink)" }}>
                      {liveAudit.kalshiBookWalk
                        ? "Kalshi L2 depth verified:"
                        : "Kalshi liquidity check:"}
                    </strong>{" "}
                    {liveAudit.kalshiCapacityNote}{" "}
                    {!liveAudit.kalshiBookWalk && (
                      <span style={{ color: "var(--color-muted)" }}>
                        (Direct Kalshi L2 unavailable for this ticker; falling back to CoinStats
                        top-of-book + OI.)
                      </span>
                    )}
                  </div>
                </div>

                {/* Band 3: Contract & Settlement Parity Diff */}
                <div className="sheet-band">
                  <div className="band-head">
                    <h3 className="band-title">Contract & settlement parity audit</h3>
                    <span className="band-meta">
                      Match confidence:{" "}
                      {liveAudit.matchConfidence !== null
                        ? `${Math.round(liveAudit.matchConfidence * 100)}% (${liveAudit.matchMethod ?? "embedding"})`
                        : liveAudit.matchMethod ?? "curated"}
                    </span>
                  </div>

                  <div className="parity-grid">
                    <div className="parity-col parity-col-pm">
                      <div className="parity-venue">
                        <span className="venue-badge">
                          <VenueDot venue="polymarket" />
                          <span>Polymarket</span>
                        </span>
                        {pmLeg?.externalUrl && (
                          <a
                            href={pmLeg.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12 }}
                          >
                            <span>Open market</span>
                            <ExternalLinkIcon size={11} />
                          </a>
                        )}
                      </div>
                      <p className="parity-q">{pmLeg?.question ?? "—"}</p>
                      <div className="parity-meta-row">
                        <span style={{ color: "var(--color-muted)" }}>Closes (UTC)</span>
                        <span className="mono">{formatTimestampUtc(pmLeg?.endDate)}</span>
                      </div>
                      <div className="parity-meta-row">
                        <span style={{ color: "var(--color-muted)" }}>24h volume</span>
                        <span className="mono">{formatUsd(pmLeg?.volume24hr)}</span>
                      </div>
                      <div className="parity-meta-row">
                        <span style={{ color: "var(--color-muted)" }}>Settlement</span>
                        <span>UMA Optimistic Oracle</span>
                      </div>
                    </div>

                    <div className="parity-col parity-col-kalshi">
                      <div className="parity-venue">
                        <span className="venue-badge">
                          <VenueDot venue="kalshi" />
                          <span>Kalshi</span>
                        </span>
                        {kalshiLeg?.externalUrl && (
                          <a
                            href={kalshiLeg.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12 }}
                          >
                            <span>Open market</span>
                            <ExternalLinkIcon size={11} />
                          </a>
                        )}
                      </div>
                      <p className="parity-q">{kalshiLeg?.question ?? "—"}</p>
                      <div className="parity-meta-row">
                        <span style={{ color: "var(--color-muted)" }}>Closes (UTC)</span>
                        <span className="mono">{formatTimestampUtc(kalshiLeg?.endDate)}</span>
                      </div>
                      <div className="parity-meta-row">
                        <span style={{ color: "var(--color-muted)" }}>24h volume / OI</span>
                        <span className="mono">
                          {formatUsd(kalshiLeg?.volume24hr)} / {formatUsd(kalshiLeg?.openInterest)}
                        </span>
                      </div>
                      <div className="parity-meta-row">
                        <span style={{ color: "var(--color-muted)" }}>Settlement</span>
                        <span>CFTC-regulated rules</span>
                      </div>
                    </div>
                  </div>

                  <div className="flag-list">
                    {liveAudit.parityFlags.map((flag) => (
                      <div
                        key={flag.id}
                        className={`flag-item ${
                          flag.severity === "critical"
                            ? "flag-critical"
                            : flag.severity === "warn"
                              ? "flag-warn"
                              : flag.severity === "pass"
                                ? "flag-pass"
                                : ""
                        }`}
                      >
                        <span
                          className="flag-icon"
                          style={{
                            color:
                              flag.severity === "critical"
                                ? "var(--color-fail)"
                                : flag.severity === "warn"
                                  ? "var(--color-warn)"
                                  : flag.severity === "pass"
                                    ? "var(--color-pass)"
                                    : "var(--color-accent)",
                          }}
                        >
                          {flag.severity === "critical" ? (
                            <AlertCircleIcon size={15} />
                          ) : flag.severity === "warn" ? (
                            <WarnTriangleIcon size={15} />
                          ) : flag.severity === "pass" ? (
                            <CheckCircleIcon size={15} />
                          ) : (
                            <InfoCircleIcon size={15} />
                          )}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div className="flag-title">{flag.title}</div>
                          <div className="flag-detail">{flag.detail}</div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {deepAudit?.detail?.description && (
                    <details className="disclosure-box">
                      <summary>
                        <span>Read verbatim Polymarket resolution clause</span>
                        <ChevronDownIcon size={15} className="disclosure-chevron" />
                      </summary>
                      <div className="disclosure-body">{deepAudit.detail.description}</div>
                    </details>
                  )}
                </div>

                {/* Band 4: 7-Day Probability Trajectory */}
                <div className="sheet-band">
                  <div className="band-head">
                    <h3 className="band-title">7-day Polymarket Yes probability vs. Kalshi</h3>
                    <span className="band-meta">
                      Polymarket closes {formatShortDate(pmLeg?.endDate)}
                    </span>
                  </div>
                  <ProbabilityHistoryChart
                    points={deepAudit?.history ?? []}
                    kalshiPrice={kalshiLeg?.yesPrice ?? null}
                  />
                </div>

                {/* Band 5: Crypto Spot & Sentiment Context (appears on crypto-linked contracts) */}
                {deepAudit?.cryptoContext && (
                  <div className="sheet-band">
                    <div className="band-head">
                      <h3 className="band-title">Live crypto spot & sentiment anchor</h3>
                      <DataAttributionPill label="CoinStats Coins, Fear & Greed & News" />
                    </div>
                    <div className="stat-strip">
                      {deepAudit.cryptoContext.coins.map((c) => (
                        <div key={c.id} className="stat-block">
                          <span className="stat-block-label">
                            {c.icon && (
                              <img
                                src={c.icon}
                                alt={c.symbol}
                                className="coin-avatar"
                                width={16}
                                height={16}
                              />
                            )}
                            <span>{c.symbol} spot</span>
                          </span>
                          <div className="stat-block-val">{formatExactUsd(c.price, 0)}</div>
                          <div
                            className={`stat-block-sub mono ${
                              c.priceChange1d >= 0 ? "metric-v-pass" : "metric-v-fail"
                            }`}
                          >
                            24h {formatPct(c.priceChange1d, 2, true)}
                          </div>
                        </div>
                      ))}
                      {deepAudit.cryptoContext.fearGreed && (
                        <div className="stat-block">
                          <span className="stat-block-label">Fear & Greed</span>
                          <div className="stat-block-val">
                            {deepAudit.cryptoContext.fearGreed.value} / 100
                          </div>
                          <div className="stat-block-sub">
                            {deepAudit.cryptoContext.fearGreed.classification}
                          </div>
                        </div>
                      )}
                    </div>
                    {deepAudit.cryptoContext.news.length > 0 && (
                      <div style={{ display: "grid", gap: 6 }}>
                        {deepAudit.cryptoContext.news.map((item) => (
                          <div
                            key={item.id}
                            style={{
                              fontSize: 12.5,
                              display: "flex",
                              justifyContent: "space-between",
                              gap: 12,
                              borderTop: "1px solid var(--color-rule)",
                              paddingTop: 6,
                            }}
                          >
                            <a href={item.link} target="_blank" rel="noopener noreferrer">
                              {item.title}
                            </a>
                            <span style={{ color: "var(--color-muted)", whiteSpace: "nowrap" }}>
                              {item.source}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
