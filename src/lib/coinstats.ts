import { cacheGet, cacheSet, getActiveCacheBackend } from "./cache";
import type { TelemetryEntry } from "./types";

const BASE_URL = "https://api.coinstats.app";
const STALE_FALLBACK_MAX_AGE_MS = 10 * 60_000;
const MAX_ATTEMPTS = 3;

interface StaleEntry {
  value: unknown;
  storedAt: number;
}

// Keep in-flight dedup, stale fallback, & telemetry persistent across Next.js dev hot reloads via globalThis
const globalState = globalThis as unknown as {
  __assayInFlight?: Map<string, Promise<unknown>>;
  __assayStaleFallback?: Map<string, StaleEntry>;
  __assayTelemetry?: TelemetryEntry[];
  __assayTotalLiveCalls?: number;
  __assayCacheHits?: number;
};

const inFlight = (globalState.__assayInFlight ??= new Map());
const staleFallback = (globalState.__assayStaleFallback ??= new Map());
const telemetry = (globalState.__assayTelemetry ??= []);
globalState.__assayTotalLiveCalls ??= 0;
globalState.__assayCacheHits ??= 0;

function readStaleFallback<T>(path: string): T | null {
  const entry = staleFallback.get(path);
  if (!entry) return null;
  if (Date.now() - entry.storedAt > STALE_FALLBACK_MAX_AGE_MS) {
    staleFallback.delete(path);
    return null;
  }
  return entry.value as T;
}

function writeStaleFallback<T>(path: string, value: T) {
  staleFallback.set(path, { value, storedAt: Date.now() });
  if (staleFallback.size > 160) {
    const oldest = staleFallback.keys().next().value;
    if (oldest) staleFallback.delete(oldest);
  }
}

function backoffDelayMs(attempt: number): number {
  const base = attempt === 0 ? 350 : 950;
  const jitter = Math.floor(Math.random() * 220);
  return base + jitter;
}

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
    cacheBackend: getActiveCacheBackend(),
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
      "COINSTATS_API_KEY is not configured in environment variables",
      500,
      path
    );
  }

  const ttlMs = options?.ttlMs ?? 45_000;
  const timeoutMs = options?.timeoutMs ?? 15_000;

  if (!options?.bypassCache && ttlMs > 0) {
    const cacheStarted = Date.now();
    const hit = await cacheGet<T>(`cs:${path}`);
    if (hit) {
      recordTelemetry(path, 200, Math.max(1, Date.now() - cacheStarted), true);
      return hit.value;
    }
  }

  const existing = inFlight.get(path);
  if (existing && !options?.bypassCache) {
    return existing as Promise<T>;
  }

  const promise = (async () => {
    const started = Date.now();
    let lastError: unknown;
    let lastStatus = 504;

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`${BASE_URL}${path}`, {
          method: "GET",
          headers: {
            "X-API-KEY": apiKey,
            Accept: "application/json",
            "User-Agent": "Assay-Clearing-Engine/2.1",
          },
          signal: controller.signal,
          cache: "no-store",
        });

        clearTimeout(timer);
        const durationMs = Date.now() - started;

        if (!res.ok) {
          const text = await res.text().catch(() => "");
          lastStatus = res.status;
          const retryable = res.status === 429 || res.status >= 500;
          if (retryable && attempt < MAX_ATTEMPTS - 1) {
            await new Promise((r) => setTimeout(r, backoffDelayMs(attempt)));
            continue;
          }
          if (retryable && !options?.bypassCache) {
            const recovered = readStaleFallback<T>(path);
            if (recovered !== null) {
              recordTelemetry(path, 200, durationMs, true);
              return recovered;
            }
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
          writeStaleFallback(path, data);
          await cacheSet(`cs:${path}`, data, ttlMs, ["coinstats"]);
        }
        return data;
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
        if (err instanceof CoinStatsError) {
          throw err;
        }
        if (attempt < MAX_ATTEMPTS - 1) {
          await new Promise((r) => setTimeout(r, backoffDelayMs(attempt)));
          continue;
        }
      }
    }

    const durationMs = Date.now() - started;
    if (!options?.bypassCache) {
      const recovered = readStaleFallback<T>(path);
      if (recovered !== null) {
        recordTelemetry(path, 200, durationMs, true);
        return recovered;
      }
    }
    recordTelemetry(path, lastStatus, durationMs, false);
    throw new CoinStatsError(
      `CoinStats API request failed for ${path}: ${
        lastError instanceof Error ? lastError.message : "Network timeout"
      }`,
      lastStatus,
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
