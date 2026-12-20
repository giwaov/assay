import type { BookWalkResult, ExecutionAuditResult, PriceHistoryPoint } from "@/lib/types";

/**
 * Custom inline SVG Fee & Slippage Waterfall Bar (Hallmark data-viz compliant:
 * hairline grid, zero shadows/3D, tabular numbers, clear zero baseline).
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

  const maxAbs = Math.max(
    4,
    ...items.map((it) => Math.abs(it.value))
  );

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
            <span style={{ color: "var(--color-ink-secondary)" }}>{it.label}</span>
            <div
              style={{
                height: 14,
                backgroundColor: "var(--color-surface-subtle)",
                borderRadius: 2,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${Math.max(widthPct, it.value !== 0 ? 2 : 0)}%`,
                  height: "100%",
                  backgroundColor: it.color,
                  borderRadius: "0 2px 2px 0",
                }}
              />
            </div>
            <span
              className="mono"
              style={{
                textAlign: "right",
                fontWeight: it.label === "Net edge / $1" ? 600 : 500,
                color: "var(--color-ink)",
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
 * Custom inline SVG Polymarket CLOB Ask Depth Ladder showing exact levels swept
 * by the user's dollar order.
 */
export function ClobDepthLadder({
  walk,
  sideLabel,
}: {
  walk: BookWalkResult;
  sideLabel: string;
}) {
  const levels = walk.consumedLevels.slice(0, 10);
  if (levels.length === 0) {
    return (
      <p style={{ fontSize: 13, color: "var(--color-muted)" }}>
        No resting ask levels returned on the Polymarket {sideLabel} book.
      </p>
    );
  }

  const maxAvail = Math.max(1, ...levels.map((l) => l.available));

  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "56px minmax(72px, 1fr) 68px 68px",
          gap: 8,
          fontSize: 11.5,
          color: "var(--color-muted)",
          paddingBottom: 4,
          borderBottom: "1px solid var(--color-rule)",
        }}
      >
        <span>Ask</span>
        <span>Book depth ({sideLabel})</span>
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
            style={{
              display: "grid",
              gridTemplateColumns: "56px minmax(72px, 1fr) 68px 68px",
              gap: 8,
              alignItems: "center",
              fontSize: 12,
            }}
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
                height: 14,
                backgroundColor: "var(--color-surface-subtle)",
                position: "relative",
                borderRadius: 2,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  width: `${totalW}%`,
                  backgroundColor: "var(--color-chart-depth-free)",
                }}
              />
              {isSwept && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: `${takenW}%`,
                    backgroundColor: "var(--color-chart-depth-used)",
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
 * Clean 7-day Yes Probability Line Chart (inline SVG, single y-axis, hairline rules).
 */
export function ProbabilityHistoryChart({
  points,
  kalshiPrice,
}: {
  points: PriceHistoryPoint[];
  kalshiPrice?: number | null;
}) {
  if (!points || points.length < 2) {
    return (
      <p style={{ fontSize: 12.5, color: "var(--color-muted)" }}>
        Price history unavailable for this contract window.
      </p>
    );
  }

  const width = 560;
  const height = 132;
  const padL = 40;
  const padR = 14;
  const padT = 12;
  const padB = 22;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const vals = points.map((pt) => pt.p);
  if (kalshiPrice !== null && kalshiPrice !== undefined && Number.isFinite(kalshiPrice)) {
    vals.push(kalshiPrice);
  }
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const pad = Math.max(0.03, (rawMax - rawMin) * 0.2);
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

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="7-day Polymarket Yes probability trajectory"
      style={{ width: "100%", height: "auto", display: "block" }}
    >
      <defs>
        <linearGradient id="probFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--color-chart-line)" stopOpacity="0.16" />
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
              stroke="var(--color-rule)"
              strokeWidth="1"
            />
            <text
              x={padL - 6}
              y={y + 4}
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

      <path d={areaPath} fill="url(#probFill)" />
      <path d={linePath} fill="none" stroke="var(--color-chart-line)" strokeWidth="2" />

      {kalshiY !== null && kalshiPrice !== null && kalshiPrice !== undefined && (
        <g>
          <line
            x1={padL}
            x2={width - padR}
            y1={kalshiY}
            y2={kalshiY}
            stroke="var(--color-pass)"
            strokeWidth="1.5"
          />
          <text
            x={width - padR - 4}
            y={Math.max(padT + 10, kalshiY - 4)}
            textAnchor="end"
            fontSize="10"
            fontFamily="var(--font-mono)"
            fill="var(--color-ink)"
          >
            Kalshi now {(kalshiPrice * 100).toFixed(1)}¢
          </text>
        </g>
      )}

      <text
        x={padL}
        y={height - 5}
        fontSize="10"
        fontFamily="var(--font-mono)"
        fill="var(--color-muted)"
      >
        {startDate}
      </text>
      <text
        x={width - padR}
        y={height - 5}
        textAnchor="end"
        fontSize="10"
        fontFamily="var(--font-mono)"
        fill="var(--color-muted)"
      >
        {endDate} (axis: {(minY * 100).toFixed(0)}¢–{(maxY * 100).toFixed(0)}¢)
      </text>
    </svg>
  );
}

/**
 * 90-day Trader Cumulative PnL Curve (inline SVG).
 */
export function TraderEquityCurve({
  history,
}: {
  history: Array<{ date: string; pnl: number }>;
}) {
  if (!history || history.length < 2) {
    return (
      <p style={{ fontSize: 12.5, color: "var(--color-muted)" }}>
        Daily PnL history unavailable for this wallet.
      </p>
    );
  }

  const width = 560;
  const height = 140;
  const padL = 62;
  const padR = 14;
  const padT = 12;
  const padB = 22;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const vals = history.map((h) => h.pnl);
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const pad = Math.max(100, (rawMax - rawMin) * 0.12);
  const minY = rawMin - pad;
  const maxY = rawMax + pad;
  const spanY = Math.max(1, maxY - minY);

  const rising = history[history.length - 1].pnl >= history[0].pnl;
  const strokeColor = rising ? "var(--color-pass)" : "var(--color-fail)";

  const coords = history.map((pt, i) => ({
    x: padL + (i / (history.length - 1)) * innerW,
    y: padT + (1 - (pt.pnl - minY) / spanY) * innerH,
  }));

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");

  const fmtAxis = (v: number) => {
    const sign = v < 0 ? "-" : "";
    const abs = Math.abs(v);
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(0)}K`;
    return `${sign}$${Math.round(abs)}`;
  };

  const gridVals = [minY, (minY + maxY) / 2, maxY];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="90-day trader cumulative PnL curve"
      style={{ width: "100%", height: "auto", display: "block" }}
    >
      {gridVals.map((gv, i) => {
        const y = padT + (1 - (gv - minY) / spanY) * innerH;
        return (
          <g key={i}>
            <line
              x1={padL}
              x2={width - padR}
              y1={y}
              y2={y}
              stroke="var(--color-rule)"
              strokeWidth="1"
            />
            <text
              x={padL - 6}
              y={y + 4}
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

      <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2" />

      <text
        x={padL}
        y={height - 5}
        fontSize="10"
        fontFamily="var(--font-mono)"
        fill="var(--color-muted)"
      >
        {history[0].date}
      </text>
      <text
        x={width - padR}
        y={height - 5}
        textAnchor="end"
        fontSize="10"
        fontFamily="var(--font-mono)"
        fill="var(--color-muted)"
      >
        {history[history.length - 1].date}
      </text>
    </svg>
  );
}
