import type {
  AuditedPortfolioPosition,
  BidWalkResult,
  MarketOrderBookResponse,
  MarketSignalRow,
  OrderBookLevel,
  PortfolioRiskAudit,
  PortfolioRiskRating,
  PositionRiskStatus,
  TraderPosition,
} from "./types";

/**
 * Walks a descending CLOB bid ladder to compute exact realizable liquidation proceeds
 * when exiting `targetContracts` shares immediately at market.
 */
export function walkBidBook(
  bids: OrderBookLevel[],
  targetContracts: number
): BidWalkResult {
  const sorted = [...bids]
    .filter(
      (l) =>
        Number.isFinite(l.price) &&
        Number.isFinite(l.size) &&
        l.price > 0 &&
        l.size > 0
    )
    .sort((a, b) => b.price - a.price);

  const totalBidDepthUsd = sorted.reduce((acc, l) => acc + l.size * l.price, 0);

  if (sorted.length === 0 || targetContracts <= 0) {
    return {
      requestedContracts: Math.max(0, targetContracts),
      filledContracts: 0,
      unfilledContracts: Math.max(0, targetContracts),
      bestBid: 0,
      exitVwap: 0,
      worstBid: 0,
      realizableUsd: 0,
      exitSlippageBps: 0,
      levelsSwept: 0,
      totalBidDepthUsd,
      exhausted: targetContracts > 0,
    };
  }

  let remaining = targetContracts;
  let proceeds = 0;
  let filled = 0;
  let worstBid = sorted[0].price;
  let levelsSwept = 0;

  for (const level of sorted) {
    if (remaining <= 1e-6) break;
    const taken = Math.min(remaining, level.size);
    proceeds += taken * level.price;
    filled += taken;
    remaining -= taken;
    worstBid = level.price;
    levelsSwept += 1;
  }

  const bestBid = sorted[0].price;
  const exitVwap = filled > 0 ? proceeds / filled : 0;
  const exitSlippageBps =
    bestBid > 0 ? Math.max(0, ((bestBid - exitVwap) / bestBid) * 10_000) : 0;
  const unfilled = Math.max(0, targetContracts - filled);

  return {
    requestedContracts: targetContracts,
    filledContracts: filled,
    unfilledContracts: unfilled,
    bestBid,
    exitVwap,
    worstBid,
    realizableUsd: proceeds,
    exitSlippageBps,
    levelsSwept,
    totalBidDepthUsd,
    exhausted: unfilled > targetContracts * 0.05,
  };
}

function isSignalOpposingSide(signal: string | null | undefined, side: "yes" | "no"): boolean {
  if (!signal) return false;
  const s = signal.toUpperCase();
  if (s.includes("NEUTRAL") || s.includes("INSUFFICIENT") || s.includes("NONE")) return false;
  const bullishYes = s.includes("BUY") || s.includes("BULL") || s.includes("YES");
  const bearishYes = s.includes("SELL") || s.includes("BEAR") || s.includes("NO");
  if (side === "yes") return bearishYes && !bullishYes;
  return bullishYes && !bearishYes;
}

/**
 * Audits an entire wallet's active Polymarket positions against live CLOB exit bid depth,
 * CoinStats Smart Money positioning, and concentration thresholds.
 */
