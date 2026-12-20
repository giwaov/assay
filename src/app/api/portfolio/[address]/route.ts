import { NextRequest, NextResponse } from "next/server";
import { coinStatsFetch, CoinStatsError } from "@/lib/coinstats";
import { auditPortfolioPositions } from "@/lib/portfolio-engine";
import type {
  MarketOrderBookResponse,
  MarketSignalRow,
  TraderPosition,
  TraderSummary,
  WalletTokenBalance,
} from "@/lib/types";

interface Wrapped<T> {
  success: boolean;
  data: T;
}

interface RawWalletToken {
  coinId?: string;
  name?: string;
  symbol?: string;
  amount?: number;
  price?: number;
  chain?: string;
  connectionId?: string;
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ address: string }> }
) {
  try {
    const { address } = await context.params;
    const cleanAddr = (address || "").trim();

    if (!/^0x[a-fA-F0-9]{40}$/.test(cleanAddr)) {
      return NextResponse.json(
        { success: false, error: "Invalid EVM wallet address (expected 0x + 40 hex chars)" },
        { status: 400 }
      );
    }

    const [profileRes, positionsRes, signalsRes, polyWalletRes] = await Promise.all([
      coinStatsFetch<Wrapped<TraderSummary>>(`/v1/prediction/traders/${cleanAddr}`, {
        ttlMs: 45_000,
      }).catch(() => null),
      coinStatsFetch<Wrapped<{ positions?: TraderPosition[] }>>(
        `/v1/prediction/traders/${cleanAddr}/positions`,
        { ttlMs: 30_000 }
      ),
      coinStatsFetch<Wrapped<{ markets?: MarketSignalRow[] }>>(
        "/v1/prediction/analytics/market-signals?limit=40",
        { ttlMs: 45_000 }
      ).catch(() => null),
      coinStatsFetch<RawWalletToken[]>(
        `/v1/wallet/balance?address=${cleanAddr}&connectionId=polygon-wallet`,
        { ttlMs: 180_000, timeoutMs: 8_000 }
      ).catch(() => []),
    ]);

    const openPositions = (positionsRes?.data?.positions ?? [])
      .filter((p) => Number(p.size ?? 0) > 0.01 && Number(p.currentValue ?? 0) > 0.01)
      .sort((a, b) => Number(b.currentValue ?? 0) - Number(a.currentValue ?? 0))
      .slice(0, 20);

    // Walk live Polymarket CLOB bid ladders on the top 6 largest open positions by mark value
    const topSlugs = Array.from(
      new Set(
        openPositions
          .slice(0, 6)
          .map((p) => p.marketSlug)
          .filter((s) => Boolean(s) && /^[a-zA-Z0-9._-]+$/.test(s))
      )
    );

    const bookEntries = await Promise.all(
      topSlugs.map(async (slug) => {
        const res = await coinStatsFetch<Wrapped<MarketOrderBookResponse>>(
          `/v1/prediction/markets/${encodeURIComponent(slug)}/orderbook?depth=25`,
          { ttlMs: 15_000, timeoutMs: 8_000 }
        ).catch(() => null);
        return [slug, res?.data ?? null] as const;
      })
    );

    const booksBySlug: Record<string, MarketOrderBookResponse | null> =
      Object.fromEntries(bookEntries);

    const signalsBySlug: Record<string, MarketSignalRow> = {};
    for (const row of signalsRes?.data?.markets ?? []) {
      if (row.slug) signalsBySlug[row.slug] = row;
    }

    const audit = auditPortfolioPositions({
      positions: openPositions,
      booksBySlug,
      signalsBySlug,
    });

    const polygonTokens: WalletTokenBalance[] = (
      Array.isArray(polyWalletRes) ? polyWalletRes : []
    )
      .map((t) => {
        const amount = Number(t.amount ?? 0);
        const price = Number(t.price ?? 0);
        return {
          coinId: String(t.coinId ?? ""),
          name: String(t.name ?? t.symbol ?? "Token"),
          symbol: String(t.symbol ?? ""),
          amount,
          price,
          usdValue: amount * price,
          chain: String(t.chain ?? "polygon-pos"),
          connectionId: String(t.connectionId ?? "polygon-wallet"),
        };
      })
      .filter((t) => t.amount > 0)
      .sort((a, b) => b.usdValue - a.usdValue)
      .slice(0, 8);

    return NextResponse.json({
      success: true,
      address: cleanAddr,
      profile: profileRes?.data ?? null,
      audit,
      polygonCollateral: {
        tokens: polygonTokens,
        totalUsd: polygonTokens.reduce((s, t) => s + t.usdValue, 0),
      },
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    const status = err instanceof CoinStatsError ? err.status : 500;
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to audit Polymarket portfolio",
      },
      { status }
    );
  }
}
