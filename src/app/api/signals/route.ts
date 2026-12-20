import { NextResponse } from "next/server";
import { coinStatsFetch, CoinStatsError } from "@/lib/coinstats";
import type { MarketSignalRow } from "@/lib/types";

export async function GET() {
  try {
    const [signalsRes, coinsRes, marketsRes, fgRes, newsRes] = await Promise.all([
      coinStatsFetch<{ success: boolean; data: MarketSignalRow[]; computedAt?: string }>(
        "/v1/prediction/analytics/market-signals",
        { ttlMs: 45_000 }
      ),
      coinStatsFetch<{ result?: Array<Record<string, unknown>> }>(
        "/v1/coins?coinIds=bitcoin,ethereum,solana",
        { ttlMs: 60_000 }
      ).catch(() => null),
      coinStatsFetch<{ marketCap?: number; volume?: number; btcDominance?: number; marketCapChange?: number }>(
        "/v1/markets",
        { ttlMs: 120_000 }
      ).catch(() => null),
      coinStatsFetch<{ now?: { value: number; value_classification: string } }>(
        "/v1/insights/fear-and-greed",
        { ttlMs: 180_000 }
      ).catch(() => null),
      coinStatsFetch<{ result?: Array<Record<string, unknown>> }>(
        "/v1/news?limit=20",
        { ttlMs: 120_000 }
      ).catch(() => null),
    ]);

    const signals = signalsRes.data ?? [];

    // Classify into Disagreements (Whales vs Smart Money opposing), Aligned Conviction, and Thin/Insufficient
    const isBull = (s: string) => /BULLISH|YES/i.test(s);
    const isBear = (s: string) => /BEARISH|NO/i.test(s);

    const conflicts = signals.filter(
      (s) =>
        s.recommendation !== "INSUFFICIENT_DATA" &&
        ((isBull(s.whaleSignal) && isBear(s.smartMoneySignal)) ||
          (isBear(s.whaleSignal) && isBull(s.smartMoneySignal)))
    );

    const aligned = signals.filter(
      (s) =>
        s.recommendation !== "INSUFFICIENT_DATA" &&
        ((isBull(s.whaleSignal) && isBull(s.smartMoneySignal)) ||
          (isBear(s.whaleSignal) && isBear(s.smartMoneySignal)) ||
          Math.abs(s.compositeSignal) >= 1) &&
        !conflicts.includes(s)
    );

    const insufficient = signals.filter((s) => s.recommendation === "INSUFFICIENT_DATA");

    return NextResponse.json({
      success: true,
      computedAt: signalsRes.computedAt ?? new Date().toISOString(),
      counts: {
        total: signals.length,
        conflicts: conflicts.length,
        aligned: aligned.length,
        insufficient: insufficient.length,
      },
      conflicts,
      aligned,
      insufficient,
      macro: {
        coins: (coinsRes?.result ?? []).map((c) => ({
          id: String(c.id ?? ""),
          symbol: String(c.symbol ?? ""),
          name: String(c.name ?? ""),
          icon: String(c.icon ?? ""),
          price: Number(c.price ?? 0),
          priceChange1d: Number(c.priceChange1d ?? 0),
          priceChange1w: Number(c.priceChange1w ?? 0),
        })),
        globalMarket: marketsRes
          ? {
              marketCap: Number(marketsRes.marketCap ?? 0),
              volume: Number(marketsRes.volume ?? 0),
              btcDominance: Number(marketsRes.btcDominance ?? 0),
              marketCapChange: Number(marketsRes.marketCapChange ?? 0),
            }
          : null,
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
          .filter((n) => {
            // Prefer English crypto headlines & exclude cookie/privacy boilerplate
            const isBoilerplate = /cookie|privacidad|privacy policy/i.test(n.title);
            const looksSpanishOrNonAscii =
              /[áéíóúñ¿¡]/i.test(n.title) || /diariobitcoin|criptonoticias/i.test(n.source);
            return !isBoilerplate && !looksSpanishOrNonAscii;
          })
          .slice(0, 6),
      },
    });
  } catch (err) {
    const status = err instanceof CoinStatsError ? err.status : 500;
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to load market signals",
      },
      { status }
    );
  }
}
