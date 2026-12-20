import type { KalshiOrderBookResponse, OrderBookLevel, OutcomeOrderBook } from "./types";

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function parseRawLevels(raw: unknown, inCents: boolean): OrderBookLevel[] {
  if (!Array.isArray(raw)) return [];
  const out: OrderBookLevel[] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const rawPrice = Number(row[0]);
    const size = Number(row[1]);
    const price = inCents ? rawPrice / 100 : rawPrice;
    if (
      Number.isFinite(price) &&
      Number.isFinite(size) &&
      price > 0 &&
      price < 1 &&
      size > 0
    ) {
      out.push({ price: round4(price), size });
    }
  }
  return out;
}

function buildOutcomeBook(
  outcome: "Yes" | "No",
  bidsRaw: OrderBookLevel[],
  oppositeBidsRaw: OrderBookLevel[]
): OutcomeOrderBook {
  const bids = [...bidsRaw].sort((a, b) => b.price - a.price);
  // Binary exchange identity: a resting bid on the opposite outcome at P
  // is an ask to sell this outcome at (1 - P).
  const asks = oppositeBidsRaw
    .map((l) => ({
      price: round4(1 - l.price),
      size: l.size,
    }))
    .filter((l) => l.price > 0 && l.price < 1 && l.size > 0)
    .sort((a, b) => a.price - b.price);

  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[0]?.price ?? 1;
  const spread = bestBid > 0 && bestAsk < 1 ? round4(Math.max(0, bestAsk - bestBid)) : 0;
  const midpoint =
    bestBid > 0 && bestAsk < 1
      ? round4((bestBid + bestAsk) / 2)
      : bestAsk < 1
        ? bestAsk
        : bestBid;

  return {
    outcome,
    bestBid,
    bestAsk,
    spread,
    midpoint,
    bidLevels: bids.length,
    askLevels: asks.length,
    bidDepth: bids.reduce((acc, l) => acc + l.size * l.price, 0),
    askDepth: asks.reduce((acc, l) => acc + l.size * l.price, 0),
    truncated: false,
    bids,
    asks,
  };
}

/**
 * Pure parser converting Kalshi's public v2 orderbook response (`orderbook_fp` fixed-point
 * dollars or legacy cent arrays) into Assay's normalized dual-outcome L2 schema.
 */
export function parseKalshiOrderBook(
  ticker: string,
  payload: unknown
): KalshiOrderBookResponse | null {
  if (!payload || typeof payload !== "object") return null;
  const obj = payload as Record<string, unknown>;

  let yesBids: OrderBookLevel[] = [];
  let noBids: OrderBookLevel[] = [];

  if (obj.orderbook_fp && typeof obj.orderbook_fp === "object") {
    const fp = obj.orderbook_fp as Record<string, unknown>;
    yesBids = parseRawLevels(fp.yes_dollars, false);
    noBids = parseRawLevels(fp.no_dollars, false);
  } else if (obj.orderbook && typeof obj.orderbook === "object") {
    const leg = obj.orderbook as Record<string, unknown>;
    yesBids = parseRawLevels(leg.yes, true);
    noBids = parseRawLevels(leg.no, true);
  } else {
    return null;
  }

  if (yesBids.length === 0 && noBids.length === 0) return null;

  return {
    ticker,
    source: "kalshi-public-l2",
    fetchedAt: new Date().toISOString(),
    books: {
      yes: buildOutcomeBook("Yes", yesBids, noBids),
      no: buildOutcomeBook("No", noBids, yesBids),
    },
  };
}
