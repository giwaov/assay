import { NextRequest, NextResponse } from "next/server";
import { coinStatsFetch, CoinStatsError } from "@/lib/coinstats";
import { fetchKalshiOrderBook } from "@/lib/kalshi";
import type {
  MarketDetailData,
  MarketOrderBookResponse,
  PriceHistoryPoint,
} from "@/lib/types";

interface Wrapped<T> {
  success: boolean;
  data: T;
  timestamp?: string;
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const pmSlug = (sp.get("pmSlug") || "").trim();
    const kalshiTicker = (sp.get("kalshiTicker") || "").trim();
    const category = (sp.get("category") || "").toLowerCase();

    if (!pmSlug || !/^[a-zA-Z0-9._-]+$/.test(pmSlug)) {
      return NextResponse.json(
        { success: false, error: "Valid pmSlug query parameter is required" },
        { status: 400 }
      );
    }

    const encodedSlug = encodeURIComponent(pmSlug);

    const [detailRes, bookRes, historyRes, crossVenueRes, kalshiOrderBook] = await Promise.all([
      coinStatsFetch<Wrapped<MarketDetailData>>(
        `/v1/prediction/markets/${encodedSlug}`,
        { ttlMs: 30_000 }
      ).catch(() => null),
      coinStatsFetch<Wrapped<MarketOrderBookResponse>>(
        `/v1/prediction/markets/${encodedSlug}/orderbook?depth=25`,
        { ttlMs: 15_000 }
      ).catch(() => null),
      coinStatsFetch<Wrapped<{ history?: PriceHistoryPoint[] }>>(
        `/v1/prediction/markets/${encodedSlug}/price-history?interval=1w`,
        { ttlMs: 120_000 }
      ).catch(() => null),
      coinStatsFetch<Wrapped<{ match?: Record<string, unknown> | null }>>(
        `/v1/prediction/markets/${encodedSlug}/cross-venue`,
        { ttlMs: 45_000 }
      ).catch(() => null),
      kalshiTicker ? fetchKalshiOrderBook(kalshiTicker) : Promise.resolve(null),
    ]);

    // Enrich crypto-related markets with live spot & sentiment context from CoinStats Market Data API
    const isCrypto =
      category === "crypto" ||
      /bitcoin|btc|ethereum|eth|solana|sol|crypto|token|coin/i.test(
        `${pmSlug} ${detailRes?.data?.question ?? ""}`
      );

    let cryptoContext: {
      coins: Array<{ id: string; symbol: string; name: string; icon?: string; price: number; priceChange1d: number; priceChange1w: number }>;
      fearGreed: { value: number; classification: string } | null;
      news: Array<{ id: string; title: string; source: string; link: string; feedDate: number }>;
    } | null = null;

    if (isCrypto) {
      const [coinsRes, fgRes, newsRes] = await Promise.all([
        coinStatsFetch<{ result?: Array<Record<string, unknown>> }>(
          "/v1/coins?coinIds=bitcoin,ethereum,solana",
          { ttlMs: 60_000 }
        ).catch(() => null),
        coinStatsFetch<{ now?: { value: number; value_classification: string } }>(
          "/v1/insights/fear-and-greed",
          { ttlMs: 180_000 }
        ).catch(() => null),
        coinStatsFetch<{ result?: Array<Record<string, unknown>> }>(
          "/v1/news?limit=15",
          { ttlMs: 120_000 }
        ).catch(() => null),
      ]);

      cryptoContext = {
        coins: (coinsRes?.result ?? []).map((c) => ({
          id: String(c.id ?? ""),
          symbol: String(c.symbol ?? ""),
          name: String(c.name ?? ""),
          icon: String(c.icon ?? ""),
          price: Number(c.price ?? 0),
          priceChange1d: Number(c.priceChange1d ?? 0),
          priceChange1w: Number(c.priceChange1w ?? 0),
        })),
        fearGreed: fgRes?.now
          ? {
              value: Number(fgRes.now.value),
              classification: String(fgRes.now.value_classification),
            }
          : null,
        news: (newsRes?.result ?? [])
          .map((n) => ({
            id: String(n.id ?? ""),
            title: String(n.title ?? ""),
            source: String(n.source ?? ""),
            link: String(n.link ?? n.sourceLink ?? ""),
            feedDate: Number(n.feedDate ?? 0),
          }))
          .filter(
            (n) =>
              !/cookie|privacidad|privacy policy/i.test(n.title) &&
              !/[áéíóúñ¿¡]/i.test(n.title) &&
              !/diariobitcoin|criptonoticias/i.test(n.source)
          )
          .slice(0, 3),
      };
    }

    return NextResponse.json({
      success: true,
      detail: detailRes?.data ?? null,
      orderBook: bookRes?.data ?? null,
      kalshiOrderBook,
      history: historyRes?.data?.history ?? [],
      crossVenue: crossVenueRes?.data ?? null,
      cryptoContext,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    const status = err instanceof CoinStatsError ? err.status : 500;
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to run market autopsy",
      },
      { status }
    );
  }
}
