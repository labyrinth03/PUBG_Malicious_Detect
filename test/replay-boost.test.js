import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const extract = (name, next) => source.slice(source.indexOf(`function ${name}(`), source.indexOf(`function ${next}(`));
const context = vm.createContext({});
vm.runInContext(extract("replayLifeState", "replayPlayerHealth") + extract("replayPlayerBoost", "replaySupplyMarkers"), context);

test("boost resets on knock and stays reset after revive, including when seeking", () => {
  const player = { boostEvents: [{ elapsedSeconds: 10, amount: 60 }, { elapsedSeconds: 50, amount: 40 }], lifeEvents: [{ type: "downed", elapsedSeconds: 20 }, { type: "revived", elapsedSeconds: 30 }] };
  assert.equal(context.replayPlayerBoost(player, 20), 0);
  assert.equal(context.replayPlayerBoost(player, 35), 0);
  assert.equal(context.replayPlayerBoost(player, 50), 40);
  assert.equal(context.replayPlayerBoost(player, 10), 60);
  assert.equal(context.replayPlayerBoost(player, 60), 40 - 10 / 3);
});
