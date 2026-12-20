import type { TelemetryEntry } from "./types";

const BASE_URL = "https://api.coinstats.app";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

// Keep cache & telemetry persistent across Next.js dev hot reloads via globalThis
const globalState = globalThis as unknown as {
  __assayCache?: Map<string, CacheEntry<unknown>>;
  __assayInFlight?: Map<string, Promise<unknown>>;
  __assayTelemetry?: TelemetryEntry[];
  __assayTotalLiveCalls?: number;
  __assayCacheHits?: number;
};

const cache = (globalState.__assayCache ??= new Map());
const inFlight = (globalState.__assayInFlight ??= new Map());
const telemetry = (globalState.__assayTelemetry ??= []);
globalState.__assayTotalLiveCalls ??= 0;
globalState.__assayCacheHits ??= 0;

function recordTelemetry(endpoint: string, status: number, durationMs: number, cached: boolean) {
  if (cached) {
    globalState.__assayCacheHits = (globalState.__assayCacheHits ?? 0) + 1;
  } else {
    globalState.__assayTotalLiveCalls = (globalState.__assayTotalLiveCalls ?? 0) + 1;
  }
  telemetry.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    endpoint,
    status,
    durationMs,
    cached,
    timestamp: new Date().toISOString(),
  });
  if (telemetry.length > 60) {
    telemetry.length = 60;
  }
}

export function getTelemetrySnapshot() {
  return {
    liveCalls: globalState.__assayTotalLiveCalls ?? 0,
    cacheHits: globalState.__assayCacheHits ?? 0,
    recentCalls: telemetry.slice(0, 30),
  };
}

export class CoinStatsError extends Error {
  status: number;
  endpoint: string;

  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.name = "CoinStatsError";
    this.status = status;
    this.endpoint = endpoint;
  }
}

export async function coinStatsFetch<T>(
  path: string,
  options?: {
    ttlMs?: number;
    timeoutMs?: number;
    bypassCache?: boolean;
  }
): Promise<T> {
  const apiKey = process.env.COINSTATS_API_KEY;
  if (!apiKey) {
    throw new CoinStatsError(
      "COINSTATS_API_KEY is not configured in .env.local",
      500,
      path
    );
  }

  const ttlMs = options?.ttlMs ?? 45_000;
  const timeoutMs = options?.timeoutMs ?? 15_000;
  const now = Date.now();

  if (!options?.bypassCache && ttlMs > 0) {
    const hit = cache.get(path);
    if (hit && hit.expiresAt > now) {
      recordTelemetry(path, 200, 1, true);
      return hit.value as T;
    }
  }

  const existing = inFlight.get(path);
  if (existing && !options?.bypassCache) {
    return existing as Promise<T>;
  }

  const promise = (async () => {
    const started = Date.now();
    let lastError: unknown;

    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`${BASE_URL}${path}`, {
          method: "GET",
          headers: {
            "X-API-KEY": apiKey,
            Accept: "application/json",
            "User-Agent": "Assay-Clearing-Engine/1.0",
          },
          signal: controller.signal,
          cache: "no-store",
        });

        clearTimeout(timer);
        const durationMs = Date.now() - started;

        if (!res.ok) {
          const text = await res.text().catch(() => "");
          if ((res.status === 429 || res.status >= 500) && attempt === 0) {
            await new Promise((r) => setTimeout(r, 450));
            continue;
          }
          recordTelemetry(path, res.status, durationMs, false);
          throw new CoinStatsError(
            `CoinStats API error ${res.status} on ${path}: ${text.slice(0, 200)}`,
            res.status,
            path
          );
        }

        const data = (await res.json()) as T;
        recordTelemetry(path, res.status, durationMs, false);

        if (ttlMs > 0) {
          cache.set(path, { value: data, expiresAt: Date.now() + ttlMs });
        }
        return data;
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
        if (err instanceof CoinStatsError) {
          throw err;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
      }
    }

    const durationMs = Date.now() - started;
    recordTelemetry(path, 504, durationMs, false);
    throw new CoinStatsError(
      `CoinStats API request failed for ${path}: ${
        lastError instanceof Error ? lastError.message : "Network timeout"
      }`,
      504,
      path
    );
  })();

  inFlight.set(path, promise);
  try {
    return await promise;
  } finally {
    inFlight.delete(path);
  }
}
