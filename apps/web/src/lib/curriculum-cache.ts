export type CurriculumCacheState = "cold" | "fresh" | "stale" | "refreshing";

export interface CurriculumCacheStats {
  state: CurriculumCacheState;
  version: string | null;
  fetchedAt: number | null;
  freshUntil: number | null;
  staleUntil: number | null;
  backoffUntil: number | null;
  hits: number;
  staleHits: number;
  watermarkChecks: number;
  watermarkShortCircuits: number;
  fullFetches: number;
  coalescedWaiters: number;
  errors: number;
  lastErrorAt: number | null;
}

export interface CurriculumCacheOptions<T> {
  loadFull: () => Promise<T>;
  loadVersion?: () => Promise<string | null>;
  extractVersion?: (value: T) => string;
  freshTtlMs?: number;
  staleTtlMs?: number;
  errorBackoffMs?: number;
  jitterRatio?: number;
  now?: () => number;
  random?: () => number;
}

export interface CurriculumCache<T> {
  get(): Promise<T>;
  invalidate(options?: { hard?: boolean }): void;
  getStats(): CurriculumCacheStats;
}

interface CacheEntry<T> {
  value: T;
  version: string;
  fetchedAt: number;
  freshUntil: number;
  staleUntil: number;
}

export function createCurriculumCache<T>(
  options: CurriculumCacheOptions<T>
): CurriculumCache<T> {
  const freshTtlMs = Math.max(0, options.freshTtlMs ?? 60_000);
  const staleTtlMs = Math.max(freshTtlMs, options.staleTtlMs ?? 300_000);
  const errorBackoffMs = Math.max(0, options.errorBackoffMs ?? 10_000);
  const jitterRatio = Math.min(0.5, Math.max(0, options.jitterRatio ?? 0.1));
  const nowFn = options.now ?? (() => Date.now());
  const randomFn = options.random ?? (() => Math.random());

  let entry: CacheEntry<T> | null = null;
  let inFlight: Promise<T> | null = null;
  let generation = 0;
  let backoffUntil = 0;

  let hits = 0;
  let staleHits = 0;
  let watermarkChecks = 0;
  let watermarkShortCircuits = 0;
  let fullFetches = 0;
  let coalescedWaiters = 0;
  let errors = 0;
  let lastErrorAt: number | null = null;

  function computeFreshUntil(now: number): number {
    if (freshTtlMs === 0) return now;
    if (jitterRatio === 0) return now + freshTtlMs;
    const delta = (randomFn() * 2 - 1) * jitterRatio * freshTtlMs;
    return Math.round(now + Math.max(1, freshTtlMs + delta));
  }

  function computeStaleUntil(now: number): number {
    return now + staleTtlMs;
  }

  function deriveVersion(value: T, fallbackTs: number): string {
    if (options.extractVersion) {
      return options.extractVersion(value);
    }
    return `v:${fallbackTs}`;
  }

  function joinOrStartRefresh(): Promise<T> {
    if (inFlight) {
      coalescedWaiters += 1;
      return inFlight;
    }

    const startGeneration = generation;
    const startNow = nowFn();

    let promise: Promise<T> | null = null;
    promise = (async (): Promise<T> => {
      try {
        // Lightweight freshness check: avoid refetching full dataset if DB watermark is unchanged.
        if (entry && options.loadVersion) {
          watermarkChecks += 1;
          const remoteVersion = await options.loadVersion();
          if (
            remoteVersion !== null &&
            remoteVersion === entry.version &&
            generation === startGeneration
          ) {
            const refreshNow = nowFn();
            entry = {
              value: entry.value,
              version: entry.version,
              fetchedAt: entry.fetchedAt,
              freshUntil: computeFreshUntil(refreshNow),
              staleUntil: computeStaleUntil(refreshNow),
            };
            backoffUntil = 0;
            watermarkShortCircuits += 1;
            return entry.value;
          }
        }

        fullFetches += 1;
        const freshValue = await options.loadFull();
        const doneNow = nowFn();
        const version = deriveVersion(freshValue, doneNow);

        if (generation === startGeneration) {
          entry = {
            value: freshValue,
            version,
            fetchedAt: doneNow,
            freshUntil: computeFreshUntil(doneNow),
            staleUntil: computeStaleUntil(doneNow),
          };
          backoffUntil = 0;
        }
        return freshValue;
      } catch (err) {
        const failNow = nowFn();
        errors += 1;
        lastErrorAt = failNow;
        if (entry && generation === startGeneration) {
          backoffUntil = Math.max(backoffUntil, failNow + errorBackoffMs);
          return entry.value;
        }
        if (startNow < backoffUntil && entry) {
          return entry.value;
        }
        throw err;
      } finally {
        if (inFlight === promise) {
          inFlight = null;
        }
      }
    })();

    inFlight = promise;
    return promise;
  }

  async function get(): Promise<T> {
    const now = nowFn();

    if (entry) {
      if (now < entry.freshUntil) {
        hits += 1;
        return entry.value;
      }

      if (now < backoffUntil) {
        staleHits += 1;
        return entry.value;
      }

      if (now < entry.staleUntil) {
        staleHits += 1;
        // Stale-While-Revalidate: return stale data immediately and coalesce 1 background refresh.
        void joinOrStartRefresh().catch(() => {
          // Swallowed cleanly; stale-if-error already updates error counters and backoff.
        });
        return entry.value;
      }
    }

    return joinOrStartRefresh();
  }

  function invalidate(opts?: { hard?: boolean }): void {
    generation += 1;
    inFlight = null;
    backoffUntil = 0;
    if (opts?.hard) {
      entry = null;
    } else if (entry) {
      entry = {
        ...entry,
        freshUntil: 0,
      };
    }
  }

  function getStats(): CurriculumCacheStats {
    const now = nowFn();
    let state: CurriculumCacheState = "cold";
    if (inFlight) {
      state = "refreshing";
    } else if (entry) {
      state = now < entry.freshUntil ? "fresh" : "stale";
    }
    return {
      state,
      version: entry ? entry.version : null,
      fetchedAt: entry ? entry.fetchedAt : null,
      freshUntil: entry ? entry.freshUntil : null,
      staleUntil: entry ? entry.staleUntil : null,
      backoffUntil: backoffUntil > now ? backoffUntil : null,
      hits,
      staleHits,
      watermarkChecks,
      watermarkShortCircuits,
      fullFetches,
      coalescedWaiters,
      errors,
      lastErrorAt,
    };
  }

  return {
    get,
    invalidate,
    getStats,
  };
}
