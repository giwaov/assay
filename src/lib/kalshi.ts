import { cacheGet, cacheSet } from "./cache";
import { parseKalshiOrderBook } from "./kalshi-parser";
import type { KalshiOrderBookResponse } from "./types";

export { parseKalshiOrderBook };

const KALSHI_BASE = "https://api.elections.kalshi.com/trade-api/v2";

const globalKalshi = globalThis as unknown as {
  __assayKalshiInFlight?: Map<string, Promise<KalshiOrderBookResponse | null>>;
};

const kalshiInFlight = (globalKalshi.__assayKalshiInFlight ??= new Map());

/**
 * Fetches live unauthenticated L2 orderbook depth directly from Kalshi's public market data API
 * to complement CoinStats' cross-venue pair & Polymarket L2 feeds.
 * Never throws; returns null cleanly so Kalshi timeouts degrade gracefully to CoinStats top-of-book.
 */
export async function fetchKalshiOrderBook(
  ticker: string
): Promise<KalshiOrderBookResponse | null> {
  const cleanTicker = ticker.trim();
  if (!cleanTicker || !/^[A-Za-z0-9._-]+$/.test(cleanTicker)) {
    return null;
  }

  const cacheKey = `kalshi:l2:${cleanTicker}`;
  const hit = await cacheGet<KalshiOrderBookResponse>(cacheKey);
  if (hit) return hit.value;

  const existing = kalshiInFlight.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_500);
    try {
      const res = await fetch(
        `${KALSHI_BASE}/markets/${encodeURIComponent(cleanTicker)}/orderbook`,
        {
          method: "GET",
          headers: {
            Accept: "application/json",
            "User-Agent": "Assay-Clearing-Engine/1.0",
          },
          signal: controller.signal,
          cache: "no-store",
        }
      );
      clearTimeout(timer);
      if (!res.ok) return null;
      const json = await res.json();
      const parsed = parseKalshiOrderBook(cleanTicker, json);
      if (parsed) {
        await cacheSet(cacheKey, parsed, 15_000, ["kalshi-l2"]);
      }
      return parsed;
    } catch {
      clearTimeout(timer);
      return null;
    }
  })();

  kalshiInFlight.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    kalshiInFlight.delete(cacheKey);
  }
}
