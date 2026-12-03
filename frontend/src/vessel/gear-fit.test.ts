import assert from "node:assert/strict";
import { test } from "node:test";
import { SHIPD_EXAMPLES } from "../hull/examples.ts";
import { CRUISER_SHAFTS, CRUISER_STERNDRIVES, LAUNCH_PODS, TRAWLER_GEAR } from "../hull/gear-examples.ts";
import { propellerDiscs } from "../hull/gear.ts";
import { bottomPoint } from "../hull/parts.ts";
import { examplePlan } from "../plans/examples.ts";
import { equippedPlan, proposeEquipment } from "../wizard/equipment.ts";
import { vesselDefaults, vesselPlan } from "../wizard/flow.ts";
import { HULL_TYPES, hullType } from "../wizard/hulls.ts";
import { vesselDraft } from "./draft.ts";
import { gearCheck, RULES, tipGap } from "./gear-check.ts";
import { enginesOf, gearWants, proposeGear, type GearWants } from "./gear-fit.ts";
import { vesselShells } from "./shell.ts";
import { vesselOf } from "./spec.ts";

const INCH = 0.0254;
/** A hull type's boat from the wizard with these engines, her gear proposed again with what is asked. */
function boat(hull: string, engine: "inboard" | "outboard", engines: number, wants: GearWants = {}) {
  const plan = vesselPlan({ ...vesselDefaults(hull), engine, engines });
  const bare = { ...plan.vessel, gear: undefined };
  const gear = proposeGear(bare, enginesOf(plan), wants);
  return { plan, gear, spec: { ...bare, gear }, shells: vesselShells(bare) };
}
const near = (a: number, b: number, eps: number, what: string) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} against ${b}`);

test("gear fit: on every hull type, with one to four inboards and with outboards, a drive for each inboard astern, a depth transducer and a discharge", () => {
  for (const h of HULL_TYPES) {
    for (const [engine, engines] of [["inboard", 1], ["inboard", 2], ["inboard", 3], ["inboard", 4], ["outboard", 1]] as const) {
      // the wizard's plan carries the proposal (wizard/flow.test.ts holds it to the check)
      const plan = vesselPlan({ ...vesselDefaults(h.id), engine, engines });
      const gear = plan.vessel.gear!;
      const what = `${h.id} with ${engines} ${engine}`;
      const drives = (gear.shafts?.length ?? 0) + (gear.pods?.length ?? 0) + (gear.legs?.length ?? 0);
      // an inboard has a propeller of its own, but one standing ahead of another; an outboard is its own
      const inboards = enginesOf(plan);
      const astern = inboards.filter((e) => !inboards.some((o) => o.x < e.x - 1e-6 && Math.abs(o.z - e.z) < e.breadth));
      assert.equal(drives, engine === "inboard" ? astern.length : 0, `${what}: her drives`);
      assert.equal(gear.fittings?.filter((f) => f.kind === "transducer").length, 1, `${what}: a depth transducer`);
      assert.ok(gear.fittings?.some((f) => f.kind === "discharge"), `${what}: a discharge`);
    }
  }
});

test("gear fit: twin shafts under a planing hull, a rudder behind each, and a keel deeper than both", () => {
  const { gear, spec, shells } = boat("planing-cruiser", "inboard", 2);
  const body = shells[0].open.body;
  assert.equal(gear.shafts?.length, 2);
  for (const s of gear.shafts!) {
    assert.ok(s.angle >= 8 && s.angle <= 15, `the gear's down angle to the most an engine is installed at: ${s.angle}`);
    assert.equal(s.propeller.diameter, 0.406, "a 21 kW engine's 16 in");
    assert.equal(s.diameter, 0.03);
  }
  // its tips are the fitted share of its diameter from her bottom, to the millimetre its hub is rounded to
  for (const d of propellerDiscs(body, gear)) assert.ok(tipGap(body, d) >= 0.17 * d.diameter - 2e-3 && tipGap(body, d) < 0.17 * d.diameter + 0.03, `tips ${tipGap(body, d)}`);
  assert.deepEqual(gear.shafts!.map((s) => s.hub[2]), [-0.485, 0.485], "each on its engine's line");
  assert.equal(gear.rudders?.length, 2);
  for (const [i, r] of gear.rudders!.entries()) {
    const s = gear.shafts![i];
    near(s.hub[0] - r.root[0], (0.15 + 0.1) * 0.406, 1e-3, "a tenth of the diameter aft of the propeller's boss");
    near(r.root[1] - r.span, s.hub[1] - 0.203, 2e-3, "down to its propeller's lowest tip");
    // both rudders together: 1.75 % of her length by her hull's draft
    near(((r.rootChord + r.tipChord) / 2) * r.span, (0.0175 * 12 * 0.75) / 2, 2e-3, "its area");
  }
  assert.equal(gear.keels?.length, 1);
  const keel = gear.keels![0];
  const lowest = Math.min(...gear.shafts!.map((s) => s.hub[1] - 0.203 * Math.cos((s.angle * Math.PI) / 180)));
  const foot = keel.root[1] - keel.span;
  assert.ok(foot < lowest - RULES.keel * 0.406 && foot > lowest - RULES.keel * 0.406 - 0.01, `its foot ${foot} under the propellers' ${lowest}`);
  near(keel.rootChord, 0.3 * 12, 1e-9, "its length");
  // her draft is no longer the one she was given, and that is said
  const draft = vesselDraft(spec);
  assert.equal(draft.deepest, "keel");
  near(draft.up, -foot, 1e-3, "her draft as drawn");
  assert.equal(draft.agrees, false);
  // her engines' intakes beside them, outboard, and her discharge aft of both
  const intakes = gear.fittings!.filter((f) => f.kind === "intake");
  assert.deepEqual(intakes.map((f) => [f.diameter, f.name]), [[0.041, "engine"], [0.041, "engine"]]);
  assert.ok(("off" in intakes[0].where ? intakes[0].where.off : 0) < -0.485 && ("off" in intakes[1].where ? intakes[1].where.off : 0) > 0.485);
  const out = gear.fittings!.find((f) => f.kind === "discharge")!;
  assert.ok("y" in out.where && out.where.y === 0.35 && out.where.x < intakes[0].where.x);
  // a cabin boat: round windows in both sides, forward of her machinery, none wider than the largest a hull takes
  assert.ok(gear.windows!.length >= 8 && gear.windows!.every((w) => w.round && w.width <= 0.3 && w.x > 3.3 && w.y - w.width / 2 >= RULES.windowWater));
});

