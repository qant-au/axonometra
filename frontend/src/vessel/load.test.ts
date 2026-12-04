import assert from "node:assert/strict";
import { test } from "node:test";
import type { Building, Furniture } from "../model.ts";
import { EXAMPLE_VESSELS, examplePlan } from "../plans/examples.ts";
import { vesselCheck } from "./check.ts";
import { deckWeights, DESIGN, vesselFloat, vesselLie } from "./load.ts";
import { MASS_DEFAULTS } from "./mass.ts";
import { vesselScene } from "./meshes.ts";
import { vesselBuilding } from "./plan.ts";
import { vesselMounts } from "./shell.ts";
import { uprightOn, type VesselSpec } from "./spec.ts";

// Every test that depends on masses runs twice: with the plan's mass calculation on, and off (the default).
const MODES = [true, false] as const;
// The example boat's hull with her equipment as boxes in her recipe, as a plan carried it before the marine library:
// such a plan is still read.
const spec: VesselSpec = {
  ...EXAMPLE_VESSELS["fishing-boat-6.5m"].spec,
  components: [
    { name: "Outboard 1", mass: 230, size: [0.8, 1.6, 0.6], mount: "outboard 1", offset: [-0.45, 0.1, 0] },
    { name: "Outboard 2", mass: 230, size: [0.8, 1.6, 0.6], mount: "outboard 2", offset: [-0.45, 0.1, 0] },
    { name: "Fuel Tank, 200 L", mass: 160, size: [1.2, 0.3, 0.8], at: [2.0, -0.05, 0] },
    { name: "Battery", mass: 30, size: [0.35, 0.25, 0.2], at: [0.4, 0.38, 0.5] },
  ],
};
const item = (x: number, z: number, mass: number | null, extra: Partial<Furniture> = {}): Furniture =>
  ({ id: `i${x}${z}`, type: "sideboard", x, z, rotation: 0, w: 0.6, d: 0.6, h: 0.5, variant: null, entity: null, power: null, ...(mass === null ? {} : { component: { mass } }), ...extra }) as Furniture;
const plan = (mass: boolean, s: VesselSpec = spec, ...items: Furniture[]): Building => {
  const b = vesselBuilding(s);
  (b.settings as { mass?: boolean }).mass = mass;
  b.floors[1].furniture.push(...items);
  return b;
};
const on = (mass: boolean) => (mass ? "mass on" : "mass off");

test("mass is off unless the plan turns it on", () => {
  const b = vesselBuilding(spec);
  assert.equal(vesselFloat(b, spec).mass, false);
  assert.equal(vesselFloat(null, spec).mass, false);
  assert.equal(vesselFloat(plan(true), spec).mass, true);
});

for (const mass of MODES) {
  test(`components (${on(mass)}): outboards hang on their mounts, the rest stand at their points`, () => {
    const mounts = vesselMounts(spec);
    assert.deepEqual(mounts.map((m) => m.name), ["outboard 1", "outboard 2"]);
    const f = vesselFloat(plan(mass), spec);
    assert.deepEqual(f.unplaced, []);
    const o1 = f.placed.find((p) => p.name === "Outboard 1")!;
    assert.deepEqual(o1.at, [mounts[0].at[0] - 0.45, mounts[0].at[1] + 0.1, mounts[0].at[2]]);
    assert.deepEqual(f.placed.find((p) => p.name === "Battery")!.at, [0.4, 0.38, 0.5]);
  });

  test(`components (${on(mass)}): one on a mount the boat does not have is left out, by name`, () => {
    const odd: VesselSpec = { ...spec, outboards: 1, components: [{ name: "Kicker", mass: 40, size: [0.4, 1, 0.3], mount: "outboard 2" }] };
    const f = vesselFloat(plan(mass, odd), odd);
    assert.deepEqual(f.unplaced, ["Kicker"]);
    assert.equal(f.weights.length, 0);
  });

  test(`the load (${on(mass)}): plating plus every component, or none at all`, () => {
    const f = vesselFloat(plan(mass), spec);
    const carried = spec.components!.reduce((s, c) => s + c.mass, 0);
    if (!mass) {
      assert.equal(f.load, null);
      assert.deepEqual(f.weights, []);
      return;
    }
    assert.ok(f.load!.displacement * 1000 > carried + 300, `plating on top of ${carried} kg`);
    assert.equal(f.weights.reduce((s, w) => s + w.mass, 0), carried);
    assert.ok(f.load!.lcg < 2, "the motors pull it aft");
  });

  test(`how she sits (${on(mass)}): down by the stern with twin outboards, and drains; or at her design waterline`, () => {
    const f = vesselFloat(plan(mass), spec);
    assert.equal(f.capsizes, false);
    if (!mass) {
      assert.deepEqual(f.attitude, DESIGN);
      assert.equal(f.drains, null);
      return;
    }
    assert.ok(f.attitude.trim < 0, `trim ${f.attitude.trim}`);
    assert.ok(f.drains!.ok, JSON.stringify(f.drains));
  });

  test(`deck items (${on(mass)}): counted with their own mass or their default, only while masses are on`, () => {
    const items = [item(4.5, 0, 180), item(3, 0.5, null), item(2, -0.5, 0)];
    const f = vesselFloat(plan(mass, spec, ...items), spec);
    const deck = f.weights.filter((w) => w.name === "sideboard");
    if (!mass) return assert.deepEqual(deck, []);
    assert.deepEqual(deck.map((w) => w.mass), [180, MASS_DEFAULTS.sideboard], "an entered 0 is weightless and left out");
  });

  test(`moving weight forward (${on(mass)}): brings the bow down, or changes nothing`, () => {
    const aft = vesselFloat(plan(mass, spec, item(1.5, 0, 180)), spec).attitude;
    const fwd = vesselFloat(plan(mass, spec, item(4.5, 0, 180)), spec).attitude;
    if (mass) assert.ok(fwd.trim > aft.trim);
    else assert.deepEqual([aft, fwd], [DESIGN, DESIGN]);
  });

  test(`heavy items to one side (${on(mass)}): heel her that way, or change nothing`, () => {
    const f = vesselFloat(plan(mass, spec, item(3, 0.8, 200)), spec);
    if (mass) assert.ok(f.load!.tcg! > 0 && f.attitude.heel !== 0);
    else assert.equal(f.attitude.heel, 0);
  });

  test(`the 3D scene (${on(mass)}): the plates, a box per component, and the water's up direction`, () => {
    const s = vesselScene(plan(mass), spec);
    for (const c of spec.components!) assert.ok(s.meshes.some((m) => m.name === c.name && m.positions.length === 24 && m.indices.length === 36), c.name);
    const up = s.water!.up;
    assert.ok(Math.abs(Math.hypot(...up) - 1) < 1e-12);
    if (mass) assert.ok(up[0] > 0, "trimmed by the stern, the water's up leans forward in the boat's frame");
    else assert.ok(Math.abs(up[0]) < 1e-12 && Math.abs(up[2]) < 1e-12 && s.water!.point[1] === 0, "level, at the design waterline");
  });
}

