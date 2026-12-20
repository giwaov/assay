import test from "node:test";
import assert from "node:assert/strict";
import {
  computeVenueFee,
  walkAskBook,
  walkAskBookByUsd,
  runExecutionAudit,
} from "../execution-engine.ts";
import { assessTraderCopyability } from "../copyability-engine.ts";
import { parseKalshiOrderBook } from "../kalshi-parser.ts";
import { auditPortfolioPositions, walkBidBook } from "../portfolio-engine.ts";
import type {
  CrossVenuePairData,
  MarketOrderBookResponse,
  TraderPosition,
  TraderSummary,
} from "../types.ts";

test("Kalshi quadratic taker fee matches official formula at P=0.50", () => {
  const res = computeVenueFee(
    "kalshi",
    100,
    0.5,
    { type: "quadratic", rate: 0.07, multiplier: 1, takerOnly: true },
    "taker"
  );
  assert.equal(res.feeUsd, 1.75);
});

test("Polymarket fee-exempt geopolitics market charges $0", () => {
  const res = computeVenueFee(
    "polymarket",
    1000,
    0.22,
    { type: "none", rate: 0, takerOnly: true },
    "taker"
  );
  assert.equal(res.feeUsd, 0);
});

test("CLOB walkAskBook computes exact VWAP, levels swept, and shortfall", () => {
  const walk = walkAskBook(
    [
      { price: 0.4, size: 100 },
      { price: 0.45, size: 100 },
      { price: 0.5, size: 50 },
    ],
    220
  );
  assert.equal(walk.filledContracts, 220);
  assert.equal(walk.unfilledContracts, 0);
  assert.equal(walk.levelsSwept, 3);
  assert.equal(walk.bestAsk, 0.4);
  assert.equal(walk.worstPrice, 0.5);
  const expectedVwap = (100 * 0.4 + 100 * 0.45 + 20 * 0.5) / 220;
  assert.ok(Math.abs(walk.vwapPrice - expectedVwap) < 1e-6);
});

test("Execution audit flags 17-year expiration gap as SETTLEMENT_TRAP", () => {
  const pair: CrossVenuePairData = {
    groupId: "test-li-qiang",
    question: "Will Li Qiang be the next General Secretary of the Chinese Communist Party?",
    category: "politics",
    kind: "question",
    status: "active",
    endDate: "2028-01-01T04:59:00Z",
    venues: ["polymarket", "kalshi"],
    volume24hr: 7400,
    consensusYes: 0.113,
    venueCount: 2,
    aggregate: { consensusYes: 0.113, spread: 0.064, venueCount: 2, comparable: true },
    legs: [
      {
        venue: "polymarket",
        marketSlug: "li-qiang",
        question: "Will Li Qiang be the next General Secretary of the Chinese Communist Party?",
        yesPrice: 0.081,
        noPrice: 0.919,
        bestBid: 0.078,
        bestAsk: 0.084,
        spread: 0.006,
        midpoint: 0.081,
        volume: 500000,
        volume24hr: 7200,
        openInterest: 0,
        liquidity: 177000,
        startDate: "2026-11-27T00:00:00Z",
        endDate: "2028-01-01T04:59:00Z",
        active: true,
        closed: false,
        resolved: false,
        externalUrl: null,
        fetchedAt: null,
        method: "seed",
        confidence: null,
        fee: { type: "quadratic", rate: 0.01, takerOnly: true },
      },
      {
        venue: "kalshi",
        ticker: "KXXISUCCESSOR-45JAN01-LQIA",
        question: "Will Li Qiang become the next leader of the CCP before Jan 1, 2045?",
        yesPrice: 0.145,
        noPrice: 0.855,
        bestBid: 0.13,
        bestAsk: 0.16,
        spread: 0.03,
        midpoint: 0.145,
        volume: 19900,
        volume24hr: 208,
        openInterest: 3800,
        liquidity: null,
        startDate: "2025-09-24T00:00:00Z",
        endDate: "2045-01-01T15:00:00Z",
        active: true,
        closed: false,
        resolved: false,
        externalUrl: null,
        fetchedAt: null,
        method: "embedding",
        confidence: 0.815,
        fee: { type: "quadratic", rate: 0.07, multiplier: 1, takerOnly: true },
      },
    ],
  };

  const audit = runExecutionAudit({ pair, stakeUsd: 1000, mode: "taker" });
  assert.equal(audit.verdict, "SETTLEMENT_TRAP");
  assert.ok((audit.expiryDiffDays ?? 0) > 6000);
});

