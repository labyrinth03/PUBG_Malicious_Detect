import test from "node:test";
import assert from "node:assert/strict";
import { createJsonRequester } from "../request-pool.js";

test("global concurrency includes body parsing and rejects excess queued requests", async () => {
  const release = [];
  let calls = 0;
  const request = createJsonRequester(async () => {
    calls += 1;
    return { ok: true, json: () => new Promise((resolve) => release.push(resolve)) };
  }, { limit: 1, maxQueue: 1 });
  const first = request("one");
  const second = request("two");
  await assert.rejects(request("three"), /요청이 많습니다/);
  assert.equal(calls, 1);
  release.shift()({ first: true });
  assert.deepEqual(await first, { first: true });
  await Promise.resolve();
  assert.equal(calls, 2);
  release.shift()({ second: true });
  assert.deepEqual(await second, { second: true });
});

test("timeouts release slots so queued work can continue", async () => {
  let calls = 0;
  const request = createJsonRequester(async (_url, { signal }) => {
    if (++calls > 1) return { ok: true, json: async () => "recovered" };
    return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
  }, { limit: 1, timeoutMs: 20 });
  const first = request("slow");
  const second = request("next");
  await assert.rejects(first, /aborted/);
  assert.equal(await second, "recovered");
});

test("HTTP failures and body parse failures do not occupy slots permanently", async () => {
  let calls = 0;
  const request = createJsonRequester(async () => {
    calls += 1;
    if (calls === 1) return { ok: false, status: 429, statusText: "Too Many Requests" };
    if (calls === 2) return { ok: true, json: async () => { throw new Error("invalid JSON"); } };
    return { ok: true, json: async () => "ok" };
  }, { limit: 1 });
  await assert.rejects(request("limited"), /429/);
  await assert.rejects(request("bad"), /invalid JSON/);
  assert.equal(await request("valid"), "ok");
});

test("timeout remains active while downloading the response body", async () => {
  const request = createJsonRequester(async (_url, { signal }) => ({
    ok: true,
    json: () => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("body aborted")), { once: true });
    }),
  }), { timeoutMs: 20 });
  await assert.rejects(request("slow-body"), /body aborted/);
});
