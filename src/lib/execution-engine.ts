import type {
  AuditVerdictCode,
  BookWalkResult,
  CrossVenueLeg,
  CrossVenuePairData,
  ExecutionAuditResult,
  KalshiOrderBookResponse,
  MarketOrderBookResponse,
  OrderBookLevel,
  ParityFlag,
  VenueFeeSchedule,
} from "./types";

export const TBILL_BENCHMARK_PCT = 4.5;

/**
 * Exact quadratic venue fee calculation driven directly by CoinStats' live `fee` metadata.
 * - Kalshi taker: ceil(multiplier * rate * C * P * (1 - P) * 100) / 100  (standard rate = 0.07)
 * - Kalshi maker: ceil(multiplier * makerRate * C * P * (1 - P) * 100) / 100  (e.g. 0.0175 on sports)
 * - Polymarket taker: C * rate * P * (1 - P)  (0.01 politics, 0.05 sports, 0.07 crypto, 0 geopolitics)
 * - Polymarket maker: 0
 */
export function computeVenueFee(
  venue: string,
  contracts: number,
  price: number,
  fee: VenueFeeSchedule | null | undefined,
  mode: "taker" | "maker"
): { feeUsd: number; feePerContract: number; formulaText: string } {
  const clampedP = Math.max(0.001, Math.min(0.999, price));
  const c = Math.max(0, contracts);
  const isKalshi = venue === "kalshi";

  if (!fee) {
    if (isKalshi && mode === "taker") {
      const raw = 0.07 * c * clampedP * (1 - clampedP);
      const rounded = Math.ceil(Number((raw * 100).toFixed(6))) / 100;
      return {
        feeUsd: rounded,
        feePerContract: c > 0 ? rounded / c : 0,
        formulaText: "ceil(0.07 × C × P × (1−P))",
      };
    }
    return {
      feeUsd: 0,
      feePerContract: 0,
      formulaText: mode === "maker" ? "Maker 0%" : "0% fee",
    };
  }

  if (fee.type === "none" || (fee.rate === 0 && !fee.makerRate)) {
    return {
      feeUsd: 0,
      feePerContract: 0,
      formulaText: "0% (fee-exempt market)",
    };
  }

  const multiplier = fee.multiplier ?? 1;

  if (mode === "maker") {
    const makerRate = fee.makerRate ?? 0;
    if (makerRate <= 0) {
      const rebateText = fee.rebateRate
        ? `Maker 0% (${Math.round(fee.rebateRate * 100)}% rebate pool)`
        : "Maker 0%";
      return { feeUsd: 0, feePerContract: 0, formulaText: rebateText };
    }
    const raw = multiplier * makerRate * c * clampedP * (1 - clampedP);
    const feeUsd = isKalshi ? Math.ceil(Number((raw * 100).toFixed(6))) / 100 : raw;
    return {
      feeUsd,
      feePerContract: c > 0 ? feeUsd / c : 0,
      formulaText: `${isKalshi ? "ceil(" : ""}${makerRate} × C × P × (1−P)${isKalshi ? ")" : ""}`,
    };
  }

  const rate = fee.rate ?? (isKalshi ? 0.07 : 0);
  if (rate <= 0) {
    return { feeUsd: 0, feePerContract: 0, formulaText: "0% taker fee" };
  }

  const raw = multiplier * rate * c * clampedP * (1 - clampedP);
  const feeUsd = isKalshi ? Math.ceil(Number((raw * 100).toFixed(6))) / 100 : raw;
  const multPrefix = multiplier !== 1 ? `${multiplier} × ` : "";
  return {
    feeUsd,
    feePerContract: c > 0 ? feeUsd / c : 0,
    formulaText: isKalshi
      ? `ceil(${multPrefix}${rate} × C × P × (1−P))`
      : `${multPrefix}${rate} × C × P × (1−P)`,
  };
}

/**
 * Walks an ascending Polymarket CLOB ask ladder for `targetContracts` shares.
 * Returns exact VWAP fill price, slippage in bps, levels swept, and shortfalls.
 */