test("Execution audit identifies clean executable edge when fees & expiry clear", () => {
  const soonDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const pair: CrossVenuePairData = {
    groupId: "test-clean-edge",
    question: "Will Arc launch a token by December 31 2026?",
    category: "crypto",
    kind: "question",
    status: "active",
    endDate: soonDate,
    venues: ["polymarket", "kalshi"],
    volume24hr: 12000,
    consensusYes: 0.017,
    venueCount: 2,
    aggregate: { consensusYes: 0.017, spread: 0.035, venueCount: 2, comparable: true },
    legs: [
      {
        venue: "polymarket",
        marketSlug: "arc-token",
        question: "Will Arc launch a token by December 31 2026?",
        yesPrice: 0.005,
        noPrice: 0.995,
        bestBid: 0.004,
        bestAsk: 0.006,
        spread: 0.002,
        midpoint: 0.005,
        volume: 50000,
        volume24hr: 5000,
        openInterest: 0,
        liquidity: 40000,
        startDate: "2026-10-01T00:00:00Z",
        endDate: soonDate,
        active: true,
        closed: false,
        resolved: false,
        externalUrl: null,
        fetchedAt: null,
        method: "seed",
        confidence: null,
        fee: { type: "none", rate: 0, takerOnly: true },
      },
      {
        venue: "kalshi",
        ticker: "KXARC-26DEC31",
        question: "Will Arc launch a token before Jan 1, 2027?",
        yesPrice: 0.04,
        noPrice: 0.96,
        bestBid: 0.038,
        bestAsk: 0.042,
        spread: 0.004,
        midpoint: 0.04,
        volume: 80000,
        volume24hr: 8000,
        openInterest: 25000,
        liquidity: null,
        startDate: "2026-10-01T00:00:00Z",
        endDate: soonDate,
        active: true,
        closed: false,
        resolved: false,
        externalUrl: null,
        fetchedAt: null,
        method: "embedding",
        confidence: 0.95,
        fee: { type: "quadratic", rate: 0.07, multiplier: 1, takerOnly: true },
      },
    ],
  };

  const audit = runExecutionAudit({ pair, stakeUsd: 500, mode: "taker" });
  assert.equal(audit.verdict, "EXECUTABLE");
  assert.ok(audit.netProfitUsd > 10);
});

test("Copyability engine distinguishes HFT bot, 99c bond scalper, and copyable specialist", () => {
  const base: TraderSummary = {
    walletAddress: "0x0000000000000000000000000000000000000001",
    displayName: "sample",
    username: "sample",
    score: 50,
    tier: 1,
    winRate: 50,
    roi: 5,
    pnl: 100000,
    pnl1d: 0,
    pnl7d: 0,
    pnl14d: 0,
    pnl30d: 10000,
    pnl90d: 50000,
    unrealizedPnl: 0,
    volume: 1000000,
    volume24hr: 0,
    marketsTraded: 500,
    decidedCount: 500,
    winCount: 250,
    lossCount: 250,
    tradesTotal: 1000,
    positionsCount: 20,
    positionsValue: 10000,
    avgPositionSize: 500,
    cashBalance: 1000,
    isSmartMoney: true,
    isWhale: true,
    tags: [],
    dataTruncated: false,
  };

  const hft = assessTraderCopyability({
    trader: { ...base, tradesTotal: 1_612_923, winRate: 35.5, roi: 4.03, dataTruncated: true },
  });
  assert.equal(hft.archetype, "HFT_MARKET_MAKER");
  assert.ok(hft.score < 30);

  const scalper = assessTraderCopyability({
    trader: { ...base, winRate: 97.6, roi: 0.46, decidedCount: 20054, tradesTotal: 422633 },
  });
  assert.equal(scalper.archetype, "BOND_SCALPER");

  const specialist = assessTraderCopyability({
    trader: { ...base, winRate: 77.4, roi: 21.4, decidedCount: 133, tradesTotal: 4422, pnl30d: 3438 },
  });
  assert.equal(specialist.archetype, "COPYABLE_SPECIALIST");
  assert.ok(specialist.score >= 70);
});

test("walkAskBookByUsd respects exact USD budget ceiling without overshooting", () => {
  const walk = walkAskBookByUsd(
    [
      { price: 0.05, size: 10_000 }, // $500
      { price: 0.10, size: 30_000 }, // $3,000
    ],
    2500
  );
  assert.ok(Math.abs(walk.spentUsd - 2500) < 0.01);
  assert.equal(walk.budgetExhausted, false);
  assert.equal(walk.levelsSwept, 2);
  assert.equal(Math.round(walk.filledContracts), 30_000);
});

