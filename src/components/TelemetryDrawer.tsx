"use client";

import { useEffect, useState } from "react";
import type { TelemetryEntry } from "@/lib/types";
import { CoinStatsWordmark } from "./CoinStatsBrand";
import { ChevronDownIcon, CloseIcon, ExternalLinkIcon } from "./Icons";

interface TelemetryPayload {
  success: boolean;
  credits: {
    totalCredits: number;
    usedCredits: number;
    remainingCredits: number;
    subscription: string;
  } | null;
  telemetry: {
    liveCalls: number;
    cacheHits: number;
    cacheBackend?: "upstash-redis" | "vercel-runtime-cache" | "in-memory";
    recentCalls: TelemetryEntry[];
  };
}

const ENDPOINT_GROUPS = [
  {
    group: "Cross-Venue & CLOB (6 endpoints)",
    paths: "/v1/prediction/events · /volume · /markets/{slug} · /orderbook · /price-history · /cross-venue",
  },
  {
    group: "Whale & Portfolio Forensics (7 endpoints)",
    paths: "/v1/prediction/traders · /search · /traders/{addr} · /positions · /trades · /pnl-history · /category-stats · /score",
  },
  {
    group: "Signals, Multi-Chain Wallet & Macro (5 endpoints)",
    paths: "/v1/prediction/analytics/market-signals · /v1/wallet/balance · /v1/coins · /v1/markets · /v1/insights/fear-and-greed · /v1/news · /v1/usage/credits",
  },
];

export function TelemetryDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [data, setData] = useState<TelemetryPayload | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    fetch("/api/telemetry")
      .then((r) => r.json())
      .then((j) => setData(j))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const creditPct =
    data?.credits && data.credits.totalCredits > 0
      ? Math.min(100, (data.credits.remainingCredits / data.credits.totalCredits) * 100)
      : 0;

  const cacheLabel =
    data?.telemetry.cacheBackend === "upstash-redis"
      ? "Upstash Redis"
      : data?.telemetry.cacheBackend === "vercel-runtime-cache"
        ? "Vercel Runtime Cache"
        : "In-memory TTL cache";

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Live CoinStats API provenance and architecture"
      onClick={onClose}
    >
      <div className="drawer-pane" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <div style={{ display: "grid", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, color: "var(--color-ink)" }}>
              <CoinStatsWordmark height={20} />
              <span className="stamp stamp-neutral">API provenance</span>
            </div>
            <p style={{ fontSize: 12.5, color: "var(--color-muted)" }}>
              Every clearing figure runs live on server-authenticated CoinStats endpoints paired
              with Kalshi v2 L2 books. Zero synthetic or mock data.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close drawer">
            <CloseIcon size={15} />
          </button>
        </div>

        <div className="drawer-body">
          {loading && !data ? (
            <div style={{ display: "grid", gap: 12 }}>
              <div className="skel" style={{ height: 84 }} />
              <div className="skel" style={{ height: 180 }} />
            </div>
          ) : (
            <>
              {data?.credits && (
                <div
                  className="stat-strip"
                  style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", marginBottom: 0 }}
                >
                  <div className="stat-block">
                    <span className="stat-block-label">CoinStats API tier</span>
                    <div className="stat-block-val" style={{ textTransform: "capitalize" }}>
                      {data.credits.subscription}
                    </div>
                    <div className="stat-block-sub">
                      {data.credits.remainingCredits.toLocaleString()} credits left
                    </div>
                    <div
                      style={{
                        height: 4,
                        backgroundColor: "var(--color-surface-subtle)",
                        borderRadius: 99,
                        marginTop: 8,
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${creditPct}%`,
                          height: "100%",
                          backgroundColor: "var(--color-coinstats)",
                        }}
                      />
                    </div>
                  </div>

                  <div className="stat-block">
                    <span className="stat-block-label">Session API requests</span>
                    <div className="stat-block-val">{data.telemetry.liveCalls} live</div>
                    <div className="stat-block-sub">
                      {data.telemetry.cacheHits} served from {cacheLabel}
                    </div>
                    <div style={{ marginTop: 7 }}>
                      <span className="stamp stamp-pass" style={{ fontSize: 10.5 }}>
                        {cacheLabel}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Expandable Integration Architecture Details */}
              <details className="disclosure-box" style={{ marginTop: 0 }}>
                <summary>
                  <span>18-Endpoint CoinStats API Integration Map</span>
                  <ChevronDownIcon size={15} className="disclosure-chevron" />
                </summary>
                <div className="disclosure-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {ENDPOINT_GROUPS.map((g) => (
                    <div key={g.group}>
                      <div style={{ fontWeight: 600, color: "var(--color-ink)", marginBottom: 2 }}>
                        {g.group}
                      </div>
                      <div
                        className="mono"
                        style={{ fontSize: 11, color: "var(--color-muted)", overflowWrap: "anywhere" }}
                      >
                        {g.paths}
                      </div>
                    </div>
                  ))}
                  <div style={{ paddingTop: 6, borderTop: "1px solid var(--color-rule)" }}>
                    <a
                      href="https://coinstats.app/api-docs/"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12 }}
                    >
                      <span>View CoinStats OpenAPI Documentation</span>
                      <ExternalLinkIcon size={11} />
                    </a>
                  </div>
                </div>
              </details>

              <div>
                <div className="band-head" style={{ marginBottom: 8 }}>
                  <h3 className="band-title">Recent CoinStats API calls</h3>
                  <span className="band-meta">Server ring buffer</span>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Endpoint</th>
                        <th style={{ whiteSpace: "nowrap" }}>Source</th>
                        <th className="num">Status</th>
                        <th className="num">Latency</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data?.telemetry.recentCalls ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={4} style={{ color: "var(--color-muted)" }}>
                            No calls recorded yet in this server instance.
                          </td>
                        </tr>
                      ) : (
                        data?.telemetry.recentCalls.map((call) => (
                          <tr key={call.id}>
                            <td
                              className="mono"
                              style={{
                                fontSize: 11,
                                maxWidth: 235,
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                              title={call.endpoint}
                            >
                              {call.endpoint}
                            </td>
                            <td style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                              {call.cached ? "TTL cache" : "Live API"}
                            </td>
                            <td
                              className={`num ${
                                call.status === 200 ? "metric-v-pass" : "metric-v-fail"
                              }`}
                            >
                              {call.status}
                            </td>
                            <td className="num">{call.durationMs}ms</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
