import { NextRequest, NextResponse } from "next/server";
import { coinStatsFetch, CoinStatsError } from "@/lib/coinstats";
import type { PairedEventRow, VenueVolumeInfo } from "@/lib/types";

interface EventsApiResponse {
  success: boolean;
  data: PairedEventRow[];
  meta?: { total: number; limit: number; offset: number; hasMore: boolean };
  timestamp?: string;
}

interface VolumeApiResponse {
  success: boolean;
  data: {
    venues: VenueVolumeInfo[];
    marketShare24hr?: Array<{ venue: string; share: number }>;
  };
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const rawSort = sp.get("sort") || "gap";
    const sort = ["gap", "volume24hr", "closing"].includes(rawSort) ? rawSort : "gap";
    const category = sp.get("category") || "";
    const q = (sp.get("q") || "").trim().slice(0, 80);
    const view = ["intl", "us", "all"].includes(sp.get("view") || "") ? sp.get("view")! : "intl";
    const limit = Math.min(24, Math.max(5, Number(sp.get("limit") || 24)));

    const qs = new URLSearchParams({
      pairs: "only",
      include: "prices",
      sort,
      view,
      limit: String(limit),
    });
    if (category && category !== "all") {
      qs.set("category", category);
    }
    if (q) {
      qs.set("q", q);
    }

    const [eventsRes, volumeRes] = await Promise.all([
      coinStatsFetch<EventsApiResponse>(`/v1/prediction/events?${qs.toString()}`, {
        ttlMs: 30_000,
      }),
      coinStatsFetch<VolumeApiResponse>("/v1/prediction/volume?view=all", {
        ttlMs: 120_000,
      }).catch(() => null),
    ]);

    const pairs = (eventsRes.data ?? []).filter(
      (ev) => ev.pair && Array.isArray(ev.pair.legs) && ev.pair.legs.length >= 2
    );

    return NextResponse.json({
      success: true,
      pairs,
      meta: eventsRes.meta ?? { total: pairs.length, limit, offset: 0, hasMore: false },
      venues: volumeRes?.data?.venues ?? [],
      fetchedAt: eventsRes.timestamp ?? new Date().toISOString(),
    });
  } catch (err) {
    const status = err instanceof CoinStatsError ? err.status : 500;
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to load cross-venue pairs",
      },
      { status }
    );
  }
}