test("the example boat with her equipment from the marine library floats as she did with it as boxes in her recipe", () => {
  const { building } = examplePlan("fishing-boat-6.5m");
  const own = EXAMPLE_VESSELS["fishing-boat-6.5m"].spec;
  assert.equal(own.components, undefined, "what she carries is on her plan");
  assert.deepEqual(vesselCheck(building, own), [], "and stands where the placement check has nothing to say");
  (building.settings as { mass?: boolean }).mass = true;
  const [was, is] = [vesselFloat(plan(true), spec), vesselFloat(building, own)];
  assert.deepEqual(is.placed, []);
  // the library's outboards are the makers' 275 kg where the boxes were 230 kg: within a tenth of her weight, a
  // degree of trim and half a degree of heel, and she still drains
  const deg = Math.PI / 180;
  assert.ok(Math.abs(is.load!.displacement / was.load!.displacement - 1) < 0.1, `displacement ${is.load!.displacement} against ${was.load!.displacement}`);
  assert.ok(Math.abs(is.attitude.trim - was.attitude.trim) < 1 * deg, `trim ${is.attitude.trim} against ${was.attitude.trim}`);
  assert.ok(Math.abs(is.attitude.heel - was.attitude.heel) < 0.5 * deg, `heel ${is.attitude.heel} against ${was.attitude.heel}`);
  assert.ok(is.drains!.ok && !is.capsizes, JSON.stringify(is.drains));
});

test("a catamaran floats on both her hulls: upright with an engine in each, heeled with one", () => {
  const engine = (z: number) => ({ name: `Engine ${z}`, mass: 300, size: [1, 0.7, 0.7] as [number, number, number], at: [3, 0.35, z] as [number, number, number] });
  const cat: VesselSpec = { hull: { parametric: { hull: "catamaran", length: 12, beam: 6.7, hullBeam: 1.5, draft: 0.7, freeboard: 0.9 } }, open: { plating: 0.005, sole: 0.15, transom: { height: 0.635, width: 0 } }, components: [engine(-2.6), engine(2.6)] };
  const f = vesselFloat(plan(true, cat), cat);
  assert.deepEqual(f.hull.bodies.map((b) => b.center), [-2.6, 2.6]);
  assert.ok(Math.abs(f.load!.tcg ?? 0) < 1e-4 && Math.abs(f.attitude.heel) < 1e-4 && !f.capsizes, "the same either side, she sits upright");
  assert.ok(f.load!.displacement * 1000 > 600 + 500, "the plating of both hulls on top of her engines");
  assert.equal(f.drains, null, "draining is an open boat's question");
  const one: VesselSpec = { ...cat, components: [engine(2.6)] };
  assert.ok(vesselFloat(plan(true, one), one).attitude.heel > 1e-3, "one engine, and she lists to it");
});