test("gear fit: a propeller and a shaft of the size its engine's power asks", () => {
  const { plan } = boat("planing-cruiser", "inboard", 2);
  const bare = { ...plan.vessel, gear: undefined };
  const as = (item: string) => proposeGear(bare, enginesOf(plan).map((e) => ({ ...e, item })));
  const sizes = (item: string) => {
    const g = as(item);
    const drive = g.shafts?.[0] ?? g.legs![0];
    return [drive.propeller.diameter, g.shafts?.[0]?.diameter ?? null, g.fittings!.find((f) => f.kind === "intake")?.diameter];
  };
  assert.deepEqual(sizes("inboard_21kw"), [0.406, 0.03, 0.041]);
  assert.deepEqual(sizes("inboard_59kw"), [Math.round(19 * INCH * 1000) / 1000, 0.035, 0.052]);
  assert.deepEqual(sizes("inboard_110kw"), [Math.round(21 * INCH * 1000) / 1000, 0.035, 0.074]);
  assert.deepEqual(sizes("inboard_235kw"), [Math.round(23 * INCH * 1000) / 1000, 0.045, 0.074]);
  // a power the library has no class of takes the nearest's
  assert.deepEqual(sizes("inboard_70kw"), sizes("inboard_59kw"));
});

test("gear fit: a hull with no line for a shaft takes legs: a sterndrive on a transom in the water, else one down through her bottom", () => {
  const plate = boat("fishing-boat-6.5m", "inboard", 2);
  assert.equal(plate.gear.shafts, undefined);
  assert.deepEqual(plate.gear.legs!.map((l) => [l.at[0], l.at[2], l.drop, l.twin, l.propeller.diameter]), [[0, -0.485, 0.544, true, 0.406], [0, 0.485, 0.544, true, 0.406]]);
  // at her engine's crankshaft: 175 of its 545 mm up from its foot
  const engine = enginesOf(plate.plan)[0];
  near(plate.gear.legs![0].at[1], engine.y + (175 / 545) * engine.height, 1e-3, "the leg's height");
  // its propellers' end 813 mm aft of her transom
  near(Math.min(...propellerDiscs(plate.shells[0].open.body, plate.gear).map((d) => d.hub[0])) - 0.15 * 0.406, -0.813, 2e-3, "aft of her transom");
  assert.equal(plate.gear.keels, undefined, "a leg aft of her transom is below her by its nature");
  assert.equal(vesselDraft(plate.spec).deepest, "propeller");

  // a sloop's stern is a counter out of the water: her leg is through her bottom at her engine, and her own keel and rudder serve
  const sloop = boat("fin-keel-sloop", "inboard", 1);
  const leg = sloop.gear.legs![0];
  const aft = enginesOf(sloop.plan)[0];
  near(leg.at[0], aft.x - aft.length / 2, 1e-3, "at her engine's aft end");
  near(leg.at[1], bottomPoint(sloop.shells[0].open.body, leg.at[0], 0)!.point[1], 1e-3, "on her bottom");
  assert.ok(!leg.twin && leg.drop >= (0.5 + 0.17) * 0.406 - 1e-3);
  assert.equal(sloop.gear.rudders, undefined);
  assert.equal(sloop.gear.keels, undefined);
  assert.equal(vesselDraft(sloop.spec).agrees, true, "her keel is still the deepest of her, as she was given");
  // her depth transducer 0.45 m ahead of her keel, on her centre line
  const depth = sloop.gear.fittings!.find((f) => f.kind === "transducer")!;
  assert.deepEqual(depth.where, { x: 5.6 + 0.45, off: 0 });
});

