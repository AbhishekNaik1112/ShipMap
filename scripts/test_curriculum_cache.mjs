/**
 * Unit tests for apps/web/src/lib/curriculum-cache.ts:
 * verifies fresh hits, concurrent stampede coalescing, watermark short-circuit,
 * watermark change reloads, SWR background refresh, stale-if-error + backoff,
 * and hard invalidation.
 */

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createCurriculumCache } from "../apps/web/src/lib/curriculum-cache.ts";

describe("curriculum-cache.ts: freshness, stampede coalescing & resilience", () => {
  test("1. serves fresh hits without redundant DB calls", async () => {
    let now = 1_000;
    let fullCalls = 0;
    let versionCalls = 0;

    const cache = createCurriculumCache({
      now: () => now,
      jitterRatio: 0,
      freshTtlMs: 60_000,
      staleTtlMs: 300_000,
      loadFull: async () => {
        fullCalls += 1;
        return { v: "v1", count: 22 };
      },
      loadVersion: async () => {
        versionCalls += 1;
        return "v1";
      },
      extractVersion: (val) => val.v,
    });

    const first = await cache.get();
    now += 30_000;
    const second = await cache.get();
    const stats = cache.getStats();

    assert.deepEqual(first, { v: "v1", count: 22 });
    assert.deepEqual(second, { v: "v1", count: 22 });
    assert.equal(fullCalls, 1);
    assert.equal(versionCalls, 0);
    assert.equal(stats.hits, 1);
    assert.equal(stats.state, "fresh");
  });

  test("2. coalesces 50 concurrent cold callers into 1 singleflight fetch (stampede protection)", async () => {
    let now = 1_000;
    let fullCalls = 0;
    let releaseFetch;
    const gate = new Promise((resolve) => {
      releaseFetch = resolve;
    });

    const cache = createCurriculumCache({
      now: () => now,
      jitterRatio: 0,
      freshTtlMs: 60_000,
      staleTtlMs: 300_000,
      loadFull: async () => {
        fullCalls += 1;
        await gate;
        return { v: "v1", projects: 22 };
      },
      extractVersion: (val) => val.v,
    });

    const pending = Array.from({ length: 50 }, () => cache.get());
    assert.equal(cache.getStats().state, "refreshing");
    releaseFetch();
    const results = await Promise.all(pending);

    assert.equal(fullCalls, 1);
    assert.equal(cache.getStats().coalescedWaiters, 49);
    for (const item of results) {
      assert.equal(item.projects, 22);
    }
  });

  test("3. watermark short-circuit avoids full refetch when DB updated_at & counts are unchanged", async () => {
    let now = 1_000;
    let fullCalls = 0;
    let versionCalls = 0;

    const cache = createCurriculumCache({
      now: () => now,
      jitterRatio: 0,
      freshTtlMs: 60_000,
      staleTtlMs: 300_000,
      loadFull: async () => {
        fullCalls += 1;
        return { v: "d1:10-22-66-69-69:2026-12-27T04:00:00Z" };
      },
      loadVersion: async () => {
        versionCalls += 1;
        return "d1:10-22-66-69-69:2026-12-27T04:00:00Z";
      },
      extractVersion: (val) => val.v,
    });

    await cache.get();
    // Advance past stale window so a blocking refresh runs and checks watermark
    now += 350_000;
    await cache.get();

    const stats = cache.getStats();
    assert.equal(versionCalls, 1);
    assert.equal(stats.watermarkChecks, 1);
    assert.equal(stats.watermarkShortCircuits, 1);
    assert.equal(fullCalls, 1);
    assert.equal(stats.state, "fresh");
  });

  test("4. watermark mismatch triggers full reload cleanly", async () => {
    let now = 1_000;
    let remoteWatermark = "v1";
    let fullCalls = 0;

    const cache = createCurriculumCache({
      now: () => now,
      jitterRatio: 0,
      freshTtlMs: 60_000,
      staleTtlMs: 300_000,
      loadFull: async () => {
        fullCalls += 1;
        return { v: remoteWatermark, seq: fullCalls };
      },
      loadVersion: async () => remoteWatermark,
      extractVersion: (val) => val.v,
    });

    const r1 = await cache.get();
    assert.equal(r1.v, "v1");
    assert.equal(fullCalls, 1);

    remoteWatermark = "v2";
    now += 350_000;
    const r2 = await cache.get();
    assert.equal(r2.v, "v2");
    assert.equal(r2.seq, 2);
    assert.equal(fullCalls, 2);
  });

  test("5. Stale-While-Revalidate serves stale immediately and triggers 1 background refresh", async () => {
    let now = 1_000;
    let fullCalls = 0;
    let releaseSecond;
    const secondGate = new Promise((resolve) => {
      releaseSecond = resolve;
    });

    const cache = createCurriculumCache({
      now: () => now,
      jitterRatio: 0,
      freshTtlMs: 60_000,
      staleTtlMs: 300_000,
      loadFull: async () => {
        fullCalls += 1;
        if (fullCalls === 1) {
          return { v: "v1" };
        }
        await secondGate;
        return { v: "v2" };
      },
      loadVersion: async () => (fullCalls === 1 ? "v2" : "v2"),
      extractVersion: (val) => val.v,
    });

    const initial = await cache.get();
    assert.equal(initial.v, "v1");

    // Enter SWR window [60s, 300s)
    now += 90_000;
    const [staleA, staleB] = await Promise.all([cache.get(), cache.get()]);
    assert.equal(staleA.v, "v1");
    assert.equal(staleB.v, "v1");
    assert.equal(cache.getStats().staleHits, 2);

    // Let background refresh settle
    releaseSecond();
    await new Promise((r) => setTimeout(r, 20));
    const afterRefresh = await cache.get();
    assert.equal(afterRefresh.v, "v2");
    assert.equal(fullCalls, 2);
  });

  test("6. Stale-If-Error serves last-known-good snapshot and activates error backoff", async () => {
    let now = 1_000;
    let shouldFail = false;
    let versionCalls = 0;

    const cache = createCurriculumCache({
      now: () => now,
      jitterRatio: 0,
      freshTtlMs: 60_000,
      staleTtlMs: 300_000,
      errorBackoffMs: 10_000,
      loadFull: async () => ({ v: "v1" }),
      loadVersion: async () => {
        versionCalls += 1;
        if (shouldFail) {
          throw new Error("D1 transient 502");
        }
        return "v1";
      },
      extractVersion: (val) => val.v,
    });

    await cache.get();
    shouldFail = true;
    now += 350_000; // hard expired

    const fallback = await cache.get();
    assert.equal(fallback.v, "v1");
    assert.equal(cache.getStats().errors, 1);
    assert.equal(versionCalls, 1);

    // Within 10s error backoff cooldown -> does not hammer D1 again
    now += 4_000;
    const duringBackoff = await cache.get();
    assert.equal(duringBackoff.v, "v1");
    assert.equal(versionCalls, 1);
  });

  test("7. hard invalidation drops cached entry immediately for CMS edits", async () => {
    let now = 1_000;
    let seq = 0;

    const cache = createCurriculumCache({
      now: () => now,
      jitterRatio: 0,
      freshTtlMs: 60_000,
      staleTtlMs: 300_000,
      loadFull: async () => {
        seq += 1;
        return { v: `v${seq}` };
      },
      extractVersion: (val) => val.v,
    });

    assert.equal((await cache.get()).v, "v1");
    cache.invalidate({ hard: true });
    assert.equal(cache.getStats().state, "cold");
    assert.equal((await cache.get()).v, "v2");
  });
});
