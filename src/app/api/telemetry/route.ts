import { NextResponse } from "next/server";
import { coinStatsFetch, getTelemetrySnapshot } from "@/lib/coinstats";

interface CreditUsageRes {
  totalCredits: number;
  usedCredits: number;
  remainingCredits: number;
  subscription: string;
}

export async function GET() {
  const snapshot = getTelemetrySnapshot();
  const credits = await coinStatsFetch<CreditUsageRes>("/v1/usage/credits", {
    ttlMs: 15_000,
  }).catch(() => null);

  return NextResponse.json({
    success: true,
    credits,
    telemetry: snapshot,
    timestamp: new Date().toISOString(),
  });
}
