export type CacheBackendName =
  | "upstash-redis"
  | "vercel-runtime-cache"
  | "in-memory";

interface MemoryEntry<T> {
  value: T;
  expiresAt: number;
}

const globalCacheState = globalThis as unknown as {
  __assayMemCache?: Map<string, MemoryEntry<unknown>>;
};

const memCache = (globalCacheState.__assayMemCache ??= new Map());

function getUpstashConfig(): { url: string; token: string } | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
  if (url && token) {
    return { url: url.replace(/\/+$/, ""), token };
  }
  return null;
}

export function getActiveCacheBackend(): CacheBackendName {
  if (getUpstashConfig()) return "upstash-redis";
  if (process.env.VERCEL === "1") return "vercel-runtime-cache";
  return "in-memory";
}

async function upstashCommand<T>(command: unknown[]): Promise<T | null> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(command),
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: T };
    return json.result ?? null;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function getVercelRuntimeCache() {
  if (process.env.VERCEL !== "1") return null;
  try {
    const mod = await import("@vercel/functions");
    if (typeof mod.getCache === "function") {
      return mod.getCache({ namespace: "assay-v1" });
    }
  } catch {
    // Graceful fallback when running outside Vercel Runtime
  }
  return null;
}

/**
 * Multi-tier distributed TTL cache lookup:
 * L1: In-process memory Map (sub-millisecond hot path)
 * L2: Upstash Redis REST (if configured) OR Vercel Runtime Cache (automatic on Vercel)
 */
export async function cacheGet<T>(key: string): Promise<{ value: T; source: CacheBackendName } | null> {
  const now = Date.now();
  const memHit = memCache.get(key);
  if (memHit && memHit.expiresAt > now) {
    return { value: memHit.value as T, source: "in-memory" };
  }

  const upstash = getUpstashConfig();
  if (upstash) {
    const raw = await upstashCommand<string>(["GET", `assay:${key}`]);
    if (typeof raw === "string") {
      try {
        const parsed = JSON.parse(raw) as T;
        // Warm short L1 memory entry (up to 10s) to avoid repeated REST round-trips inside a hot lambda
        memCache.set(key, { value: parsed, expiresAt: now + 10_000 });
        return { value: parsed, source: "upstash-redis" };
      } catch {
        // Ignore corrupted JSON
      }
    }
    return null;
  }

  const vCache = await getVercelRuntimeCache();
  if (vCache) {
    try {
      const hit = (await vCache.get(key)) as T | null | undefined;
      if (hit !== null && hit !== undefined) {
        memCache.set(key, { value: hit, expiresAt: now + 10_000 });
        return { value: hit, source: "vercel-runtime-cache" };
      }
    } catch {
      // Fallback safely on runtime cache error
    }
  }

  return null;
}

/**
 * Multi-tier distributed TTL cache write (non-blocking for L2 network stores).
 */
export async function cacheSet<T>(
  key: string,
  value: T,
  ttlMs: number,
  tags?: string[]
): Promise<void> {
  if (ttlMs <= 0) return;

  // Keep in-process Map bounded
  if (memCache.size > 400) {
    const firstKey = memCache.keys().next().value;
    if (firstKey) memCache.delete(firstKey);
  }
  memCache.set(key, { value, expiresAt: Date.now() + ttlMs });

  const ttlSec = Math.max(5, Math.round(ttlMs / 1000));
  const upstash = getUpstashConfig();
  if (upstash) {
    await upstashCommand(["SET", `assay:${key}`, JSON.stringify(value), "EX", ttlSec]);
    return;
  }

  const vCache = await getVercelRuntimeCache();
  if (vCache) {
    try {
      await vCache.set(key, value, {
        ttl: ttlSec,
        tags: tags ?? ["assay"],
      });
    } catch {
      // Non-fatal
    }
  }
}
