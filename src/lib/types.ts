export interface VenueFeeSchedule {
  type: string;
  rate: number;
  multiplier?: number;
  takerOnly?: boolean;
  makerRate?: number | null;
  rebateRate?: number | null;
  category?: string;
}

export interface CrossVenueLeg {
  venue: "polymarket" | "kalshi" | "polymarket-us" | string;
  marketSlug?: string;
  eventSlug?: string;
  ticker?: string;
  eventTicker?: string;
  question: string;
  outcome?: string;
  outcomes?: string[];
  outcomeIndex?: number;
  yesPrice: number;
  noPrice: number;
  bestBid: number | null;
  bestAsk: number | null;
  spread: number | null;
  midpoint: number | null;
  volume: number;
  volume24hr: number;
  openInterest: number | null;
  liquidity: number | null;
  startDate: string | null;
  endDate: string | null;
  active: boolean;
  closed: boolean;
  resolved: boolean;
  externalUrl: string | null;
  fetchedAt: string | null;
  method: string | null;
  confidence: number | null;
  fee: VenueFeeSchedule | null;
}

export interface CrossVenuePairData {
  groupId: string;
  question: string;
  category: string | null;
  kind: string | null;
  status: string;
  endDate: string | null;
  venues: string[];
  volume24hr: number;
  consensusYes: number;
  venueCount: number;
  legs: CrossVenueLeg[];
  aggregate: {
    consensusYes: number;
    spread: number;
    venueCount: number;
    comparable: boolean;
  };
}

export interface PairedEventRow {
  eventId: number | string;
  slug: string;
  title: string;
  category: string;
  icon: string | null;
  volume: number;
  volume24hr: number;
  liquidity: number;
  endDate: string | null;
  pairedVolume24hr: number;
  pairedEvents: string[];
  pair: CrossVenuePairData;
}

export interface OrderBookLevel {
  price: number;
  size: number;
}

export interface OutcomeOrderBook {
  outcome: string;
  bestBid: number;
  bestAsk: number;
  spread: number;
  midpoint: number;
  bidLevels: number;
  askLevels: number;
  bidDepth: number;
  askDepth: number;
  truncated: boolean;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
}

export interface MarketOrderBookResponse {
  slug: string;
  conditionId: string;
  outcomes: string[];
  tickSize: number;
  minOrderSize: number;
  lastTradePrice: number;
  negRisk: boolean;
  books: {
    yes: OutcomeOrderBook;
    no: OutcomeOrderBook;
  };
}

export interface KalshiOrderBookResponse {
  ticker: string;
  source: "kalshi-public-l2";
  fetchedAt: string;
  books: {
    yes: OutcomeOrderBook;
    no: OutcomeOrderBook;
  };
}

export interface MarketDetailData {
  slug: string;
  conditionId: string;
  question: string;
  description: string | null;
  endDate: string | null;
  startDate: string | null;
  bestBid: number | null;
  bestAsk: number | null;
  midpoint: number | null;
  spread: number | null;
  lastTradePrice: number | null;
  priceChange24hr: number | null;
  volume: number;
  volume24hr: number;
  liquidity: number;
  feeRate: number | null;
  feeRebateRate: number | null;
  feeTakerOnly: boolean | null;
  feeType: string | null;
  feesEnabled: boolean | null;
  orderMinSize: number | null;
  orderPriceMinTickSize: number | null;
  outcomes: string[];
  outcomePrices: number[];
  eventSlug: string;
  source: string;
}

export interface PriceHistoryPoint {
  t: number;
  p: number;
}

export type AuditVerdictCode =
  | "EXECUTABLE"
  | "SETTLEMENT_TRAP"
  | "FEE_EATEN"
  | "THIN_BOOK"
  | "SUB_TBILL"
  | "NO_ARB";

export interface ParityFlag {
  id: string;
  severity: "critical" | "warn" | "info" | "pass";
  title: string;
  detail: string;
}

export interface BookWalkResult {
  requestedContracts: number;
  filledContracts: number;
  unfilledContracts: number;
  bestAsk: number;
  vwapPrice: number;
  worstPrice: number;
  slippageCents: number;
  slippageBps: number;
  levelsSwept: number;
  totalDepthContracts: number;
  totalDepthUsd: number;
  consumedLevels: Array<{
    price: number;
    available: number;
    taken: number;
    cumulativeUsd: number;
  }>;
}

