import type {
  CopyabilityAssessment,
  CopyabilityFinding,
  TraderArchetype,
  TraderSummary,
  TraderTrade,
} from "./types";

/**
 * Deterministic Copyability Forensics Engine.
 * Separates genuine human-copyable conviction specialists from HFT market-making bots,
 * 99-cent bond scalpers, lucky hot-streak losers, and low-sample whales.
 */
export function assessTraderCopyability(params: {
  trader: TraderSummary;
  trades?: TraderTrade[];
  pnlHistory?: Array<{ date: string; pnl: number }>;
}): CopyabilityAssessment {
  const { trader, trades = [], pnlHistory = [] } = params;

  const roi = Number(trader.roi ?? 0);
  const winRate = Number(trader.winRate ?? 0);
  const tradesTotal = Number(trader.tradesTotal ?? 0);
  const decidedCount = Number(trader.decidedCount ?? 0);
  const pnl = Number(trader.pnl ?? 0);
  const pnl30d = Number(trader.pnl30d ?? 0);
  const unrealized = Number(trader.unrealizedPnl ?? 0);

  // 1. Cadence analysis from recent timestamped fills
  let medianIntervalSec: number | null = null;
  let burstRatioPct: number | null = null;
  let avgClipUsd: number | null = null;
  let buyRatioPct: number | null = null;

  if (trades.length >= 2) {
    const timestamps = trades
      .map((t) => Date.parse(t.timestamp))
      .filter((ts) => Number.isFinite(ts))
      .sort((a, b) => b - a);

    const deltas: number[] = [];
    for (let i = 0; i < timestamps.length - 1; i++) {
      deltas.push(Math.max(0, (timestamps[i] - timestamps[i + 1]) / 1000));
    }
    if (deltas.length > 0) {
      const sortedDeltas = [...deltas].sort((a, b) => a - b);
      const mid = Math.floor(sortedDeltas.length / 2);
      medianIntervalSec =
        sortedDeltas.length % 2 === 0
          ? (sortedDeltas[mid - 1] + sortedDeltas[mid]) / 2
          : sortedDeltas[mid];
      const bursts = deltas.filter((d) => d <= 60).length;
      burstRatioPct = (bursts / deltas.length) * 100;
    }

    const totalUsd = trades.reduce((acc, t) => acc + Math.abs(Number(t.usdValue || 0)), 0);
    avgClipUsd = trades.length > 0 ? totalUsd / trades.length : null;
    const buys = trades.filter((t) => (t.side || "").toUpperCase() === "BUY").length;
    buyRatioPct = (buys / trades.length) * 100;
  }

  // 2. 90-day equity drawdown analysis
  let maxDrawdownUsd = 0;
  let positiveDaysPct = 0;
  if (pnlHistory.length >= 2) {
    let peak = pnlHistory[0].pnl;
    let positiveDays = 0;
    for (let i = 1; i < pnlHistory.length; i++) {
      const cur = pnlHistory[i].pnl;
      const prev = pnlHistory[i - 1].pnl;
      if (cur > peak) peak = cur;
      const dd = peak - cur;
      if (dd > maxDrawdownUsd) maxDrawdownUsd = dd;
      if (cur >= prev) positiveDays += 1;
    }
    positiveDaysPct = (positiveDays / (pnlHistory.length - 1)) * 100;
  }

  // 3. Archetype classification (deterministic hierarchy)
  const findings: CopyabilityFinding[] = [];
  let archetype: TraderArchetype;
  let archetypeLabel: string;
  let score = 50;

  const isAutomatedCadence = medianIntervalSec !== null && medianIntervalSec < 30;
  const isMassiveVelocity = tradesTotal >= 50_000;
  const isBondScalper = winRate >= 90 && roi < 3.0 && decidedCount >= 100;
  const isHotStreakLoser = (pnl < 0 || roi < 0) && pnl30d > 0;
  const isLowSample = decidedCount < 25;

  if (isHotStreakLoser) {
    archetype = "HOT_STREAK_LOSER";
    archetypeLabel = "Hot-streak loser";
    score = 14;
    findings.push({
      severity: "critical",
      title: "Positive 30d board rank masks negative lifetime PnL",
      detail: `Lifetime realized PnL is ${pnl < 0 ? "-" : ""}$${Math.abs(Math.round(pnl)).toLocaleString()} (${roi.toFixed(2)}% ROI) despite a +$${Math.round(pnl30d).toLocaleString()} 30-day streak.`,
    });
  } else if (isBondScalper) {
    archetype = "BOND_SCALPER";
    archetypeLabel = "99¢ bond scalper";
    score = 22;
    findings.push({
      severity: "critical",
      title: `Extreme ${winRate.toFixed(1)}% win rate hides wafer-thin ${roi.toFixed(2)}% ROI`,
      detail:
        "Strategy harvests sub-1% spreads on near-certain outcomes. Even 0.5% human copy slippage flips expected value deeply negative.",
    });
  } else if (
    (isMassiveVelocity && roi < 12) ||
    (isMassiveVelocity && winRate < 50) ||
    (isAutomatedCadence && roi < 12)
  ) {
    archetype = "HFT_MARKET_MAKER";
    archetypeLabel = "HFT market maker";
    score = Math.max(8, Math.min(28, Math.round(12 + Math.max(0, roi) * 1.2)));
    findings.push({
      severity: "critical",
      title: `${tradesTotal.toLocaleString()} fills confirm automated quoting or arb`,
      detail: `Human followers cross the spread as takers against a wallet earning ${roi.toFixed(2)}% ROI on maker rebates and sub-second execution.`,
    });
  } else if (isLowSample) {
    archetype = "LOW_SAMPLE_WHALE";
    archetypeLabel = "Low-sample whale";
    score = Math.max(25, Math.min(48, 22 + decidedCount));
    findings.push({
      severity: "warn",
      title: `Only ${decidedCount} resolved markets on record`,
      detail:
        "Headline dollar profit comes from a handful of concentrated bets — insufficient sample size to separate repeatable forecasting skill from luck.",
    });
  } else if (
    roi >= 8 &&
    winRate >= 55 &&
    decidedCount >= 25 &&
    tradesTotal < 50_000 &&
    !isAutomatedCadence
  ) {
    archetype = "COPYABLE_SPECIALIST";
    archetypeLabel = "Copyable specialist";
    const roiBonus = Math.min(26, roi * 0.9);
    const wrBonus = Math.min(18, (winRate - 50) * 0.55);
    const sampleBonus = Math.min(10, Math.log10(Math.max(10, decidedCount)) * 4);
    const activeBonus = pnl30d > 0 ? 6 : 0;
    score = Math.max(66, Math.min(94, Math.round(38 + roiBonus + wrBonus + sampleBonus + activeBonus)));
    findings.push({
      severity: "pass",
      title: `High ${roi.toFixed(1)}% ROI survives human entry slippage`,
      detail: `${winRate.toFixed(1)}% win rate across ${decidedCount.toLocaleString()} resolved markets with ${tradesTotal.toLocaleString()} total trades leaves generous margin above taker drag.`,
    });
  } else if (isMassiveVelocity && roi >= 12) {
    // High-skill automated bot (like 0xdbdd45 or RN1): genuinely profitable, NOT manually copyable
    archetype = "HFT_MARKET_MAKER";
    archetypeLabel = "Automated sports/arb bot";
    score = Math.max(30, Math.min(44, Math.round(28 + Math.min(14, roi * 0.4))));
    findings.push({
      severity: "warn",
      title: `Genuine ${roi.toFixed(1)}% edge, but executed at machine speed`,
      detail: `${tradesTotal.toLocaleString()} lifetime fills${medianIntervalSec !== null ? ` (median ${medianIntervalSec.toFixed(0)}s between fills)` : ""} make manual mirroring impractical due to fill decay.`,
    });
  } else {
    archetype = "HIGH_CHURN_GRINDER";
    archetypeLabel = "High-churn grinder";
    score = Math.max(32, Math.min(62, Math.round(35 + Math.max(0, roi) * 1.8)));
    findings.push({
      severity: "warn",
      title: `Thin ${roi.toFixed(2)}% net ROI leaves minimal slippage buffer`,
      detail:
        "Moderate win rate and turnover mean late fills or 1.5%+ spread crossing can quickly erase follower edge.",
    });
  }

  // Secondary deterministic findings
  if (medianIntervalSec !== null) {
    if (medianIntervalSec < 30) {
      findings.push({
        severity: "critical",
        title: `Bot-speed fill cadence (median ${medianIntervalSec.toFixed(0)}s between trades)`,
        detail: `${Math.round(burstRatioPct ?? 0)}% of recent fills occur within 60 seconds of the prior trade.`,
      });
    } else if (medianIntervalSec >= 300) {
      findings.push({
        severity: "pass",
        title: `Human-paced execution (median ${Math.round(medianIntervalSec / 60)} min between trades)`,
        detail: `Recent fill cadence gives followers realistic time to inspect liquidity before mirroring.`,
      });
    }
  }

  if (unrealized < -100_000) {
    findings.push({
      severity: "warn",
      title: `Heavy open unrealized loss ($${Math.abs(Math.round(unrealized)).toLocaleString()})`,
      detail:
        "Realized PnL does not reflect large underwater open positions still sitting on the wallet.",
    });
  }

  if (trader.dataTruncated) {
    findings.push({
      severity: "warn",
      title: "Extreme trade count truncated at 20,000-position API cap",
      detail:
        "CoinStats flags dataTruncated = true because this wallet's historical activity exceeds standard position caps — a hallmark of algorithmic volume.",
    });
  }

  if (
    trader.leaderboard &&
    trader.leaderboard.window === "30d" &&
    trader.leaderboard.pnl > 500_000 &&
    pnl30d < 0
  ) {
    findings.push({
      severity: "critical",
      title: `Leaderboard snapshot ($${Math.round(trader.leaderboard.pnl).toLocaleString()}) diverges from reconciled 30d PnL ($${Math.round(pnl30d).toLocaleString()})`,
      detail:
        "Polymarket's gross leaderboard snapshot lags or omits offsetting legs reconciled in CoinStats' full position history.",
    });
  }

  if (pnl30d === 0 && pnl > 100_000) {
    findings.push({
      severity: "warn",
      title: "Dormant over the past 30 days ($0 30d PnL)",
      detail: "Historical profits were earned in earlier cycles; verify recent activity before tracking.",
    });
  }

  // 4. Slippage decay simulation
  // Average binary entry price ~0.45 means 1% price slippage costs ~2.2% ROI drag on invested capital.
  // We model a clean transparent 1:1.6 ROI drag factor (conservative taker/delay penalty).
  const dragMultiplier = 1.6;
  const drags = [
    { dragPct: 0, label: "Wallet fill (0%)" },
    { dragPct: 0.5, label: "Fast bot (+0.5¢)" },
    { dragPct: 1.5, label: "10s copy (+1.5¢)" },
    { dragPct: 3.0, label: "1m copy (+3.0¢)" },
    { dragPct: 5.0, label: "Late chase (+5.0¢)" },
  ];

  const slippageCurve = drags.map((d) => {
    const projectedRoiPct = roi - d.dragPct * dragMultiplier;
    const projected1kPnlUsd = (1000 * projectedRoiPct) / 100;
    return {
      dragPct: d.dragPct,
      label: d.label,
      projectedRoiPct,
      projected1kPnlUsd,
    };
  });

  const breakevenSlippagePct = Math.max(0, roi / dragMultiplier);

  const verdictLabel =
    score >= 65
      ? "Copyable with discipline"
      : score >= 45
        ? "Selective / caution"
        : "Do not mirror";

  const summary =
    archetype === "COPYABLE_SPECIALIST"
      ? `Verified edge (${roi.toFixed(1)}% ROI, ${winRate.toFixed(1)}% WR across ${decidedCount} markets) with ${breakevenSlippagePct.toFixed(1)}¢ slippage buffer before breakeven.`
      : archetype === "BOND_SCALPER"
        ? `High ${winRate.toFixed(1)}% win rate is an illusion for copiers: ${roi.toFixed(2)}% ROI breaks even at just ${breakevenSlippagePct.toFixed(2)}¢ of slippage.`
        : archetype === "HOT_STREAK_LOSER"
          ? `30-day leaderboard spike masks -$${Math.abs(Math.round(pnl)).toLocaleString()} lifetime PnL and ${roi.toFixed(2)}% ROI.`
          : archetype === "HFT_MARKET_MAKER"
            ? `${tradesTotal.toLocaleString()} fills indicate machine execution; copying as a human taker puts you on the wrong side of the spread.`
            : archetype === "LOW_SAMPLE_WHALE"
              ? `Big headline PnL from only ${decidedCount} resolved markets — too few outcomes to prove repeatable edge.`
              : `Thin ${roi.toFixed(2)}% ROI leaves only ${breakevenSlippagePct.toFixed(1)}¢ of slippage tolerance for followers.`;

  return {
    score,
    archetype,
    archetypeLabel,
    verdictLabel,
    summary,
    breakevenSlippagePct,
    slippageCurve,
    cadence: {
      medianIntervalSec,
      burstRatioPct,
      avgClipUsd,
      buyRatioPct,
      sampleSize: trades.length,
    },
    drawdown: {
      maxDrawdownUsd,
      positiveDaysPct,
      daysObserved: pnlHistory.length,
    },
    findings,
  };
}