test("parseKalshiOrderBook converts binary opposite bids into exact ascending asks", () => {
  const parsed = parseKalshiOrderBook("KXFRPRES1RDEPTS-27JMEL-1-95", {
    orderbook_fp: {
      yes_dollars: [
        ["0.6600", "3227.03"],
        ["0.6700", "22.00"],
      ],
      no_dollars: [
        ["0.1200", "125.00"],
        ["0.3000", "5491.02"],
      ],
    },
  });
  assert.ok(parsed);
  assert.equal(parsed.books.yes.bestBid, 0.67);
  assert.equal(parsed.books.yes.bestAsk, 0.7);
  assert.equal(parsed.books.yes.asks[0].size, 5491.02);
  assert.equal(parsed.books.yes.asks[1].price, 0.88);
  assert.equal(parsed.books.no.bestBid, 0.3);
  assert.equal(parsed.books.no.bestAsk, 0.33);
  assert.equal(parsed.books.no.asks[0].size, 22);
  assert.equal(parsed.books.no.asks[1].price, 0.34);
});

test("Execution audit walks both Polymarket and Kalshi L2 ask ladders simultaneously", () => {
  const soonDate = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString();
  const pair: CrossVenuePairData = {
    groupId: "test-dual-l2",
    question: "Will test asset clear dual L2 depth?",
    category: "crypto",
    kind: "question",
    status: "active",
    endDate: soonDate,
    venues: ["polymarket", "kalshi"],
    volume24hr: 50000,
    consensusYes: 0.5,
    venueCount: 2,
    aggregate: { consensusYes: 0.5, spread: 0.08, venueCount: 2, comparable: true },
    legs: [
      {
        venue: "polymarket",
        marketSlug: "test-dual-l2",
        question: "Will test asset clear dual L2 depth?",
        yesPrice: 0.42,
        noPrice: 0.58,
        bestBid: 0.41,
        bestAsk: 0.43,
        spread: 0.02,
        midpoint: 0.42,
        volume: 100000,
        volume24hr: 20000,
        openInterest: 0,
        liquidity: 50000,
        startDate: "2026-10-01T00:00:00Z",
        endDate: soonDate,
        active: true,
        closed: false,
        resolved: false,
        externalUrl: null,
        fetchedAt: null,
        method: "seed",
        confidence: null,
        fee: { type: "none", rate: 0, takerOnly: true },
      },
      {
        venue: "kalshi",
        ticker: "KXTEST-DUAL",
        question: "Will test asset clear dual L2 depth?",
        yesPrice: 0.52,
        noPrice: 0.48,
        bestBid: 0.51,
        bestAsk: 0.53,
        spread: 0.02,
        midpoint: 0.52,
        volume: 100000,
        volume24hr: 20000,
        openInterest: 40000,
        liquidity: null,
        startDate: "2026-10-01T00:00:00Z",
        endDate: soonDate,
        active: true,
        closed: false,
        resolved: false,
        externalUrl: null,
        fetchedAt: null,
        method: "embedding",
        confidence: 0.96,
        fee: { type: "quadratic", rate: 0.07, multiplier: 1, takerOnly: true },
      },
    ],
  };

  const pmBook: MarketOrderBookResponse = {
    slug: "test-dual-l2",
    conditionId: "0x1",
    outcomes: ["Yes", "No"],
    tickSize: 0.01,
    minOrderSize: 5,
    lastTradePrice: 0.42,
    negRisk: false,
    books: {
      yes: {
        outcome: "Yes",
        bestBid: 0.41,
        bestAsk: 0.43,
        spread: 0.02,
        midpoint: 0.42,
        bidLevels: 1,
        askLevels: 2,
        bidDepth: 1000,
        askDepth: 5000,
        truncated: false,
        bids: [{ price: 0.41, size: 2000 }],
        asks: [
          { price: 0.43, size: 500 },
          { price: 0.45, size: 5000 },
        ],
      },
      no: {
        outcome: "No",
        bestBid: 0.57,
        bestAsk: 0.59,
        spread: 0.02,
        midpoint: 0.58,
        bidLevels: 1,
        askLevels: 1,
        bidDepth: 1000,
        askDepth: 5000,
        truncated: false,
        bids: [{ price: 0.57, size: 2000 }],
        asks: [{ price: 0.59, size: 5000 }],
      },
    },
  };

  const kalshiBook = parseKalshiOrderBook("KXTEST-DUAL", {
    orderbook_fp: {
      // Buying Kalshi NO crosses YES bids inverted: 1 - 0.51 = 0.49 (300 qty), 1 - 0.49 = 0.51 (5000 qty)
      yes_dollars: [
        ["0.5100", "300.00"],
        ["0.4900", "5000.00"],
      ],
      no_dollars: [["0.4700", "2000.00"]],
    },
  });

  const audit = runExecutionAudit({
    pair,
    stakeUsd: 1000,
    mode: "taker",
    orderBook: pmBook,
    kalshiOrderBook: kalshiBook,
  });

  assert.ok(audit.pmBookWalk && audit.pmBookWalk.levelsSwept === 2);
  assert.ok(audit.kalshiBookWalk && audit.kalshiBookWalk.levelsSwept === 2);
  assert.ok(audit.kalshiUnitEntry > 0.49 && audit.kalshiUnitEntry < 0.51);
  assert.equal(audit.verdict, "EXECUTABLE");
});