export interface ExecutionAuditResult {
  stakeUsd: number;
  mode: "taker" | "maker";
  verdict: AuditVerdictCode;
  verdictLabel: string;
  verdictSummary: string;
  headlineSpreadPct: number;
  direction: {
    pmAction: "Buy Yes" | "Buy No";
    pmSide: "yes" | "no";
    kalshiAction: "Buy Yes" | "Buy No";
    kalshiSide: "yes" | "no";
    label: string;
  };
  contracts: number;
  pmUnitEntry: number;
  pmMidpointUnit: number;
  kalshiUnitEntry: number;
  kalshiMidpointUnit: number;
  grossMidpointCostPerPair: number;
  executableCostPerPair: number;
  pmFeeUsd: number;
  pmFeePerContract: number;
  pmFeeFormulaText: string;
  kalshiFeeUsd: number;
  kalshiFeePerContract: number;
  kalshiFeeFormulaText: string;
  totalFeesUsd: number;
  totalSlippageUsd: number;
  totalOutlayUsd: number;
  guaranteedPayoutUsd: number;
  netProfitUsd: number;
  netReturnPct: number;
  daysToExpiry: number | null;
  annualizedIrrPct: number | null;
  tbillBenchmarkPct: number;
  pmBookWalk: BookWalkResult | null;
  kalshiBookWalk: BookWalkResult | null;
  kalshiCapacityNote: string;
  kalshiCapacityTight: boolean;
  expiryDiffHours: number | null;
  expiryDiffDays: number | null;
  matchConfidence: number | null;
  matchMethod: string | null;
  parityFlags: ParityFlag[];
  waterfall: {
    headlineEdgeCents: number;
    spreadSlippageCents: number;
    pmFeeCents: number;
    kalshiFeeCents: number;
    netEdgeCents: number;
  };
}

export interface TraderSummary {
  walletAddress: string;
  displayName: string;
  username: string;
  profileImageUrl?: string | null;
  score: number;
  tier: number;
  winRate: number;
  roi: number;
  pnl: number;
  pnl1d: number;
  pnl7d: number;
  pnl14d: number;
  pnl30d: number;
  pnl90d: number;
  unrealizedPnl: number;
  volume: number;
  volume24hr: number;
  marketsTraded: number;
  decidedCount: number;
  winCount: number;
  lossCount: number;
  tradesTotal: number;
  positionsCount: number;
  positionsValue: number;
  avgPositionSize: number;
  cashBalance: number | null;
  isSmartMoney: boolean;
  isWhale: boolean;
  tags: string[];
  dataTruncated: boolean;
  rank?: number;
  leaderboard?: {
    board: string;
    window: string;
    rank: number;
    pnl: number;
    volume: number;
  };
}

export type TraderArchetype =
  | "COPYABLE_SPECIALIST"
  | "HFT_MARKET_MAKER"
  | "BOND_SCALPER"
  | "HOT_STREAK_LOSER"
  | "LOW_SAMPLE_WHALE"
  | "HIGH_CHURN_GRINDER";

export interface CopyabilityFinding {
  severity: "critical" | "warn" | "pass";
  title: string;
  detail: string;
}

export interface CopyabilityAssessment {
  score: number;
  archetype: TraderArchetype;
  archetypeLabel: string;
  verdictLabel: string;
  summary: string;
  breakevenSlippagePct: number;
  slippageCurve: Array<{
    dragPct: number;
    label: string;
    projectedRoiPct: number;
    projected1kPnlUsd: number;
  }>;
  cadence: {
    medianIntervalSec: number | null;
    burstRatioPct: number | null;
    avgClipUsd: number | null;
    buyRatioPct: number | null;
    sampleSize: number;
  };
  drawdown: {
    maxDrawdownUsd: number;
    positiveDaysPct: number;
    daysObserved: number;
  };
  findings: CopyabilityFinding[];
}

export interface TraderPosition {
  conditionId: string;
  marketSlug: string;
  eventSlug: string;
  marketTitle: string;
  outcome: string;
  size: number;
  avgPrice: number;
  currentPrice: number;
  initialValue: number;
  currentValue: number;
  cashPnl: number;
  percentPnl: number;
  eventCategory: string | null;
  updatedAt: string | null;
}

