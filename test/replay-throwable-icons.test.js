import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const extract = (name, next) => source.slice(source.indexOf(`function ${name}(`), source.indexOf(`function ${next}(`));
const context = vm.createContext({});
vm.runInContext(extract("replayWeaponIconKind", "replayWeaponIcon") + extract("replayWeaponIconUrl", "replayMovementKind"), context);

test("damage causes select distinct throwable images", () => {
  const cases = [["ProjGrenade_C", "frag"], ["Bluezonebomb_EffectActor_C", "bluezone"], ["ProjMolotov_C", "molotov"], ["ProjStickyGrenade_C", "sticky"], ["ProjC4_C", "c4"], ["EmergencyCoverFlare_C", "cover-flare"]];
  for (const [code, image] of cases) {
    const url = context.replayWeaponIconUrl("", code);
    assert.equal(url, `/assets/throwable-silhouettes/${image}.png`);
    assert.ok(existsSync(new URL(`../public${url}`, import.meta.url)));
  }
});
