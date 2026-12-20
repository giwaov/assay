import { NextRequest, NextResponse } from "next/server";
import { coinStatsFetch, CoinStatsError } from "@/lib/coinstats";
import { assessTraderCopyability } from "@/lib/copyability-engine";
import type { TraderSummary } from "@/lib/types";

interface TradersRes {
  success: boolean;
  data: TraderSummary[];
  meta?: Record<string, unknown>;
}

interface SearchRes {
  success: boolean;
  data: {
    traders?: TraderSummary[];
  };
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const board = sp.get("board") || "pnl30d";
    const q = (sp.get("q") || "").trim();

    if (q) {
      // If it looks like a 0x address, let the client open it directly or fetch profile
      if (/^0x[a-fA-F0-9]{40}$/.test(q)) {
        const single = await coinStatsFetch<{ success: boolean; data: TraderSummary }>(
          `/v1/prediction/traders/${q}`,
          { ttlMs: 45_000 }
        );
        const list = single.data ? [single.data] : [];
        return NextResponse.json({
          success: true,
          traders: list.map((t) => ({
            trader: t,
            assessment: assessTraderCopyability({ trader: t }),
          })),
        });
      }

      const search = await coinStatsFetch<SearchRes>(
        `/v1/prediction/search?q=${encodeURIComponent(q)}&type=traders&limit=12`,
        { ttlMs: 30_000 }
      );
      const list = search.data?.traders ?? [];
      return NextResponse.json({
        success: true,
        traders: list.map((t) => ({
          trader: t,
          assessment: assessTraderCopyability({ trader: t }),
        })),
      });
    }

    let path = "/v1/prediction/traders?sort=pnl30d&limit=15";
    if (board === "score") {
      path = "/v1/prediction/traders?sort=score&minDecided=25&limit=15";
    } else if (board === "pnl") {
      path = "/v1/prediction/traders?sort=pnl&minDecided=10&limit=15";
    }

    const res = await coinStatsFetch<TradersRes>(path, { ttlMs: 60_000 });
    const traders = (res.data ?? []).map((t) => ({
      trader: t,
      assessment: assessTraderCopyability({ trader: t }),
    }));

    return NextResponse.json({
      success: true,
      board,
      traders,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    const status = err instanceof CoinStatsError ? err.status : 500;
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to load traders",
      },
      { status }
    );
  }
}