test("deck weights: at the middle of each item, its own mass or its default; weightless ones left out", () => {
  const b = vesselBuilding(spec);
  b.floors[1].furniture.push(item(4.5, 0, 180), item(3, 0.5, null), item(2, -0.5, 0), item(1, 0, null, { type: "stairwell" }));
  const w = deckWeights(b.floors);
  assert.deepEqual(w.map((x) => x.mass), [180, MASS_DEFAULTS.sideboard]);
  assert.deepEqual(w[0].at, [4.5, 0.15 + 0.25, 0]);
  const lifted = deckWeights([{ ...b.floors[1], furniture: [item(1, 0, 20, { mount_y: 0.8 })] }]);
  assert.deepEqual(lifted[0].at, [1, 0.15 + 0.8 + 0.25, 0]);
});

test("how she lies: as her data measures her, else as her load puts her, else level", () => {
  const data = (readings: Record<string, number>) => ({ read: (path: string) => readings[path] ?? null });
  const level = (up: readonly number[]) => Math.abs(up[0]) < 1e-12 && Math.abs(up[1] - 1) < 1e-12 && Math.abs(up[2]) < 1e-12;
  const heavy = item(3, 0.8, 200);
  for (const mass of MODES) {
    const f = vesselFloat(plan(mass, spec, heavy), spec);
    // nothing measured: as her load puts her with masses on, level at her design waterline with them off
    const rest = vesselLie(f, null);
    assert.deepEqual([rest.measured, rest.attitude, rest.expected], [{ heel: null, trim: null }, f.attitude, mass ? f.attitude : null], on(mass));
    assert.deepEqual(rest.from, mass ? { heel: "load", trim: "load" } : { heel: "level", trim: "level" });
    assert.deepEqual(rest.water, vesselScene(plan(mass, spec, heavy), spec).water, "which is the water of her scene");
    assert.equal(level(rest.water.up), !mass);
    // Signal K: roll above nothing is a list to starboard; pitch above nothing is her bow up, so her trim is the other way
    const read = vesselLie(f, data({ "navigation.attitude.roll": 0.2, "navigation.attitude.pitch": 0.05 }));
    assert.deepEqual([read.attitude.heel, read.attitude.trim, read.from], [0.2, -0.05, { heel: "measured", trim: "measured" }]);
    assert.equal(read.attitude.level, f.attitude.level, "how deep she floats is not measured: the water's height is her load's");
    assert.deepEqual(read.water.point, rest.water.point);
    // her starboard side and her stern are down: the water's up leans to port and forward in her frame
    const [ux, uy, uz] = read.water.up;
    assert.ok(Math.abs(Math.hypot(ux, uy, uz) - 1) < 1e-12 && ux > 0 && uz < 0);
    assert.ok(Math.abs(uz / uy + Math.tan(0.2)) < 1e-12 && Math.abs(ux / uy - Math.tan(0.05)) < 1e-12);
    // each of the two by itself: what is not measured stays her load's
    const rolled = vesselLie(f, data({ "navigation.attitude.roll": -0.1 }));
    assert.deepEqual([rolled.attitude.heel, rolled.attitude.trim, rolled.from], [-0.1, f.attitude.trim, { heel: "measured", trim: mass ? "load" : "level" }]);
    const pitched = vesselLie(f, data({ "navigation.attitude.pitch": -0.1 }));
    assert.deepEqual([pitched.attitude.heel, pitched.attitude.trim, pitched.measured], [f.attitude.heel, 0.1, { heel: null, trim: 0.1 }]);
    // she is drawn no further over than 60 degrees
    assert.deepEqual([vesselLie(f, data({ "navigation.attitude.roll": 3 })).attitude.heel, vesselLie(f, data({ "navigation.attitude.roll": -3 })).attitude.heel], [Math.PI / 3, -Math.PI / 3]);
    // with the plan's switch she is drawn upright whatever is read, and what is read is still told
    const upright = vesselLie(f, data({ "navigation.attitude.roll": 0.2 }), true);
    assert.deepEqual([upright.attitude.heel, upright.attitude.trim, upright.from, upright.measured.heel, upright.attitude.level], [0, 0, { heel: "level", trim: "level" }, 0.2, f.attitude.level]);
    assert.ok(level(upright.water.up));
  }
  // the switch is the plan's: off unless its settings say so, and her scene carries it with her float
  const b = plan(true, spec, heavy);
  assert.deepEqual([uprightOn(b), uprightOn(null), vesselScene(b, spec).upright, level(vesselScene(b, spec).water!.up)], [false, false, false, false]);
  (b.settings as { upright?: boolean }).upright = true;
  const scene = vesselScene(b, spec);
  assert.deepEqual([uprightOn(b), scene.upright, level(scene.water!.up), scene.float.attitude.heel !== 0], [true, true, true, true]);
});
