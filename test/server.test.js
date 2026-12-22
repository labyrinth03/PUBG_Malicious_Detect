import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../server.js";

const match = (id, { missingTeam = false, sameTeam = false, noAsset = false } = {}) => ({
  data: { attributes: { createdAt: "2026-10-20T00:00:00Z", gameMode: "squad-fpp" } },
  included: [
    ...["A", "B"].map((name) => ({ type: "participant", id: name, attributes: { stats: { name, playerId: name, damageDealt: 0 } } })),
    { type: "roster", id: "one", relationships: { participants: { data: sameTeam ? [{ id: "A" }, { id: "B" }] : [{ id: "A" }] } } },
    ...(!missingTeam && !sameTeam ? [{ type: "roster", id: "two", relationships: { participants: { data: [{ id: "B" }] } } }] : []),
    ...(!noAsset ? [{ type: "asset", attributes: { URL: `https://telemetry.test/${id}` } }] : []),
  ],
});

async function serve(t, fetchImpl) {
  const server = createApp({ apiKey: "test-only", fetchImpl }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  return async (route) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${route}`);
    assert.equal(response.status, 200);
    return response.json();
  };
}

function upstream(ids, matches) {
  return async (url) => {
    let body;
    if (url.includes("/players?")) {
      const name = new URL(url).searchParams.get("filter[playerNames]");
      body = { data: [{ id: name, attributes: { name }, relationships: { matches: { data: ids.map((id) => ({ id })) } } }] };
    } else if (url.includes("/matches/")) body = matches[url.split("/").at(-1)];
    else body = [{ _T: "LogMatchStart" }];
    if (body === undefined) return { ok: false, status: 503, statusText: "Unavailable" };
    return { ok: true, json: async () => structuredClone(body) };
  };
}

test("team damage API reports partial failure separately from a valid empty result", async (t) => {
  const get = await serve(t, upstream(["valid", "missing", "no-asset"], {
    valid: match("valid"), "no-asset": match("no-asset", { noAsset: true }),
  }));
  const result = await get("/api/teamkills/A");
  assert.equal(result.totalMatches, 3);
  assert.equal(result.scannedMatches, 1);
  assert.equal(result.failedMatches, 2);
  assert.deepEqual(result.failedMatchIds, ["missing", "no-asset"]);
  assert.equal(result.teamKillMatches, 0);
});

test("common matches include same-team matches and matches with incomplete roster data", async (t) => {
  const get = await serve(t, upstream(["different", "same", "unknown"], {
    different: match("different"), same: match("same", { sameTeam: true }), unknown: match("unknown", { missingTeam: true }),
  }));
  const result = await get("/api/sniper-check?playerName=A&suspectName=B");
  assert.equal(result.commonCandidateMatches, 3);
  assert.equal(result.analyzedCommonMatches, 3);
  assert.equal(result.failedMatches, 0);
  assert.deepEqual(result.matches.map((item) => item.matchId), ["different", "same", "unknown"]);
  assert.deepEqual(result.matches.map((item) => item.teamRelation), ["다른 팀", "같은 팀", "팀 정보 없음"]);
});

test("all failed matches remain explicitly failed, including date coverage", async (t) => {
  const get = await serve(t, upstream(["missing"], {}));
  const result = await get("/api/sniper-check?playerName=A&suspectName=B");
  assert.equal(result.failedMatches, 1);
  assert.equal(result.analyzedCommonMatches, 0);
  assert.equal(result.playerMatchRange.label, "기간 확인 실패");
});

test("failed analyses can be retried instead of retaining a failure in cache", async (t) => {
  const base = upstream(["retry"], { retry: match("retry") });
  let attempts = 0;
  const get = await serve(t, async (url, options) => {
    if (url.includes("telemetry.test") && attempts++ === 0) throw new Error("temporary outage");
    return base(url, options);
  });
  assert.equal((await get("/api/teamkills/A")).failedMatches, 1);
  const retried = await get("/api/teamkills/A");
  assert.equal(retried.failedMatches, 0);
  assert.equal(retried.scannedMatches, 1);
});

test("successful damage analysis is returned with mode, totals and timeline", async (t) => {
  const base = upstream(["friendly"], { friendly: match("friendly", { sameTeam: true }) });
  const get = await serve(t, async (url, options) => {
    if (!url.includes("telemetry.test")) return base(url, options);
    return { ok: true, json: async () => [{
      _T: "LogPlayerTakeDamage", _D: "2026-10-20T00:00:02Z",
      attacker: { name: "A" }, victim: { name: "B" }, damage: 25, damageCauserName: "WeapHK416_C",
    }] };
  });
  const result = await get("/api/teamkills/A");
  assert.equal(result.scannedMatches, 1);
  assert.equal(result.failedMatches, 0);
  assert.equal(result.teamKillMatches, 1);
  assert.equal(result.matches[0].teamType, "스쿼드");
  assert.equal(result.matches[0].teamKillDamage, 25);
  assert.equal(result.matches[0].teamDamageDetails[0].elapsedSeconds, 2);
});
