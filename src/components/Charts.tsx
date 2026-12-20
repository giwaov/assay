"use client";

import { useState } from "react";
import type { BookWalkResult, ExecutionAuditResult, PriceHistoryPoint } from "@/lib/types";

/**
 * Animated Fee & Slippage Waterfall Bar (dual-theme art-directed, tabular figures).
 */
export function EdgeWaterfallChart({ audit }: { audit: ExecutionAuditResult }) {
  const { headlineEdgeCents, spreadSlippageCents, pmFeeCents, kalshiFeeCents, netEdgeCents } =
    audit.waterfall;

  const items = [
    {
      label: "Headline spread",
      value: headlineEdgeCents,
      color: "var(--color-accent)",
    },
    {
      label: "Book & bid-ask drag",
      value: -Math.max(0, spreadSlippageCents),
      color: "var(--color-chart-warn-bar)",
    },
    {
      label: "Polymarket fee",
      value: -Math.max(0, pmFeeCents),
      color: "var(--color-chart-fail-bar)",
    },
    {
      label: "Kalshi fee",
      value: -Math.max(0, kalshiFeeCents),
      color: "var(--color-chart-fail-bar)",
    },
    {
      label: "Net edge / $1",
      value: netEdgeCents,
      color: netEdgeCents > 0 ? "var(--color-chart-pass-bar)" : "var(--color-chart-fail-bar)",
    },
  ];

  const maxAbs = Math.max(4, ...items.map((it) => Math.abs(it.value)));

  return (
    <div style={{ display: "grid", gap: 8 }}>
      {items.map((it) => {
        const widthPct = Math.min(100, (Math.abs(it.value) / maxAbs) * 100);
        const sign = it.value > 0 ? "+" : it.value < 0 ? "-" : "";
        return (
          <div
            key={it.label}
            style={{
              display: "grid",
              gridTemplateColumns: "145px minmax(0, 1fr) 74px",
              alignItems: "center",
              gap: 10,
              fontSize: 12.5,
            }}
          >
            <span
              style={{
                color: it.label === "Net edge / $1" ? "var(--color-ink)" : "var(--color-ink-secondary)",
                fontWeight: it.label === "Net edge / $1" ? 600 : 400,
              }}
            >
              {it.label}
            </span>
            <div
              style={{
                height: 12,
                backgroundColor: "var(--color-surface-well)",
                border: "1px solid var(--color-rule)",
                borderRadius: 4,
                overflow: "hidden",
              }}
            >
              <div
                className="chart-bar-fill"
                style={{
                  width: `${Math.max(widthPct, it.value !== 0 ? 2 : 0)}%`,
                  height: "100%",
                  backgroundColor: it.color,
                  borderRadius: "0 3px 3px 0",
                }}
              />
            </div>
            <span
              className="mono"
              style={{
                textAlign: "right",
                fontWeight: it.label === "Net edge / $1" ? 600 : 500,
                color:
                  it.label === "Net edge / $1"
                    ? it.value > 0
                      ? "var(--color-pass)"
                      : "var(--color-fail)"
                    : "var(--color-ink)",
              }}
            >
              {sign}
              {Math.abs(it.value).toFixed(2)}¢
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Interactive L2 Order-Book Depth Ladder supporting both Polymarket and Kalshi venues.
 * Hovering any ask level surfaces cumulative resting USD depth at that tier.
 */
export function ClobDepthLadder({
  walk,
  sideLabel,
  venue = "polymarket",
}: {
  walk: BookWalkResult;
  sideLabel: string;
  venue?: "polymarket" | "kalshi";
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const levels = walk.consumedLevels.slice(0, 10);

  if (levels.length === 0) {
    return (
      <p style={{ fontSize: 13, color: "var(--color-muted)" }}>
        No resting ask levels returned on the {sideLabel} order book.
      </p>
    );
  }

  const maxAvail = Math.max(1, ...levels.map((l) => l.available));
  const usedFillColor =
    venue === "kalshi"
      ? "var(--color-chart-depth-used-kalshi)"
      : "var(--color-chart-depth-used)";

  const hovered = hoveredIdx !== null ? levels[hoveredIdx] : null;

  return (
    <div style={{ display: "grid", gap: 4 }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "56px minmax(72px, 1fr) 68px 68px",
          gap: 8,
          fontSize: 11.5,
          color: "var(--color-muted)",
          padding: "0 4px 6px",
          borderBottom: "1px solid var(--color-rule)",
          alignItems: "center",
        }}
      >
        <span>Ask</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span
            className="venue-dot"
            style={{
              backgroundColor: venue === "kalshi" ? "var(--color-kalshi)" : "var(--color-pm)",
            }}
          />
          <span>
            Book depth ({sideLabel})
            {hovered && (
              <span className="mono" style={{ marginLeft: 8, color: "var(--color-ink)" }}>
                · cum. ${Math.round(hovered.cumulativeUsd).toLocaleString()}
              </span>
            )}
          </span>
        </span>
        <span style={{ textAlign: "right" }}>Avail</span>
        <span style={{ textAlign: "right" }}>Fill</span>
      </div>
      {levels.map((lvl, idx) => {
        const totalW = Math.max(2, (lvl.available / maxAvail) * 100);
        const takenW = lvl.available > 0 ? (lvl.taken / lvl.available) * totalW : 0;
        const isSwept = lvl.taken > 0;
        return (
          <div
            key={`${lvl.price}-${idx}`}
            className="ladder-row"
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <span
              className="mono"
              style={{
                fontWeight: isSwept ? 600 : 400,
                color: isSwept ? "var(--color-ink)" : "var(--color-muted)",
              }}
            >
              {(lvl.price * 100).toFixed(1)}¢
            </span>
            <div
              style={{
                height: 13,
                backgroundColor: "var(--color-surface-well)",
                position: "relative",
                borderRadius: 3,
                overflow: "hidden",
              }}
            >
              <div
                className="chart-bar-fill"
                style={{
                  position: "absolute",
                  inset: 0,
                  width: `${totalW}%`,
                  backgroundColor: "var(--color-chart-depth-free)",
                }}
              />
              {isSwept && (
                <div
                  className="chart-bar-fill"
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: `${takenW}%`,
                    backgroundColor: usedFillColor,
                  }}
                />
              )}
            </div>
            <span className="mono" style={{ textAlign: "right", color: "var(--color-muted)" }}>
              {Math.round(lvl.available).toLocaleString()}
            </span>
            <span
              className="mono"
              style={{
                textAlign: "right",
                fontWeight: isSwept ? 600 : 400,
                color: isSwept ? "var(--color-ink)" : "var(--color-muted)",
              }}
            >
              {isSwept ? Math.round(lvl.taken).toLocaleString() : "—"}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Interactive 7-day Yes Probability Line Chart with live crosshair inspection.
 */
export function ProbabilityHistoryChart({
  points,
  kalshiPrice,
}: {
  points: PriceHistoryPoint[];
  kalshiPrice?: number | null;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!points || points.length < 2) {
    return (
      <p style={{ fontSize: 12.5, color: "var(--color-muted)" }}>
        Price history unavailable for this contract window.
      </p>
    );
  }

  const width = 560;
  const height = 148;
  const padL = 42;
  const padR = 14;
  const padT = 16;
  const padB = 24;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const vals = points.map((pt) => pt.p);
  if (kalshiPrice !== null && kalshiPrice !== undefined && Number.isFinite(kalshiPrice)) {
    vals.push(kalshiPrice);
  }
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const pad = Math.max(0.03, (rawMax - rawMin) * 0.22);
  const minY = Math.max(0, rawMin - pad);
  const maxY = Math.min(1, rawMax + pad);
  const spanY = Math.max(0.01, maxY - minY);

  const coords = points.map((pt, i) => {
    const x = padL + (i / (points.length - 1)) * innerW;
    const y = padT + (1 - (pt.p - minY) / spanY) * innerH;
    return { x, y, pt };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");

  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(
    padT + innerH
  ).toFixed(1)} L${coords[0].x.toFixed(1)},${(padT + innerH).toFixed(1)} Z`;

  const gridVals = [minY, (minY + maxY) / 2, maxY];
  const kalshiY =
    kalshiPrice !== null && kalshiPrice !== undefined
      ? padT + (1 - (kalshiPrice - minY) / spanY) * innerH
      : null;

  const startDate = new Date(points[0].t * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  const endDate = new Date(points[points.length - 1].t * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

  const hovered = hoverIdx !== null ? coords[hoverIdx] : null;

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(padL, Math.min(width - padR, relX));
    const frac = (clamped - padL) / innerW;
    const idx = Math.round(frac * (coords.length - 1));
    setHoverIdx(Math.max(0, Math.min(coords.length - 1, idx)));
  };

  return (
    <div className="chart-interactive-wrap">
      {hovered && (
        <div className="chart-hover-pill">
          {new Date(hovered.pt.t * 1000).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}{" "}
          · PM <strong>{(hovered.pt.p * 100).toFixed(1)}¢</strong>
          {kalshiPrice !== null && kalshiPrice !== undefined && (
            <span style={{ color: "var(--color-muted)" }}>
              {" "}
              (Δ {((hovered.pt.p - kalshiPrice) * 100).toFixed(1)}¢ vs Kalshi)
            </span>
          )}
        </div>
      )}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="7-day Polymarket Yes probability trajectory"
        style={{ width: "100%", height: "auto", display: "block", cursor: "crosshair" }}
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="probFillV2" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--color-chart-line)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--color-chart-line)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {gridVals.map((gv, i) => {
          const y = padT + (1 - (gv - minY) / spanY) * innerH;
          return (
            <g key={i}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                stroke="var(--color-chart-grid)"
                strokeWidth="1"
              />
              <text
                x={padL - 7}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fontFamily="var(--font-mono)"
                fill="var(--color-muted)"
              >
                {(gv * 100).toFixed(0)}¢
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#probFillV2)" />
        <path
          d={linePath}
          fill="none"
          stroke="var(--color-chart-line)"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />

        {kalshiY !== null && kalshiPrice !== null && kalshiPrice !== undefined && (
          <g>
            <line
              x1={padL}
              x2={width - padR}
              y1={kalshiY}
              y2={kalshiY}
              stroke="var(--color-kalshi)"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            <text
              x={width - padR - 4}
              y={Math.max(padT + 10, kalshiY - 5)}
              textAnchor="end"
              fontSize="10"
              fontFamily="var(--font-mono)"
              fill="var(--color-kalshi)"
            >
              Kalshi now {(kalshiPrice * 100).toFixed(1)}¢
            </text>
          </g>
        )}

        {hovered && (
          <g>
            <line
              x1={hovered.x}
              x2={hovered.x}
              y1={padT}
              y2={padT + innerH}
              stroke="var(--color-rule-strong)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <circle
              cx={hovered.x}
              cy={hovered.y}
              r="4.5"
              fill="var(--color-chart-line)"
              stroke="var(--color-surface)"
              strokeWidth="2"
            />
          </g>
        )}

        <text
          x={padL}
          y={height - 6}
          fontSize="10"
          fontFamily="var(--font-mono)"
          fill="var(--color-muted)"
        >
          {startDate}
        </text>
        <text
          x={width - padR}
          y={height - 6}
          textAnchor="end"
          fontSize="10"
          fontFamily="var(--font-mono)"
          fill="var(--color-muted)"
        >
          {endDate} · hover to inspect
        </text>
      </svg>
    </div>
  );
}

/**
 * Interactive 90-day Trader Cumulative PnL Curve with hover inspection & gradient fill.
 */
export function TraderEquityCurve({
  history,
}: {
  history: Array<{ date: string; pnl: number }>;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!history || history.length < 2) {
    return (
      <p style={{ fontSize: 12.5, color: "var(--color-muted)" }}>
        Daily PnL history unavailable for this wallet.
      </p>
    );
  }

  const width = 560;
  const height = 152;
  const padL = 64;
  const padR = 14;
  const padT = 16;
  const padB = 24;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const vals = history.map((h) => h.pnl);
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const pad = Math.max(100, (rawMax - rawMin) * 0.14);
  const minY = rawMin - pad;
  const maxY = rawMax + pad;
  const spanY = Math.max(1, maxY - minY);

  const rising = history[history.length - 1].pnl >= history[0].pnl;
  const strokeColor = rising ? "var(--color-pass)" : "var(--color-fail)";
  const gradId = rising ? "eqFillPass" : "eqFillFail";

  const coords = history.map((pt, i) => ({
    x: padL + (i / (history.length - 1)) * innerW,
    y: padT + (1 - (pt.pnl - minY) / spanY) * innerH,
    pt,
  }));

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");

  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(
    padT + innerH
  ).toFixed(1)} L${coords[0].x.toFixed(1)},${(padT + innerH).toFixed(1)} Z`;

  const fmtAxis = (v: number) => {
    const sign = v < 0 ? "-" : "";
    const abs = Math.abs(v);
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(0)}K`;
    return `${sign}$${Math.round(abs)}`;
  };

  const gridVals = [minY, (minY + maxY) / 2, maxY];
  const hovered = hoverIdx !== null ? coords[hoverIdx] : null;

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(padL, Math.min(width - padR, relX));
    const frac = (clamped - padL) / innerW;
    const idx = Math.round(frac * (coords.length - 1));
    setHoverIdx(Math.max(0, Math.min(coords.length - 1, idx)));
  };

  return (
    <div className="chart-interactive-wrap">
      {hovered && (
        <div className="chart-hover-pill">
          {hovered.pt.date} · <strong>{fmtAxis(hovered.pt.pnl)}</strong>
        </div>
      )}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="90-day trader cumulative PnL curve"
        style={{ width: "100%", height: "auto", display: "block", cursor: "crosshair" }}
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.22" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
          </linearGradient>
        </defs>

        {gridVals.map((gv, i) => {
          const y = padT + (1 - (gv - minY) / spanY) * innerH;
          return (
            <g key={i}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                stroke="var(--color-chart-grid)"
                strokeWidth="1"
              />
              <text
                x={padL - 7}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fontFamily="var(--font-mono)"
                fill="var(--color-muted)"
              >
                {fmtAxis(gv)}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill={`url(#${gradId})`} />
        <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinejoin="round" />

        {hovered && (
          <g>
            <line
              x1={hovered.x}
              x2={hovered.x}
              y1={padT}
              y2={padT + innerH}
              stroke="var(--color-rule-strong)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <circle
              cx={hovered.x}
              cy={hovered.y}
              r="4.5"
              fill={strokeColor}
              stroke="var(--color-surface)"
              strokeWidth="2"
            />
          </g>
        )}

        <text
          x={padL}
          y={height - 6}
          fontSize="10"
          fontFamily="var(--font-mono)"
          fill="var(--color-muted)"
        >
          {history[0].date}
        </text>
        <text
          x={width - padR}
          y={height - 6}
          textAnchor="end"
          fontSize="10"
          fontFamily="var(--font-mono)"
          fill="var(--color-muted)"
        >
          {history[history.length - 1].date} · hover to inspect
        </text>
      </svg>
    </div>
  );
}