test("gear fit: a deep hull takes a level engine's shaft without a keel; from 12 m a monohull has a sea chest", () => {
  const { gear, spec, shells } = boat("semi-displacement-cruiser", "inboard", 1);
  assert.deepEqual(gear.shafts!.map((s) => [s.angle, s.hub[2]]), [[8, 0]]);
  assert.equal(gear.keels, undefined);
  assert.equal(vesselDraft(spec).agrees, true);
  assert.equal(gear.fittings!.filter((f) => f.kind === "intake").length, 0, "her engine draws from the chest");
  const chest = gear.seaChests![0];
  const body = shells[0].open.body;
  const under = Math.max(...[-1, 1].flatMap((i) => [-1, 1].map((j) => bottomPoint(body, chest.x + (i * chest.length) / 2, (j * chest.width) / 2)!.point[1])));
  near(under + chest.height, 0.1, 1e-3, "its top above her waterline");
  assert.ok(chest.off === 0 && chest.x > enginesOf(boat("semi-displacement-cruiser", "inboard", 1).plan)[0].x);
  // amidships where she has no keel, off her centre line to where its flange is not the deepest of her
  const depth = gear.fittings!.find((f) => f.kind === "transducer")!;
  assert.ok("off" in depth.where && depth.where.x === 7 && depth.where.off > 0 && depth.where.off <= 4 * 0.084);
  // a shorter one has an intake beside each engine and no chest
  const launch = boat("launch", "inboard", 2).gear;
  assert.equal(launch.seaChests, undefined);
  assert.equal(launch.fittings!.filter((f) => f.kind === "intake").length, 2);
});

test("gear fit: a catamaran has a propeller, a rudder and a keel under each hull, and neither fins nor thrusters", () => {
  const { gear } = boat("catamaran", "inboard", 2, { fins: 2, thrusters: "both" });
  assert.deepEqual(gear.shafts!.map((s) => s.hull ?? 0), [0, 1]);
  assert.deepEqual(gear.rudders!.map((r) => r.hull ?? 0), [0, 1]);
  assert.deepEqual(gear.keels!.map((k) => k.hull ?? 0), [0, 1]);
  assert.deepEqual(gear.fittings!.filter((f) => f.kind === "discharge").map((f) => [f.hull ?? 0, "side" in f.where && f.where.side]), [[0, -1], [1, 1]], "a discharge in each hull's outer side");
  assert.equal(gear.fins, undefined);
  assert.equal(gear.thrusters, undefined);
  assert.equal(gear.windows, undefined, "her sole is above the water: no cabin in her hulls");
});

test("gear fit: thrusters, fins and a sonar where they are asked for and she has a place for them", () => {
  const wants: GearWants = { thrusters: "both", fins: 2, sonar: true };
  const { gear, spec, shells } = boat("semi-displacement-cruiser", "inboard", 1, wants);
  assert.deepEqual(gearCheck(spec), []);
  assert.deepEqual(gearWants(gear), { drive: "shaft", ...wants });
  // 14 m: a 185 mm bore; the bow's as far forward as she is two bores wide at its depth
  assert.deepEqual(gear.thrusters!.map((t) => t.diameter), [0.185, 0.185]);
  assert.ok(gear.thrusters![0].x > 12 && gear.thrusters![1].x < 3.5 && gear.thrusters!.every((t) => -t.y >= 0.185));
  // a pair of fins just aft of amidships, of the area her length's model carries, turning 45° either way
  assert.equal(gear.fins!.length, 2);
  const [port, starboard] = gear.fins!;
  assert.deepEqual([port.root[0], port.root[1], -port.root[2], -port.direction!], [starboard.root[0], starboard.root[1], starboard.root[2], starboard.direction!]);
  const area = ((starboard.rootChord + starboard.tipChord) / 2) * starboard.span;
  assert.ok(area >= 0.28 - 2e-3 && area <= 0.56 + 2e-3 && starboard.travel === 45 && starboard.root[0] === 7, `a fin of ${area} m²`);
  // the sonar a third of her length from her bow, the depth transducer 2.5 m aft of it
  const depth = gear.fittings!.find((f) => f.kind === "transducer")!;
  near(gear.sonars![0].x, 14 * (2 / 3), 1e-3, "the sonar");
  near(gear.sonars![0].x - depth.where.x, 2.5, 1e-3, "off the other sounder");
  assert.equal(vesselDraft(spec).down > vesselDraft(spec).up, true, "her draft with the sonar down is said too");
  assert.ok(shells.length === 1);
  // four fins at the ends of her middle quarter; on a boat shorter than any model's, none
  const four = boat("semi-displacement-cruiser", "inboard", 1, { fins: 4 }).gear.fins!;
  assert.equal(four.length, 4);
  assert.ok(four[0].root[0] === 8.75 && four[2].root[0] - four[2].rootChord < 5.25 + 0.2 && four[2].root[0] > 5.25);
  assert.equal(boat("fishing-boat-6.5m", "inboard", 2, { fins: 2 }).gear.fins, undefined);
  assert.deepEqual(gearWants(undefined), {});
});

