"use client";

import { useEffect, useState } from "react";
import type { TelemetryEntry } from "@/lib/types";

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

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Live CoinStats API telemetry"
      onClick={onClose}
    >
      <div className="drawer-pane" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <h2 style={{ fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 400 }}>
              CoinStats API provenance
            </h2>
            <p style={{ fontSize: 12.5, color: "var(--color-muted)", marginTop: 2 }}>
              Every figure in Assay is computed live from authenticated CoinStats endpoints.
            </p>
          </div>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="drawer-body">
          {loading && !data ? (
            <p style={{ fontSize: 13, color: "var(--color-muted)" }}>Loading live telemetry…</p>
          ) : (
            <>
              {data?.credits && (
                <div className="stat-strip" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", marginBottom: 0 }}>
                  <div className="stat-block">
                    <span className="stat-block-label">Active plan</span>
                    <div className="stat-block-val" style={{ textTransform: "capitalize" }}>
                      {data.credits.subscription}
                    </div>
                    <div className="stat-block-sub">
                      {data.credits.remainingCredits.toLocaleString()} credits left
                    </div>
                  </div>
                  <div className="stat-block">
                    <span className="stat-block-label">Session API requests</span>
                    <div className="stat-block-val">
                      {data.telemetry.liveCalls} live
                    </div>
                    <div className="stat-block-sub">
                      {data.telemetry.cacheHits} served from{" "}
                      {data.telemetry.cacheBackend === "upstash-redis"
                        ? "Upstash Redis"
                        : data.telemetry.cacheBackend === "vercel-runtime-cache"
                          ? "Vercel Runtime Cache"
                          : "in-memory TTL cache"}
                    </div>
                  </div>
                </div>
              )}

              <div>
                <h3 className="band-title" style={{ marginBottom: 8 }}>
                  Recent CoinStats API calls
                </h3>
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
                            No calls recorded yet in this server process.
                          </td>
                        </tr>
                      ) : (
                        data?.telemetry.recentCalls.map((call) => (
                          <tr key={call.id}>
                            <td
                              className="mono"
                              style={{
                                fontSize: 11,
                                maxWidth: 230,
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
