import test from "node:test";
import assert from "node:assert/strict";
import { analyzeMatchData } from "../analysis.js";

export function fixture() {
  const participant = (name) => ({
    type: "participant", id: name,
    attributes: { stats: { playerId: `account.${name}`, name, damageDealt: name === "A" ? 100 : 0 } },
  });
  return {
    data: { attributes: { createdAt: "2026-10-20T00:00:00Z", gameMode: "squad-fpp", mapName: "Baltic_Main", matchType: "official" } },
    included: [
      ...["A", "B", "C", "Enemy"].map(participant),
      { type: "roster", id: "team", relationships: { participants: { data: ["A", "B", "C"].map((id) => ({ id })) } } },
      { type: "roster", id: "enemy", relationships: { participants: { data: [{ id: "Enemy" }] } } },
      { type: "asset", attributes: { URL: "https://telemetry.test/match" } },
    ],
  };
}

function damage(attacker, victim, amount, milliseconds) {
  return {
    _T: "LogPlayerTakeDamage", _D: new Date(Date.parse("2026-10-20T00:00:00Z") + milliseconds).toISOString(),
    attacker: { name: attacker }, victim: { name: victim }, damage: amount, damageCauserName: "WeapHK416_C",
  };
}
const analyze = (events, match = fixture()) => analyzeMatchData(match, "match", "account.A", "A", async () => events);

test("separates enemy, self and friendly damage; uses gameMode for an undersized squad", async () => {
  const result = await analyze([damage("A", "Enemy", 100, 1000), damage("A", "A", 5, 2000), damage("A", "B", 20, 3000)]);
  assert.equal(result.teamKillDamage, 20);
  assert.equal(result.selfDamage, 5);
  assert.equal(result.totalWeaponDamage, 125);
  assert.equal(result.damageDifference, 0);
  assert.equal(result.teamType, "스쿼드");
  assert.equal(result.teamDamageDetails.length, 1);
});

test("only counts strictly later damage per victim, regardless of telemetry order and within one second", async () => {
  const result = await analyze([
    damage("B", "A", 4, 1500), damage("B", "A", 9, 500),
    damage("C", "A", 8, 2000), damage("A", "B", 10, 1200),
    damage("B", "A", 6, 1200), damage("A", "C", 10, 3000),
    damage("C", "A", 3, 4000),
  ]);
  assert.equal(result.teammateReturnDamage, 7);
  assert.deepEqual(result.teammateReturnDamageDetails.map((item) => item.damage), [4, 3]);
  assert.equal(result.teammateDamageReceived, 30);
  assert.deepEqual(result.teammateDamageAttackers.sort(), ["B", "C"]);
});

test("records boost item use for replay players in timestamp order", async () => {
  const use = (name, itemId, seconds) => ({ _T: "LogItemUse", _D: new Date(Date.parse("2026-10-20T00:00:00Z") + seconds * 1000).toISOString(), character: { name }, item: { itemId } });
  const result = await analyze([
    damage("A", "B", 10, 1000),
    use("B", "Item_Boost_PainKiller_C", 20),
    use("B", "Item_Boost_EnergyDrink_C", 10),
    use("B", "Item_Heal_Bandage_C", 15),
  ]);
  const player = result.replay.players.find((item) => item.name === "B");
  assert.deepEqual(player.boostEvents, [{ elapsedSeconds: 10, amount: 40 }, { elapsedSeconds: 20, amount: 60 }]);
});

test("records flare shots and supply package spawn and landing locations", async () => {
  const stamp = (seconds) => new Date(Date.parse("2026-10-20T00:00:00Z") + seconds * 1000).toISOString();
  const result = await analyze([
    damage("A", "B", 10, 1000),
    { _T: "LogPlayerUseFlareGun", _D: stamp(5), attacker: { name: "B", location: { x: 1000, y: 2000 } } },
    { _T: "LogCarePackageSpawn", _D: stamp(10), itemPackage: { itemPackageId: "CarePackage", location: { x: 1100, y: 2100, z: 10000 } } },
    { _T: "LogCarePackageLand", _D: stamp(20), itemPackage: { itemPackageId: "CarePackage", location: { x: 1200, y: 2200 } } },
    { _T: "LogCarePackageLand", _D: stamp(30), itemPackage: { location: { x: -1, y: 0 } } },
  ]);
  assert.deepEqual(result.replay.supplyEvents.map((event) => event.type), ["flare", "spawn", "land"]);
  assert.equal(result.replay.supplyEvents[0].playerName, "B");
  assert.equal(result.replay.supplyEvents[2].location.x, 1200);
});

test("valid no-friendly-damage match is distinct from unavailable analysis", async () => {
  assert.equal(await analyze([damage("A", "Enemy", 100, 1000)]), null);
  const noAsset = fixture();
  noAsset.included = noAsset.included.filter((item) => item.type !== "asset");
  await assert.rejects(analyze([], noAsset), /Telemetry URL/);
  await assert.rejects(analyze([]), /Telemetry 데이터/);
  const noRoster = fixture();
  noRoster.included = noRoster.included.filter((item) => item.type !== "roster");
  await assert.rejects(analyze([], noRoster), /팀 데이터/);
});

test("reports a discrepancy instead of assuming official and telemetry totals are equal", async () => {
  const result = await analyze([damage("A", "Enemy", 90, 1000), damage("A", "B", 10, 2000)]);
  assert.equal(result.accountedDamage, 110);
  assert.equal(result.totalWeaponDamage, 100);
  assert.equal(result.damageDifference, -10);
});