export interface TraderTrade {
  tradeId: string;
  side: "BUY" | "SELL" | string;
  outcome: string;
  size: number;
  price: number;
  usdValue: number;
  timestamp: string;
  marketSlug: string;
  marketTitle: string;
  eventCategory: string | null;
}

export interface TraderCategoryStat {
  tagId: string;
  label: string;
  slug: string | null;
  volume: number;
  realizedPnl: number;
  unrealizedPnl: number;
  totalPnl: number;
  tradeCount: number;
  marketsTraded: number;
  winCount: number;
  lossCount: number;
  winRate: number;
  roi: number;
}

export interface TraderBestWorstPosition {
  marketTitle: string;
  marketSlug: string;
  outcome: string;
  avgPrice: number;
  invested: number;
  won: number;
  realizedPnl: number;
  totalPnl: number;
  roi: number;
  endDate: string | null;
}

export interface TraderScoreDetail {
  totalScore: number;
  tier: string;
  breakdown: {
    performance: number;
    consistency: number;
    volume: number;
    experience: number;
  };
  badges: string[];
  leaderboardScore: number;
  leaderboardTier: number;
}

export interface WalletTokenBalance {
  coinId: string;
  name: string;
  symbol: string;
  amount: number;
  price: number;
  usdValue: number;
  chain: string;
  connectionId: string;
}

export interface MarketSignalRow {
  conditionId: string;
  question: string;
  slug: string;
  eventSlug: string;
  currentPrice: number;
  whaleSignal: string;
  smartMoneySignal: string;
  whaleVolume: number;
  smartMoneyVolume: number;
  compositeSignal: number;
  signalVolume: number;
  signalWallets: number;
  recommendation: string;
  insufficientReason?: string | null;
  eventCategory: string | null;
}

export interface VenueVolumeInfo {
  venue: string;
  coverage: string;
  markets: number;
  volume: number;
  volume24hr: number | null;
}

export interface TelemetryEntry {
  id: string;
  endpoint: string;
  status: number;
  durationMs: number;
  cached: boolean;
  timestamp: string;
}

export interface BidWalkResult {
  requestedContracts: number;
  filledContracts: number;
  unfilledContracts: number;
  bestBid: number;
  exitVwap: number;
  worstBid: number;
  realizableUsd: number;
  exitSlippageBps: number;
  levelsSwept: number;
  totalBidDepthUsd: number;
  exhausted: boolean;
}

export type PositionRiskStatus =
  | "LIQUIDITY_TRAP"
  | "SMART_MONEY_OPPOSED"
  | "DRAWDOWN_ALERT"
  | "CLEAR";

export interface AuditedPortfolioPosition {
  marketSlug: string;
  eventSlug: string;
  marketTitle: string;
  outcome: string;
  side: "yes" | "no";
  size: number;
  avgPrice: number;
  currentPrice: number;
  paperValueUsd: number;
  cashPnlUsd: number;
  percentPnl: number;
  portfolioSharePct: number;
  bidWalk: BidWalkResult | null;
  realizableValueUsd: number;
  exitHaircutUsd: number;
  exitHaircutPct: number;
  smartMoneySignal: string | null;
  whaleSignal: string | null;
  smartMoneyOpposed: boolean;
  riskStatus: PositionRiskStatus;
  riskLabel: string;
  riskNote: string;
}

export type PortfolioRiskRating =
  | "LIQUIDITY_TRAP"
  | "SMART_MONEY_OPPOSED"
  | "CONCENTRATED"
  | "HEALTHY";

export interface PortfolioRiskAudit {
  riskRating: PortfolioRiskRating;
  riskLabel: string;
  ruling: string;
  openCount: number;
  clobAuditedCount: number;
  totalPaperValueUsd: number;
  auditedPaperValueUsd: number;
  auditedRealizableUsd: number;
  totalExitHaircutUsd: number;
  exitHaircutPct: number;
  totalUnrealizedPnlUsd: number;
  largestPositionPct: number;
  top3ConcentrationPct: number;
  liquidityTrapCount: number;
  smartMoneyOpposedCount: number;
  positions: AuditedPortfolioPosition[];
}
