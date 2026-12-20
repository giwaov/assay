import { NextRequest, NextResponse } from "next/server";
import { coinStatsFetch, CoinStatsError } from "@/lib/coinstats";
import { assessTraderCopyability } from "@/lib/copyability-engine";
import type {
  TraderBestWorstPosition,
  TraderCategoryStat,
  TraderPosition,
  TraderScoreDetail,
  TraderSummary,
  TraderTrade,
  WalletTokenBalance,
} from "@/lib/types";

interface Wrapped<T> {
  success: boolean;
  data: T;
  positions?: {
    best?: TraderBestWorstPosition[];
    worst?: TraderBestWorstPosition[];
  };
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
  req: NextRequest,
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

    const includeEth = req.nextUrl.searchParams.get("includeEth") === "true";

    const [profileRes, positionsRes, tradesRes, pnlRes, catRes, scoreRes, polyWalletRes] =
      await Promise.all([
        coinStatsFetch<Wrapped<TraderSummary>>(`/v1/prediction/traders/${cleanAddr}`, {
          ttlMs: 45_000,
        }),
        coinStatsFetch<Wrapped<{ positions?: TraderPosition[] }>>(
          `/v1/prediction/traders/${cleanAddr}/positions`,
          { ttlMs: 45_000 }
        ).catch(() => null),
        coinStatsFetch<Wrapped<TraderTrade[]>>(
          `/v1/prediction/traders/${cleanAddr}/trades?limit=25`,
          { ttlMs: 30_000 }
        ).catch(() => null),
        coinStatsFetch<Wrapped<Array<{ date: string; pnl: number }>>>(
          `/v1/prediction/traders/${cleanAddr}/pnl-history?days=90`,
          { ttlMs: 120_000 }
        ).catch(() => null),
        coinStatsFetch<Wrapped<TraderCategoryStat[]>>(
          `/v1/prediction/traders/${cleanAddr}/category-stats`,
          { ttlMs: 120_000 }
        ).catch(() => null),
        coinStatsFetch<Wrapped<TraderScoreDetail>>(
          `/v1/prediction/traders/${cleanAddr}/score`,
          { ttlMs: 120_000 }
        ).catch(() => null),
        coinStatsFetch<RawWalletToken[]>(
          `/v1/wallet/balance?address=${cleanAddr}&connectionId=polygon-wallet`,
          { ttlMs: 180_000, timeoutMs: 8_000 }
        ).catch(() => []),
      ]);

    let ethTokensRaw: RawWalletToken[] = [];
    if (includeEth) {
      ethTokensRaw = await coinStatsFetch<RawWalletToken[]>(
        `/v1/wallet/balance?address=${cleanAddr}&connectionId=ethereum`,
        { ttlMs: 180_000, timeoutMs: 12_000 }
      ).catch(() => []);
    }

    const mapTokens = (raw: RawWalletToken[], fallbackChain: string): WalletTokenBalance[] =>
      (Array.isArray(raw) ? raw : [])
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
            chain: String(t.chain ?? fallbackChain),
            connectionId: String(t.connectionId ?? fallbackChain),
          };
        })
        .filter((t) => t.amount > 0)
        .sort((a, b) => b.usdValue - a.usdValue)
        .slice(0, 12);

    const polygonTokens = mapTokens(polyWalletRes, "polygon-pos");
    const ethereumTokens = mapTokens(ethTokensRaw, "ethereum");

    const trades = tradesRes?.data ?? [];
    const pnlHistory = pnlRes?.data ?? [];
    const assessment = assessTraderCopyability({
      trader: profileRes.data,
      trades,
      pnlHistory,
    });

    const openPositions = (positionsRes?.data?.positions ?? [])
      .filter((p) => Number(p.currentValue ?? 0) > 0.01 || Math.abs(Number(p.cashPnl ?? 0)) > 1)
      .sort((a, b) => Math.abs(Number(b.currentValue ?? 0)) - Math.abs(Number(a.currentValue ?? 0)))
      .slice(0, 15);

    return NextResponse.json({
      success: true,
      profile: profileRes.data,
      assessment,
      scoreDetail: scoreRes?.data ?? null,
      categories: (catRes?.data ?? []).sort(
        (a, b) => Math.abs(b.totalPnl) - Math.abs(a.totalPnl)
      ),
      bestPositions: catRes?.positions?.best ?? [],
      worstPositions: catRes?.positions?.worst ?? [],
      openPositions,
      trades,
      pnlHistory,
      walletFootprint: {
        polygonTokens,
        polygonTotalUsd: polygonTokens.reduce((s, t) => s + t.usdValue, 0),
        ethereumChecked: includeEth,
        ethereumTokens,
        ethereumTotalUsd: ethereumTokens.reduce((s, t) => s + t.usdValue, 0),
      },
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    const status = err instanceof CoinStatsError ? err.status : 500;
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to run trader forensic dossier",
      },
      { status }
    );
  }
}