test("walkBidBook walks descending bids and detects exit book exhaustion", () => {
  const walk = walkBidBook(
    [
      { price: 0.40, size: 500 },
      { price: 0.50, size: 1000 },
      { price: 0.45, size: 1000 },
    ],
    2200
  );
  assert.equal(walk.bestBid, 0.5);
  assert.equal(walk.worstBid, 0.4);
  assert.equal(walk.filledContracts, 2200);
  assert.equal(walk.exhausted, false);
  const expectedUsd = 1000 * 0.5 + 1000 * 0.45 + 200 * 0.4;
  assert.ok(Math.abs(walk.realizableUsd - expectedUsd) < 1e-6);

  const exhaustedWalk = walkBidBook([{ price: 0.5, size: 200 }], 1000);
  assert.equal(exhaustedWalk.exhausted, true);
  assert.equal(exhaustedWalk.unfilledContracts, 800);
});

test("auditPortfolioPositions flags exit liquidity haircut and Smart Money opposition", () => {
  const positions: TraderPosition[] = [
    {
      conditionId: "0xa",
      marketSlug: "thin-exit-market",
      eventSlug: "thin-exit-event",
      marketTitle: "Will thin market resolve Yes?",
      outcome: "Yes",
      size: 5000,
      avgPrice: 0.6,
      currentPrice: 0.6,
      initialValue: 3000,
      currentValue: 3000,
      cashPnl: 0,
      percentPnl: 0,
      eventCategory: "politics",
      updatedAt: null,
    },
    {
      conditionId: "0xb",
      marketSlug: "opposed-market",
      eventSlug: "opposed-event",
      marketTitle: "Will opposed market resolve Yes?",
      outcome: "Yes",
      size: 1000,
      avgPrice: 0.5,
      currentPrice: 0.5,
      initialValue: 500,
      currentValue: 500,
      cashPnl: 0,
      percentPnl: 0,
      eventCategory: "crypto",
      updatedAt: null,
    },
  ];

  const thinBook: MarketOrderBookResponse = {
    slug: "thin-exit-market",
    conditionId: "0xa",
    outcomes: ["Yes", "No"],
    tickSize: 0.01,
    minOrderSize: 5,
    lastTradePrice: 0.6,
    negRisk: false,
    books: {
      yes: {
        outcome: "Yes",
        bestBid: 0.58,
        bestAsk: 0.62,
        spread: 0.04,
        midpoint: 0.6,
        bidLevels: 2,
        askLevels: 1,
        bidDepth: 1000,
        askDepth: 1000,
        truncated: false,
        bids: [
          { price: 0.58, size: 1000 },
          { price: 0.42, size: 1500 },
        ],
        asks: [{ price: 0.62, size: 2000 }],
      },
      no: {
        outcome: "No",
        bestBid: 0.38,
        bestAsk: 0.42,
        spread: 0.04,
        midpoint: 0.4,
        bidLevels: 1,
        askLevels: 1,
        bidDepth: 500,
        askDepth: 500,
        truncated: false,
        bids: [{ price: 0.38, size: 1000 }],
        asks: [{ price: 0.42, size: 1000 }],
      },
    },
  };

  const res = auditPortfolioPositions({
    positions,
    booksBySlug: { "thin-exit-market": thinBook },
    signalsBySlug: {
      "opposed-market": {
        conditionId: "0xb",
        question: "Will opposed market resolve Yes?",
        slug: "opposed-market",
        eventSlug: "opposed-event",
        currentPrice: 0.5,
        whaleSignal: "BULLISH",
        smartMoneySignal: "STRONG_SELL",
        whaleVolume: 50000,
        smartMoneyVolume: 40000,
        compositeSignal: -0.4,
        signalVolume: 90000,
        signalWallets: 12,
        recommendation: "SELL",
        eventCategory: "crypto",
      },
    },
  });

  assert.equal(res.riskRating, "LIQUIDITY_TRAP");
  assert.equal(res.liquidityTrapCount, 1);
  assert.equal(res.smartMoneyOpposedCount, 1);
  assert.ok(res.totalExitHaircutUsd > 1500);
});