export function walkAskBook(
  asks: OrderBookLevel[],
  targetContracts: number
): BookWalkResult {
  const sorted = [...asks]
    .filter((l) => Number.isFinite(l.price) && Number.isFinite(l.size) && l.price > 0 && l.size > 0)
    .sort((a, b) => a.price - b.price);

  const totalDepthContracts = sorted.reduce((acc, l) => acc + l.size, 0);
  const totalDepthUsd = sorted.reduce((acc, l) => acc + l.size * l.price, 0);

  if (sorted.length === 0 || targetContracts <= 0) {
    return {
      requestedContracts: targetContracts,
      filledContracts: 0,
      unfilledContracts: Math.max(0, targetContracts),
      bestAsk: 0,
      vwapPrice: 0,
      worstPrice: 0,
      slippageCents: 0,
      slippageBps: 0,
      levelsSwept: 0,
      totalDepthContracts,
      totalDepthUsd,
      consumedLevels: [],
    };
  }

  let remaining = targetContracts;
  let totalCost = 0;
  let filled = 0;
  let worstPrice = sorted[0].price;
  let levelsSwept = 0;
  let cumulativeUsd = 0;
  const consumedLevels: BookWalkResult["consumedLevels"] = [];

  for (const level of sorted) {
    const taken = remaining > 0 ? Math.min(remaining, level.size) : 0;
    if (taken > 0) {
      totalCost += taken * level.price;
      filled += taken;
      remaining -= taken;
      worstPrice = level.price;
      levelsSwept += 1;
    }
    cumulativeUsd += level.size * level.price;
    if (consumedLevels.length < 12) {
      consumedLevels.push({
        price: level.price,
        available: level.size,
        taken,
        cumulativeUsd,
      });
    }
  }

  const bestAsk = sorted[0].price;
  const vwapPrice = filled > 0 ? totalCost / filled : bestAsk;
  const slippageCents = Math.max(0, (vwapPrice - bestAsk) * 100);
  const slippageBps = bestAsk > 0 ? ((vwapPrice - bestAsk) / bestAsk) * 10_000 : 0;

  return {
    requestedContracts: targetContracts,
    filledContracts: filled,
    unfilledContracts: Math.max(0, targetContracts - filled),
    bestAsk,
    vwapPrice,
    worstPrice,
    slippageCents,
    slippageBps,
    levelsSwept,
    totalDepthContracts,
    totalDepthUsd,
    consumedLevels,
  };
}

/**
 * Walks an ascending ask ladder strictly up to a USD budget (`budgetUsd`),
 * preventing contract-count overshoot when price rises across deep levels.
 */
export function walkAskBookByUsd(
  asks: OrderBookLevel[],
  budgetUsd: number
): BookWalkResult & { spentUsd: number; budgetExhausted: boolean } {
  const sorted = [...asks]
    .filter((l) => Number.isFinite(l.price) && Number.isFinite(l.size) && l.price > 0 && l.size > 0)
    .sort((a, b) => a.price - b.price);

  const totalDepthContracts = sorted.reduce((acc, l) => acc + l.size, 0);
  const totalDepthUsd = sorted.reduce((acc, l) => acc + l.size * l.price, 0);

  if (sorted.length === 0 || budgetUsd <= 0) {
    return {
      requestedContracts: 0,
      filledContracts: 0,
      unfilledContracts: 0,
      bestAsk: 0,
      vwapPrice: 0,
      worstPrice: 0,
      slippageCents: 0,
      slippageBps: 0,
      levelsSwept: 0,
      totalDepthContracts,
      totalDepthUsd,
      consumedLevels: [],
      spentUsd: 0,
      budgetExhausted: true,
    };
  }

  let remainingUsd = budgetUsd;
  let spentUsd = 0;
  let filled = 0;
  let worstPrice = sorted[0].price;
  let levelsSwept = 0;
  let cumulativeUsd = 0;
  const consumedLevels: BookWalkResult["consumedLevels"] = [];

  for (const level of sorted) {
    const levelNotional = level.size * level.price;
    let taken = 0;
    if (remainingUsd > 1e-6) {
      const spendHere = Math.min(remainingUsd, levelNotional);
      taken = spendHere / level.price;
      spentUsd += spendHere;
      remainingUsd -= spendHere;
      filled += taken;
      worstPrice = level.price;
      levelsSwept += 1;
    }
    cumulativeUsd += levelNotional;
    if (consumedLevels.length < 12) {
      consumedLevels.push({
        price: level.price,
        available: level.size,
        taken,
        cumulativeUsd,
      });
    }
  }

  const bestAsk = sorted[0].price;
  const vwapPrice = filled > 0 ? spentUsd / filled : bestAsk;
  const slippageCents = Math.max(0, (vwapPrice - bestAsk) * 100);
  const slippageBps = bestAsk > 0 ? ((vwapPrice - bestAsk) / bestAsk) * 10_000 : 0;

  return {
    requestedContracts: filled,
    filledContracts: filled,
    unfilledContracts: remainingUsd > 1 ? remainingUsd / worstPrice : 0,
    bestAsk,
    vwapPrice,
    worstPrice,
    slippageCents,
    slippageBps,
    levelsSwept,
    totalDepthContracts,
    totalDepthUsd,
    consumedLevels,
    spentUsd,
    budgetExhausted: remainingUsd > 1,
  };
}

/**
 * Extracts years, calendar dates, and key governance/event wording differences
 * between Polymarket and Kalshi contract questions.
 */