test("gear fit: pods where they are asked for and her bottom takes them, legs where it does not", () => {
  const { gear, spec } = boat("planing-cruiser", "inboard", 2, { drive: "pod" });
  assert.deepEqual(gear.pods!.map((p) => [p.off, p.drop, p.length, p.twin, p.ahead, p.propeller.diameter]), [[-0.485, 0.45, 0.8, true, true, 0.406], [0.485, 0.45, 0.8, true, true, 0.406]]);
  assert.equal(gear.shafts, undefined);
  assert.equal(gear.rudders, undefined, "a pod steers her");
  // the keel is deeper than the pods, so that it takes the ground first
  assert.equal(vesselDraft(spec).deepest, "keel");
  assert.deepEqual(gearCheck(spec), []);
  assert.equal(gearWants(gear).drive, "pod");
  const deep = boat("semi-displacement-cruiser", "inboard", 2, { drive: "pod" }).gear;
  assert.ok(!deep.pods && deep.legs?.length === 2);
  assert.equal(boat("planing-cruiser", "inboard", 2, { drive: "leg" }).gear.legs?.length, 2);
});

test("gear fit: an engine standing ahead of another has no propeller of its own, and only inboards are engines here", () => {
  const { plan, gear } = boat("fishing-boat-6.5m", "inboard", 4);
  assert.equal(enginesOf(plan).length, 4);
  assert.equal(gear.legs!.length, 2);
  const outboards = boat("fishing-boat-6.5m", "outboard", 2);
  assert.deepEqual(enginesOf(outboards.plan), []);
  assert.deepEqual(Object.keys(outboards.gear), ["fittings"]);
  assert.deepEqual(enginesOf(null), []);
});

test("gear fit: the catalogue's hulls with gear and the example cruiser carry what is proposed for them", () => {
  /** A Ship-D example as her hull type's boat, with inboards of this power where the wizard beds them. */
  const proposed = (type: string, example: string, engines: number, kw: number, wants: GearWants) => {
    const t = hullType(type)!;
    const spec = { ...t.recipe(t.measures), hull: { shipd: SHIPD_EXAMPLES.find((e) => e.name === example)!.bodies[0].vector } };
    const details = { tanks: [], batteries: [], engines: Array.from({ length: engines }, (_, i) => ({ id: `e${i}`, kind: "inboard" as const, power: kw * 1000 })) };
    const plan = equippedPlan(spec, proposeEquipment(details, spec));
    const gear = proposeGear(plan.vessel, enginesOf(plan), wants);
    assert.deepEqual(gearCheck({ ...plan.vessel, gear }), [], example);
    return gear;
  };
  // a stern tunnel has no place on the trawler, so of the two asked for she has the one in her bow
  assert.deepEqual(proposed("semi-displacement-cruiser", "trawler-14m", 1, 110, { thrusters: "both", fins: 2, sonar: true }), TRAWLER_GEAR);
  assert.equal(TRAWLER_GEAR.thrusters!.length, 1);
  assert.deepEqual(proposed("launch", "police-launch-11m", 2, 235, { drive: "pod" }), LAUNCH_PODS);
  assert.deepEqual(proposed("planing-cruiser", "planing-cruiser-12m", 2, 235, { thrusters: "bow" }), CRUISER_STERNDRIVES);
  // the example cruiser's engines stand further forward than the wizard beds them, which is what gives her shafts
  const { building } = examplePlan("planing-cruiser-12m");
  const spec = vesselOf(building)!;
  assert.deepEqual(proposeGear({ ...spec, gear: undefined }, enginesOf(building), { thrusters: "bow" }), CRUISER_SHAFTS);
  assert.deepEqual(gearCheck(spec), []);
  assert.deepEqual(gearWants(spec.gear), { drive: "shaft", thrusters: "bow" });
});
