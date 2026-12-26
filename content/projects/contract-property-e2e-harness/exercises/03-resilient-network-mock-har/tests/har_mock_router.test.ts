import assert from "node:assert/strict";
import test from "node:test";
import { HarMockRouter, type HarArchive } from "../starter/har_mock_router.ts";

const sampleArchive: HarArchive = {
  log: {
    entries: [
      {
        request: {
          method: "GET",
          url: "https://api.example.test/jobs/1?include=logs&verbose=true",
        },
        response: {
          status: 200,
          headers: [
            { name: "Content-Type", value: "application/json" },
            { name: "Content-Length", value: "20" },
            { name: "Date", value: "Sat, 26 Dec 2026 00:00:00 GMT" },
          ],
          content: {
            mimeType: "application/json",
            text: '{"state":"pending"}',
          },
        },
      },
      {
        request: {
          method: "GET",
          url: "https://api.example.test/jobs/1?verbose=true&include=logs",
        },
        response: {
          status: 200,
          headers: [{ name: "Content-Type", value: "application/json" }],
          content: {
            mimeType: "application/json",
            text: '{"state":"complete"}',
          },
        },
      },
    ],
  },
};

test("replays sequential polling responses with canonical query matching", () => {
  const router = new HarMockRouter(sampleArchive);
  assert.equal(router.getUnconsumedCount(), 2);

  const first = router.matchAndReplay({
    method: "get",
    url: "https://api.example.test/jobs/1?verbose=true&include=logs",
  });
  assert.equal(first.status, 200);
  assert.equal(first.matchedIndex, 0);
  assert.equal(first.body, '{"state":"pending"}');
  assert.equal(first.headers["content-type"], "application/json");
  assert.equal(first.headers["content-length"], undefined);
  assert.equal(first.headers["date"], undefined);

  const second = router.matchAndReplay({
    method: "GET",
    url: "https://api.example.test/jobs/1?include=logs&verbose=true",
  });
  assert.equal(second.matchedIndex, 1);
  assert.equal(second.body, '{"state":"complete"}');
  assert.equal(router.getUnconsumedCount(), 0);

  assert.throws(
    () =>
      router.matchAndReplay({
        method: "GET",
        url: "https://api.example.test/jobs/1?include=logs&verbose=true",
      }),
    /exhausted/i,
  );

  router.reset();
  assert.equal(router.getUnconsumedCount(), 2);
});

test("fails closed on unmatched requests, honors strictQueryOrder, and supports repeat-last", () => {
  const singleEntryArchive: HarArchive = {
    log: { entries: [sampleArchive.log.entries[0]] },
  };

  const strictRouter = new HarMockRouter(singleEntryArchive, {
    strictQueryOrder: true,
    onExhausted: "repeat-last",
  });

  assert.throws(
    () =>
      strictRouter.matchAndReplay({
        method: "GET",
        url: "https://api.example.test/jobs/1?verbose=true&include=logs",
      }),
    /unmatched/i,
  );

  assert.throws(
    () =>
      strictRouter.matchAndReplay({
        method: "POST",
        url: "https://api.example.test/jobs/1?include=logs&verbose=true",
      }),
    /unmatched/i,
  );

  const first = strictRouter.matchAndReplay({
    method: "GET",
    url: "https://api.example.test/jobs/1?include=logs&verbose=true",
  });
  const repeated = strictRouter.matchAndReplay({
    method: "GET",
    url: "https://api.example.test/jobs/1?include=logs&verbose=true",
  });
  assert.equal(first.body, '{"state":"pending"}');
  assert.equal(repeated.body, '{"state":"pending"}');
});