function analyzeWordingAndDates(
  pmLeg: CrossVenueLeg,
  kalshiLeg: CrossVenueLeg
): {
  expiryDiffHours: number | null;
  expiryDiffDays: number | null;
  flags: ParityFlag[];
  hasCriticalTrap: boolean;
} {
  const flags: ParityFlag[] = [];
  let hasCriticalTrap = false;

  // 1. Expiration timestamp delta
  let expiryDiffHours: number | null = null;
  let expiryDiffDays: number | null = null;
  if (pmLeg.endDate && kalshiLeg.endDate) {
    const pmTime = Date.parse(pmLeg.endDate);
    const kTime = Date.parse(kalshiLeg.endDate);
    if (Number.isFinite(pmTime) && Number.isFinite(kTime)) {
      expiryDiffHours = Math.abs(pmTime - kTime) / (1000 * 60 * 60);
      expiryDiffDays = expiryDiffHours / 24;

      if (expiryDiffDays >= 30) {
        hasCriticalTrap = true;
        const years = expiryDiffDays / 365.25;
        const spanText =
          years >= 1
            ? `${years.toFixed(1)} years (${Math.round(expiryDiffDays).toLocaleString()} days)`
            : `${Math.round(expiryDiffDays)} days`;
        flags.push({
          id: "expiry-horizon",
          severity: "critical",
          title: `Expiration horizon mismatch (${spanText})`,
          detail: `Polymarket ends ${pmLeg.endDate.slice(0, 10)} while Kalshi ends ${kalshiLeg.endDate.slice(0, 10)}. Buying opposite sides does not hedge the intervening window.`,
        });
      } else if (expiryDiffDays > 3) {
        // Check if one ends meaningfully earlier (e.g., 24 days on a 40-day contract)
        const minEnd = Math.min(pmTime, kTime);
        const daysLeft = Math.max(1, (minEnd - Date.now()) / (1000 * 60 * 60 * 24));
        const ratio = expiryDiffDays / daysLeft;
        const isCritical = expiryDiffDays >= 10 || ratio > 0.25;
        if (isCritical) hasCriticalTrap = true;
        flags.push({
          id: "expiry-gap",
          severity: isCritical ? "critical" : "warn",
          title: `Resolution cutoff differs by ${expiryDiffDays.toFixed(1)} days`,
          detail: `Polymarket closes ${pmLeg.endDate.slice(0, 10)} vs. Kalshi ${kalshiLeg.endDate.slice(0, 10)}. An event occurring inside this gap can make both legs lose.`,
        });
      } else if (expiryDiffHours >= 12) {
        flags.push({
          id: "expiry-hours",
          severity: "warn",
          title: `Cutoff timestamp differs by ${Math.round(expiryDiffHours)} hours`,
          detail: `Polymarket closes ${pmLeg.endDate.replace("T", " ").slice(0, 16)} UTC vs. Kalshi ${kalshiLeg.endDate.replace("T", " ").slice(0, 16)} UTC. Late-day announcements risk split settlement.`,
        });
      } else {
        flags.push({
          id: "expiry-aligned",
          severity: "pass",
          title: "Expiration windows aligned",
          detail: `Both contracts close within ${expiryDiffHours < 1 ? "1 hour" : `${Math.round(expiryDiffHours)} hours`} of each other.`,
        });
      }
    }
  }

  // 2. Automated match confidence check
  const conf = kalshiLeg.confidence ?? pmLeg.confidence;
  const method = kalshiLeg.method ?? pmLeg.method;
  if (method === "game" || (conf !== null && conf >= 0.92)) {
    flags.push({
      id: "match-confidence",
      severity: "pass",
      title: `High cross-venue match confidence (${conf !== null ? `${Math.round(conf * 100)}%` : "exact game"})`,
      detail: `Matched via ${method ?? "verified"} matcher across both venues.`,
    });
  } else if (conf !== null && conf < 0.80) {
    hasCriticalTrap = true;
    flags.push({
      id: "match-confidence",
      severity: "critical",
      title: `Low automated match confidence (${Math.round(conf * 100)}%)`,
      detail: `Paired by embedding similarity (${method ?? "embedding"}). Inspect both questions verbatim before committing capital.`,
    });
  } else if (conf !== null && conf < 0.90) {
    flags.push({
      id: "match-confidence",
      severity: "warn",
      title: `Embedding match confidence ${Math.round(conf * 100)}%`,
      detail: `Verify that exact trigger criteria match across Polymarket and Kalshi.`,
    });
  }

  // 3. Semantic wording checks (years & sensitive legal nouns)
  const pmQ = (pmLeg.question || "").toLowerCase();
  const kQ = (kalshiLeg.question || "").toLowerCase();

  const pmYears = new Set(pmQ.match(/\b20\d{2}\b/g) ?? []);
  const kYears = new Set(kQ.match(/\b20\d{2}\b/g) ?? []);
  if (pmYears.size > 0 && kYears.size > 0 && (expiryDiffDays === null || expiryDiffDays > 3)) {
    const pmArr = [...pmYears].sort().join(",");
    const kArr = [...kYears].sort().join(",");
    if (pmArr !== kArr) {
      hasCriticalTrap = true;
      flags.push({
        id: "year-text-diff",
        severity: "critical",
        title: `Different target year in question text (${pmArr} vs. ${kArr})`,
        detail: `Question text references different calendar years on Polymarket versus Kalshi.`,
      });
    }
  }

  const wordingPairs: Array<[string, string, string]> = [
    ["leader", "head of state", `"leader" (de facto) vs. "head of state" (constitutional title)`],
    ["announce", "agree", `"announce" vs. "agree" / formal ratification threshold`],
    ["out as", "leave", `Forced removal vs. voluntary departure / interim caretaker wording`],
    ["release", "announce", `Public release vs. official announcement criteria`],
  ];
  for (const [a, b, desc] of wordingPairs) {
    const mismatch = (pmQ.includes(a) && kQ.includes(b) && !pmQ.includes(b)) ||
      (kQ.includes(a) && pmQ.includes(b) && !kQ.includes(b));
    if (mismatch) {
      flags.push({
        id: `wording-${a}-${b}`,
        severity: "warn",
        title: "Divergent settlement phrasing detected",
        detail: `Contract wording differs: ${desc}.`,
      });
    }
  }

  // 4. Oracle vs CFTC authority notice
  flags.push({
    id: "oracle-regime",
    severity: "info",
    title: "Dual settlement authority: UMA Oracle vs. CFTC Exchange",
    detail:
      "Polymarket resolves via decentralized UMA optimistic oracle votes; Kalshi resolves under CFTC-regulated literal contract rules.",
  });

  return { expiryDiffHours, expiryDiffDays, flags, hasCriticalTrap };
}