export function auditPortfolioPositions(params: {
  positions: TraderPosition[];
  booksBySlug: Record<string, MarketOrderBookResponse | null | undefined>;
  signalsBySlug: Record<string, MarketSignalRow | undefined>;
}): PortfolioRiskAudit {
  const activePositions = [...params.positions]
    .filter((p) => Number(p.size ?? 0) > 0.01 && Number(p.currentValue ?? 0) > 0.01)
    .sort((a, b) => Number(b.currentValue ?? 0) - Number(a.currentValue ?? 0));

  const totalPaperValueUsd = activePositions.reduce(
    (s, p) => s + Math.max(0, Number(p.currentValue ?? 0)),
    0
  );
  const totalUnrealizedPnlUsd = activePositions.reduce(
    (s, p) => s + Number(p.cashPnl ?? 0),
    0
  );

  let auditedPaperValueUsd = 0;
  let auditedRealizableUsd = 0;
  let clobAuditedCount = 0;
  let liquidityTrapCount = 0;
  let smartMoneyOpposedCount = 0;

  const audited: AuditedPortfolioPosition[] = activePositions.map((pos) => {
    const side: "yes" | "no" =
      (pos.outcome || "").trim().toLowerCase() === "no" ? "no" : "yes";
    const paperValueUsd = Math.max(0, Number(pos.currentValue ?? 0));
    const portfolioSharePct =
      totalPaperValueUsd > 0 ? (paperValueUsd / totalPaperValueUsd) * 100 : 0;

    const book = params.booksBySlug[pos.marketSlug] ?? null;
    const rawBids = book?.books ? (side === "yes" ? book.books.yes.bids : book.books.no.bids) : null;

    let bidWalk: BidWalkResult | null = null;
    let realizableValueUsd = paperValueUsd;
    let exitHaircutUsd = 0;
    let exitHaircutPct = 0;

    if (rawBids && rawBids.length > 0) {
      bidWalk = walkBidBook(rawBids, pos.size);
      clobAuditedCount += 1;
      auditedPaperValueUsd += paperValueUsd;
      realizableValueUsd = bidWalk.realizableUsd;
      auditedRealizableUsd += realizableValueUsd;
      exitHaircutUsd = Math.max(0, paperValueUsd - realizableValueUsd);
      exitHaircutPct = paperValueUsd > 0 ? (exitHaircutUsd / paperValueUsd) * 100 : 0;
    }

    const sig = params.signalsBySlug[pos.marketSlug];
    const smartMoneySignal = sig?.smartMoneySignal ?? null;
    const whaleSignal = sig?.whaleSignal ?? null;
    const smartMoneyOpposed = isSignalOpposingSide(smartMoneySignal, side);
    if (smartMoneyOpposed) smartMoneyOpposedCount += 1;

    let riskStatus: PositionRiskStatus = "CLEAR";
    let riskLabel = "Liquid exit";
    let riskNote = bidWalk
      ? `Full exit clears ${bidWalk.levelsSwept} bid level${bidWalk.levelsSwept === 1 ? "" : "s"} at ${(bidWalk.exitVwap * 100).toFixed(1)}¢ VWAP (${bidWalk.exitSlippageBps.toFixed(0)} bps slip).`
      : "Smaller position (mark-to-market displayed; live CLOB walks top 6 positions by size).";

    const isLiquidityTrap =
      bidWalk !== null &&
      (bidWalk.exhausted || exitHaircutPct >= 8 || bidWalk.exitSlippageBps >= 500);

    if (isLiquidityTrap && bidWalk) {
      liquidityTrapCount += 1;
      riskStatus = "LIQUIDITY_TRAP";
      riskLabel = bidWalk.exhausted ? "Exit book exhausted" : "Heavy exit slippage";
      riskNote = bidWalk.exhausted
        ? `Resting bids absorb only ${Math.floor(bidWalk.filledContracts).toLocaleString()} / ${Math.floor(pos.size).toLocaleString()} shares ($${Math.round(bidWalk.realizableUsd).toLocaleString()} vs. $${Math.round(paperValueUsd).toLocaleString()} mark).`
        : `Sweeping ${bidWalk.levelsSwept} bid levels cuts realized value by $${Math.round(exitHaircutUsd).toLocaleString()} (-${exitHaircutPct.toFixed(1)}%, ${bidWalk.exitSlippageBps.toFixed(0)} bps).`;
    } else if (smartMoneyOpposed) {
      riskStatus = "SMART_MONEY_OPPOSED";
      riskLabel = "Smart money opposed";
      riskNote = `Wallet holds ${pos.outcome}, while CoinStats Smart Money consensus is ${smartMoneySignal}.`;
    } else if (Number(pos.percentPnl ?? 0) <= -35 && paperValueUsd >= 100) {
      riskStatus = "DRAWDOWN_ALERT";
      riskLabel = "Deep drawdown";
      riskNote = `Down ${Number(pos.percentPnl).toFixed(1)}% (${pos.cashPnl < 0 ? "-" : ""}$${Math.abs(Math.round(pos.cashPnl)).toLocaleString()}) vs. ${(pos.avgPrice * 100).toFixed(1)}¢ entry.`;
    }

    return {
      marketSlug: pos.marketSlug,
      eventSlug: pos.eventSlug,
      marketTitle: pos.marketTitle,
      outcome: pos.outcome,
      side,
      size: pos.size,
      avgPrice: pos.avgPrice,
      currentPrice: pos.currentPrice,
      paperValueUsd,
      cashPnlUsd: Number(pos.cashPnl ?? 0),
      percentPnl: Number(pos.percentPnl ?? 0),
      portfolioSharePct,
      bidWalk,
      realizableValueUsd,
      exitHaircutUsd,
      exitHaircutPct,
      smartMoneySignal,
      whaleSignal,
      smartMoneyOpposed,
      riskStatus,
      riskLabel,
      riskNote,
    };
  });

  const totalExitHaircutUsd = Math.max(0, auditedPaperValueUsd - auditedRealizableUsd);
  const exitHaircutPct =
    auditedPaperValueUsd > 0 ? (totalExitHaircutUsd / auditedPaperValueUsd) * 100 : 0;
  const largestPositionPct = audited[0]?.portfolioSharePct ?? 0;
  const top3ConcentrationPct = audited
    .slice(0, 3)
    .reduce((s, p) => s + p.portfolioSharePct, 0);

  let riskRating: PortfolioRiskRating = "HEALTHY";
  let riskLabel = "Liquid & aligned";
  let ruling =
    audited.length === 0
      ? "This wallet currently holds no open Polymarket positions above $0.01."
      : `Top ${clobAuditedCount} open positions clear resting bids cleanly with ${exitHaircutPct.toFixed(1)}% liquidation haircut and zero Smart Money opposition.`;

  if (liquidityTrapCount > 0 || exitHaircutPct >= 8) {
    riskRating = "LIQUIDITY_TRAP";
    riskLabel = "Exit liquidity risk";
    ruling = `${liquidityTrapCount} open position${liquidityTrapCount === 1 ? "" : "s"} cannot exit near mark-to-market: walking live Polymarket bids reduces audited realizable value by $${Math.round(totalExitHaircutUsd).toLocaleString()} (-${exitHaircutPct.toFixed(1)}%).`;
  } else if (smartMoneyOpposedCount > 0) {
    riskRating = "SMART_MONEY_OPPOSED";
    riskLabel = "Smart money opposed";
    ruling = `Exit depth is manageable (-${exitHaircutPct.toFixed(1)}% haircut), but CoinStats Smart Money wallets actively bet against ${smartMoneyOpposedCount} open position${smartMoneyOpposedCount === 1 ? "" : "s"}.`;
  } else if (largestPositionPct >= 50 && audited.length >= 2) {
    riskRating = "CONCENTRATED";
    riskLabel = "Concentrated book";
    ruling = `${largestPositionPct.toFixed(1)}% of open exposure sits in a single binary market. Resting bids support immediate exit (-${exitHaircutPct.toFixed(1)}% haircut).`;
  }

  return {
    riskRating,
    riskLabel,
    ruling,
    openCount: audited.length,
    clobAuditedCount,
    totalPaperValueUsd,
    auditedPaperValueUsd,
    auditedRealizableUsd,
    totalExitHaircutUsd,
    exitHaircutPct,
    totalUnrealizedPnlUsd,
    largestPositionPct,
    top3ConcentrationPct,
    liquidityTrapCount,
    smartMoneyOpposedCount,
    positions: audited,
  };
}