/**
 * Full deterministic Pre-Trade Execution Audit for a Polymarket ↔ Kalshi pair.
 * Works both for fast list previews (book = null) and deep live CLOB audits (book provided).
 */
export function runExecutionAudit(params: {
  pair: CrossVenuePairData;
  stakeUsd: number;
  mode: "taker" | "maker";
  orderBook?: MarketOrderBookResponse | null;
  kalshiOrderBook?: KalshiOrderBookResponse | null;
}): ExecutionAuditResult {
  const { pair, mode, orderBook, kalshiOrderBook } = params;
  const stakeUsd = Math.max(50, Math.min(250_000, Number.isFinite(params.stakeUsd) ? params.stakeUsd : 1000));

  const pmLeg = pair.legs.find((l) => l.venue === "polymarket") ?? pair.legs[0];
  const kalshiLeg = pair.legs.find((l) => l.venue === "kalshi") ?? pair.legs[1] ?? pair.legs[0];

  const pmYesMid = pmLeg.yesPrice ?? pmLeg.midpoint ?? 0.5;
  const pmNoMid = pmLeg.noPrice ?? 1 - pmYesMid;
  const kYesMid = kalshiLeg.yesPrice ?? kalshiLeg.midpoint ?? 0.5;
  const kNoMid = kalshiLeg.noPrice ?? 1 - kYesMid;

  // Determine the profitable cross-venue arbitrage orientation:
  // Option A: Buy Yes on Polymarket + Buy No on Kalshi (cost = pmYes + kNo)
  // Option B: Buy No on Polymarket + Buy Yes on Kalshi (cost = pmNo + kYes)
  const costAMid = pmYesMid + kNoMid;
  const costBMid = pmNoMid + kYesMid;
  const useOptionA = costAMid <= costBMid;

  const pmSide: "yes" | "no" = useOptionA ? "yes" : "no";
  const kalshiSide: "yes" | "no" = useOptionA ? "no" : "yes";

  const pmMidpointUnit = pmSide === "yes" ? pmYesMid : pmNoMid;
  const kalshiMidpointUnit = kalshiSide === "yes" ? kYesMid : kNoMid;
  const grossMidpointCostPerPair = pmMidpointUnit + kalshiMidpointUnit;
  const headlineSpreadPct = Math.abs(pmYesMid - kYesMid) * 100;

  // Determine entry ask/bid on Kalshi (preferring live L2 book when available)
  const kYesAsk =
    (kalshiOrderBook?.books?.yes?.askLevels ?? 0) > 0
      ? kalshiOrderBook!.books.yes.bestAsk
      : kalshiLeg.bestAsk ?? kYesMid;
  const kYesBid =
    (kalshiOrderBook?.books?.yes?.bidLevels ?? 0) > 0
      ? kalshiOrderBook!.books.yes.bestBid
      : kalshiLeg.bestBid ?? kYesMid;
  // Buying No on Kalshi crosses the No ask = 1 - Yes bid (taker) or rests near No bid (maker)
  const kNoAsk =
    (kalshiOrderBook?.books?.no?.askLevels ?? 0) > 0
      ? kalshiOrderBook!.books.no.bestAsk
      : Math.max(0.001, Math.min(0.999, 1 - kYesBid));
  const kNoBid =
    (kalshiOrderBook?.books?.no?.bidLevels ?? 0) > 0
      ? kalshiOrderBook!.books.no.bestBid
      : Math.max(0.001, Math.min(0.999, 1 - kYesAsk));

  const kalshiTopUnit =
    mode === "taker"
      ? kalshiSide === "yes"
        ? kYesAsk
        : kNoAsk
      : kalshiSide === "yes"
        ? Math.max(0.001, kYesBid)
        : Math.max(0.001, kNoBid);

  // Polymarket top-of-book fallback when CLOB isn't fetched yet
  const pmYesAsk = orderBook?.books?.yes?.bestAsk ?? pmLeg.bestAsk ?? pmYesMid;
  const pmYesBid = orderBook?.books?.yes?.bestBid ?? pmLeg.bestBid ?? pmYesMid;
  const pmNoAsk =
    orderBook?.books?.no?.bestAsk ?? Math.max(0.001, Math.min(0.999, 1 - pmYesBid));
  const pmNoBid =
    orderBook?.books?.no?.bestBid ?? Math.max(0.001, Math.min(0.999, 1 - pmYesAsk));

  const pmTopUnit =
    mode === "taker"
      ? pmSide === "yes"
        ? pmYesAsk
        : pmNoAsk
      : pmSide === "yes"
        ? Math.max(0.001, pmYesBid)
        : Math.max(0.001, pmNoBid);

  // Solve matched contract count C iteratively so total outlay (dual L2 sweeps + quadratic fees) fits stakeUsd
  const activePmAsks =
    mode === "taker" && orderBook?.books
      ? pmSide === "yes"
        ? orderBook.books.yes.asks
        : orderBook.books.no.asks
      : null;

  const activeKalshiAsks =
    mode === "taker" && kalshiOrderBook?.books
      ? kalshiSide === "yes"
        ? kalshiOrderBook.books.yes.asks
        : kalshiOrderBook.books.no.asks
      : null;

  let contracts = Math.floor(stakeUsd / Math.max(0.05, pmTopUnit + kalshiTopUnit));
  let pmBookWalk: BookWalkResult | null = null;
  let kalshiBookWalk: BookWalkResult | null = null;
  let pmUnitEntry = pmTopUnit;
  let kalshiUnitEntry = kalshiTopUnit;

  for (let i = 0; i < 4; i++) {
    if (activePmAsks && activePmAsks.length > 0) {
      pmBookWalk = walkAskBook(activePmAsks, Math.max(1, contracts));
      pmUnitEntry = pmBookWalk.filledContracts > 0 ? pmBookWalk.vwapPrice : pmTopUnit;
    } else {
      pmUnitEntry = pmTopUnit;
    }

    if (activeKalshiAsks && activeKalshiAsks.length > 0) {
      kalshiBookWalk = walkAskBook(activeKalshiAsks, Math.max(1, contracts));
      kalshiUnitEntry =
        kalshiBookWalk.filledContracts > 0 ? kalshiBookWalk.vwapPrice : kalshiTopUnit;
    } else {
      kalshiUnitEntry = kalshiTopUnit;
    }

    const pmFeeEst = computeVenueFee("polymarket", contracts, pmUnitEntry, pmLeg.fee, mode).feeUsd;
    const kFeeEst = computeVenueFee("kalshi", contracts, kalshiUnitEntry, kalshiLeg.fee, mode).feeUsd;
    const estCost = contracts * (pmUnitEntry + kalshiUnitEntry) + pmFeeEst + kFeeEst;
    if (estCost <= 0) break;
    const nextContracts = Math.max(1, Math.floor((contracts * stakeUsd) / estCost));
    if (Math.abs(nextContracts - contracts) <= 1) {
      contracts = nextContracts;
      break;
    }
    contracts = nextContracts;
  }

  // Final dual-venue walk & fee pass with converged contract count
  if (orderBook?.books) {
    const rawAsks = pmSide === "yes" ? orderBook.books.yes.asks : orderBook.books.no.asks;
    pmBookWalk = walkAskBook(rawAsks, contracts);
    if (mode === "taker" && pmBookWalk.filledContracts > 0) {
      pmUnitEntry = pmBookWalk.vwapPrice;
    }
  }
  if (kalshiOrderBook?.books) {
    const rawKAsks =
      kalshiSide === "yes" ? kalshiOrderBook.books.yes.asks : kalshiOrderBook.books.no.asks;
    kalshiBookWalk = walkAskBook(rawKAsks, contracts);
    if (mode === "taker" && kalshiBookWalk.filledContracts > 0) {
      kalshiUnitEntry = kalshiBookWalk.vwapPrice;
    }
  }

  // If either venue's live L2 book lacks enough asks to fill contracts in taker mode, cap executable contracts realistically
  const pmBookInsufficient =
    mode === "taker" && pmBookWalk !== null && pmBookWalk.unfilledContracts > contracts * 0.05;
  const kalshiBookInsufficient =
    mode === "taker" &&
    kalshiBookWalk !== null &&
    kalshiBookWalk.unfilledContracts > contracts * 0.05;
  const bookInsufficient = pmBookInsufficient || kalshiBookInsufficient;

  let executableContracts = contracts;
  if (pmBookInsufficient && pmBookWalk) {
    executableContracts = Math.min(executableContracts, Math.floor(pmBookWalk.filledContracts));
  }
  if (kalshiBookInsufficient && kalshiBookWalk) {
    executableContracts = Math.min(executableContracts, Math.floor(kalshiBookWalk.filledContracts));
  }

  const pmFeeCalc = computeVenueFee(
    "polymarket",
    executableContracts,
    pmUnitEntry,
    pmLeg.fee,
    mode
  );
  const kalshiFeeCalc = computeVenueFee(
    "kalshi",
    executableContracts,
    kalshiUnitEntry,
    kalshiLeg.fee,
    mode
  );

  const executableCostPerPair = pmUnitEntry + kalshiUnitEntry;
  const totalEntryUsd = executableContracts * executableCostPerPair;
  const totalFeesUsd = pmFeeCalc.feeUsd + kalshiFeeCalc.feeUsd;
  const totalOutlayUsd = totalEntryUsd + totalFeesUsd;
  const guaranteedPayoutUsd = executableContracts * 1.0;
  const netProfitUsd = guaranteedPayoutUsd - totalOutlayUsd;
  const netReturnPct = totalOutlayUsd > 0 ? (netProfitUsd / totalOutlayUsd) * 100 : 0;

  const totalSlippageUsd = Math.max(
    0,
    executableContracts * (executableCostPerPair - grossMidpointCostPerPair)
  );

  // Days to resolution (use max of both endDates because capital stays locked until final settlement)
  const nowMs = Date.now();
  const pmEndMs = pmLeg.endDate ? Date.parse(pmLeg.endDate) : NaN;
  const kEndMs = kalshiLeg.endDate ? Date.parse(kalshiLeg.endDate) : NaN;
  const validEnds = [pmEndMs, kEndMs].filter((x) => Number.isFinite(x) && x > nowMs);
  const finalEndMs = validEnds.length > 0 ? Math.max(...validEnds) : NaN;
  const daysToExpiry = Number.isFinite(finalEndMs)
    ? Math.max(1, (finalEndMs - nowMs) / (1000 * 60 * 60 * 24))
    : null;

  // Annualized simple/compounded IRR (capped visually only at display layer)
  let annualizedIrrPct: number | null = null;
  if (daysToExpiry !== null && totalOutlayUsd > 0) {
    const simpleReturn = netProfitUsd / totalOutlayUsd;
    if (simpleReturn <= -1) {
      annualizedIrrPct = -100;
    } else if (daysToExpiry >= 7) {
      annualizedIrrPct = (Math.pow(1 + simpleReturn, 365 / daysToExpiry) - 1) * 100;
    } else {
      // Avoid explosive short-window compounding distortion (<7d): linearize
      annualizedIrrPct = simpleReturn * (365 / daysToExpiry) * 100;
    }
  }

  // Kalshi capacity check (exact L2 orderbook when available; top-of-book + OI fallback otherwise)
  const kalshiLegUsd = executableContracts * kalshiUnitEntry;
  const kalshiVol24 = kalshiLeg.volume24hr ?? 0;
  const kalshiOI = kalshiLeg.openInterest ?? 0;
  const kalshiDepthProxy = Math.max(kalshiVol24, kalshiOI * 0.25);
  let kalshiCapacityTight = false;
  let kalshiCapacityNote = "";

  if (kalshiBookWalk) {
    if (kalshiBookInsufficient) {
      kalshiCapacityTight = true;
      kalshiCapacityNote = `Live Kalshi ${kalshiSide.toUpperCase()} book exhausted at ${Math.floor(kalshiBookWalk.filledContracts).toLocaleString()} / ${contracts.toLocaleString()} contracts ($${Math.round(kalshiBookWalk.totalDepthUsd).toLocaleString()} total resting asks).`;
    } else if (kalshiBookWalk.slippageBps > 200) {
      kalshiCapacityTight = true;
      kalshiCapacityNote = `Live Kalshi L2 walk sweeps ${kalshiBookWalk.levelsSwept} ask level${kalshiBookWalk.levelsSwept === 1 ? "" : "s"} to ${(kalshiBookWalk.vwapPrice * 100).toFixed(2)}¢ VWAP (+${kalshiBookWalk.slippageBps.toFixed(0)} bps slippage; $${Math.round(kalshiBookWalk.totalDepthUsd).toLocaleString()} total ask depth).`;
    } else {
      kalshiCapacityNote = `Live Kalshi L2 ${kalshiSide === "yes" ? "Yes" : "No"} book walked cleanly across ${kalshiBookWalk.levelsSwept} level${kalshiBookWalk.levelsSwept === 1 ? "" : "s"} at ${(kalshiBookWalk.vwapPrice * 100).toFixed(2)}¢ VWAP ($${Math.round(kalshiBookWalk.totalDepthUsd).toLocaleString()} resting ask depth).`;
    }
  } else if (kalshiVol24 <= 0 && kalshiOI < 500) {
    kalshiCapacityTight = true;
    kalshiCapacityNote =
      "Kalshi shows $0 24h volume and negligible open interest. Quote is likely stale or unfillable.";
  } else if (kalshiVol24 <= 0) {
    kalshiCapacityTight = true;
    kalshiCapacityNote = `Kalshi shows $0 24h volume ($${Math.round(kalshiOI).toLocaleString()} OI). Verify live book depth on Kalshi before lifting.`;
  } else if (kalshiLegUsd > kalshiDepthProxy * 0.35 && kalshiLegUsd > 250) {
    kalshiCapacityTight = true;
    kalshiCapacityNote = `Kalshi leg ($${Math.round(kalshiLegUsd).toLocaleString()}) exceeds 35% of Kalshi 24h volume ($${Math.round(kalshiVol24).toLocaleString()}). Expect adverse slippage beyond top-of-book.`;
  } else {
    kalshiCapacityNote = `Kalshi top-of-book ${kalshiSide === "yes" ? "Yes" : "No"} at ${(kalshiUnitEntry * 100).toFixed(1)}¢ ($${Math.round(kalshiVol24).toLocaleString()} 24h volume, $${Math.round(kalshiOI).toLocaleString()} open interest).`;
  }

  // Parity & settlement traps
  const parity = analyzeWordingAndDates(pmLeg, kalshiLeg);

  // Add liquidity flags if thin
  if (pmBookInsufficient && pmBookWalk) {
    parity.flags.unshift({
      id: "pm-book-exhausted",
      severity: "critical",
      title: `Polymarket book exhausted at ${pmBookWalk.filledContracts.toLocaleString(undefined, { maximumFractionDigits: 0 })} / ${contracts.toLocaleString()} contracts`,
      detail: `Only $${Math.round(pmBookWalk.totalDepthUsd).toLocaleString()} of resting asks exist on the Polymarket ${pmSide.toUpperCase()} book.`,
    });
  }
  if (kalshiBookInsufficient && kalshiBookWalk) {
    parity.flags.unshift({
      id: "kalshi-book-exhausted",
      severity: "critical",
      title: `Kalshi L2 book exhausted at ${kalshiBookWalk.filledContracts.toLocaleString(undefined, { maximumFractionDigits: 0 })} / ${contracts.toLocaleString()} contracts`,
      detail: `Only $${Math.round(kalshiBookWalk.totalDepthUsd).toLocaleString()} of resting asks exist on the Kalshi ${kalshiSide.toUpperCase()} order book.`,
    });
  }
  if (!bookInsufficient && kalshiCapacityTight) {
    parity.flags.push({
      id: "kalshi-thin",
      severity: "warn",
      title: kalshiBookWalk
        ? "Elevated Kalshi L2 book slippage"
        : "Thin Kalshi liquidity relative to order size",
      detail: kalshiCapacityNote,
    });
  }

  // Waterfall in cents per $1.00 matched contract
  const headlineEdgeCents = (1 - grossMidpointCostPerPair) * 100;
  const spreadSlippageCents = (executableCostPerPair - grossMidpointCostPerPair) * 100;
  const pmFeeCents = pmFeeCalc.feePerContract * 100;
  const kalshiFeeCents = kalshiFeeCalc.feePerContract * 100;
  const netEdgeCents = headlineEdgeCents - spreadSlippageCents - pmFeeCents - kalshiFeeCents;

  // Deterministic Final Verdict Hierarchy
  let verdict: AuditVerdictCode;
  let verdictLabel: string;
  let verdictSummary: string;

  if (parity.hasCriticalTrap) {
    verdict = "SETTLEMENT_TRAP";
    verdictLabel = "Settlement trap";
    const crit = parity.flags.find((f) => f.severity === "critical");
    verdictSummary = crit
      ? `${crit.title}. The ${headlineSpreadPct.toFixed(1)}¢ headline gap reflects mismatched contract terms, not risk-free arbitrage.`
      : `Contract terms diverge across venues; buying opposite sides does not guarantee a $1.00 payout.`;
  } else if (
    bookInsufficient ||
    (!kalshiBookWalk && kalshiVol24 <= 0 && kalshiOI < 1000) ||
    (!pmBookWalk && pmLeg.liquidity !== null && pmLeg.liquidity < 1500 && stakeUsd > 500)
  ) {
    verdict = "THIN_BOOK";
    verdictLabel = "Thin book";
    verdictSummary = pmBookInsufficient
      ? `Polymarket order book cannot fill $${stakeUsd.toLocaleString()} without exhausting resting liquidity.`
      : kalshiBookInsufficient
        ? `Kalshi L2 order book cannot fill $${stakeUsd.toLocaleString()} without exhausting resting liquidity.`
        : `Resting liquidity or 24h volume is too thin to clear $${stakeUsd.toLocaleString()} without severe slippage.`;
  } else if (grossMidpointCostPerPair >= 1.0) {
    verdict = "NO_ARB";
    verdictLabel = "No positive edge";
    verdictSummary = `Combined midpoint cost (${(grossMidpointCostPerPair * 100).toFixed(1)}¢) already equals or exceeds the $1.00 payout before fees.`;
  } else if (netProfitUsd <= 0) {
    verdict = "FEE_EATEN";
    verdictLabel = "Fee-eaten";
    verdictSummary = `Headline ${headlineEdgeCents.toFixed(1)}¢ spread collapses to ${netEdgeCents.toFixed(2)}¢ after ${spreadSlippageCents.toFixed(1)}¢ bid-ask/book slippage and ${(pmFeeCents + kalshiFeeCents).toFixed(2)}¢ quadratic fees.`;
  } else if (annualizedIrrPct !== null && annualizedIrrPct < TBILL_BENCHMARK_PCT) {
    verdict = "SUB_TBILL";
    verdictLabel = "Sub-T-bill lockup";
    verdictSummary = `Nets +$${netProfitUsd.toFixed(2)} (+${netReturnPct.toFixed(2)}%), but locking capital for ${Math.round(daysToExpiry ?? 0)} days yields ${annualizedIrrPct.toFixed(1)}% annualized — below the ${TBILL_BENCHMARK_PCT}% risk-free Treasury rate.`;
  } else if (kalshiCapacityTight && !kalshiBookWalk) {
    verdict = "THIN_BOOK";
    verdictLabel = "Capacity constrained";
    verdictSummary = `Math clears +$${netProfitUsd.toFixed(2)} (+${netReturnPct.toFixed(2)}%), but order size exceeds Kalshi's recent 24h volume ($${Math.round(kalshiVol24).toLocaleString()}). Scale stake down to test cleanly.`;
  } else {
    const parityWarnings = parity.flags.filter(
      (f) => f.severity === "warn" && f.id !== "kalshi-thin"
    );
    verdict = "EXECUTABLE";
    verdictLabel =
      parityWarnings.length > 0 ? "Executable (verify terms)" : "Executable edge";
    const irrDisplay =
      annualizedIrrPct !== null
        ? annualizedIrrPct > 999
          ? ">999%"
          : `${annualizedIrrPct.toFixed(1)}%`
        : null;
    const irrChunk =
      irrDisplay !== null && daysToExpiry !== null
        ? ` (${irrDisplay} annualized over ${Math.round(daysToExpiry)}d)`
        : "";
    const cautionNote =
      parityWarnings.length > 0
        ? ` Caution: ${parityWarnings.length} settlement/wording note${parityWarnings.length > 1 ? "s" : ""} flagged below — verify rules before entering.`
        : "";
    verdictSummary = `Clears +$${netProfitUsd.toFixed(2)} net (+${netReturnPct.toFixed(2)}%)${irrChunk} after CLOB walk and exact quadratic fees on $${Math.round(totalOutlayUsd).toLocaleString()} outlay.${cautionNote}`;
  }

  return {
    stakeUsd,
    mode,
    verdict,
    verdictLabel,
    verdictSummary,
    headlineSpreadPct,
    direction: {
      pmAction: pmSide === "yes" ? "Buy Yes" : "Buy No",
      pmSide,
      kalshiAction: kalshiSide === "yes" ? "Buy Yes" : "Buy No",
      kalshiSide,
      label:
        pmSide === "yes"
          ? "Long Polymarket Yes + Long Kalshi No"
          : "Long Polymarket No + Long Kalshi Yes",
    },
    contracts: executableContracts,
    pmUnitEntry,
    pmMidpointUnit,
    kalshiUnitEntry,
    kalshiMidpointUnit,
    grossMidpointCostPerPair,
    executableCostPerPair,
    pmFeeUsd: pmFeeCalc.feeUsd,
    pmFeePerContract: pmFeeCalc.feePerContract,
    pmFeeFormulaText: pmFeeCalc.formulaText,
    kalshiFeeUsd: kalshiFeeCalc.feeUsd,
    kalshiFeePerContract: kalshiFeeCalc.feePerContract,
    kalshiFeeFormulaText: kalshiFeeCalc.formulaText,
    totalFeesUsd,
    totalSlippageUsd,
    totalOutlayUsd,
    guaranteedPayoutUsd,
    netProfitUsd,
    netReturnPct,
    daysToExpiry,
    annualizedIrrPct,
    tbillBenchmarkPct: TBILL_BENCHMARK_PCT,
    pmBookWalk,
    kalshiBookWalk,
    kalshiCapacityNote,
    kalshiCapacityTight,
    expiryDiffHours: parity.expiryDiffHours,
    expiryDiffDays: parity.expiryDiffDays,
    matchConfidence: kalshiLeg.confidence ?? pmLeg.confidence ?? null,
    matchMethod: kalshiLeg.method ?? pmLeg.method ?? null,
    parityFlags: parity.flags,
    waterfall: {
      headlineEdgeCents,
      spreadSlippageCents,
      pmFeeCents,
      kalshiFeeCents,
      netEdgeCents,
    },
  };
}
