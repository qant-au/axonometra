import assert from "node:assert/strict";
import { test } from "node:test";
import { SHIPD_EXAMPLES } from "../hull/examples.ts";
import { CRUISER_SHAFTS, CRUISER_STERNDRIVES, CRUISER_VEES, LAUNCH_JETS, LAUNCH_PODS, SLOOP_SAILDRIVE, TRAWLER_GEAR } from "../hull/gear-examples.ts";
import { propellerDiscs, saildriveHub, type GearSpec, type ShaftSpec } from "../hull/gear.ts";
import { bottomPoint } from "../hull/parts.ts";
import { examplePlan } from "../plans/examples.ts";
import { noDetails } from "../wizard/details.ts";
import { equippedPlan, proposeEquipment } from "../wizard/equipment.ts";
import { vesselDefaults, vesselPlan } from "../wizard/flow.ts";
import { HULL_TYPES, hullType } from "../wizard/hulls.ts";
import { vesselDraft } from "./draft.ts";
import { gearCheck, planeOf, rudderShares, RULES, tipGap } from "./gear-check.ts";
import { driveKinds, drivesOf, driving, enginesOf, gearWants, propellerReport, proposeGear, undriven, type Drive, type GearWants } from "./gear-fit.ts";
import { vesselShells } from "./shell.ts";
import { vesselOf } from "./spec.ts";

const INCH = 0.0254;
const KINDS: Drive[] = ["shaft", "vee", "sterndrive", "saildrive", "pod", "jet"];
/** A hull type's boat from the wizard with these engines, her gear proposed again with what is asked; her inboards of another power where one is named. */
function boat(hull: string, engine: "inboard" | "outboard", engines: number, wants: GearWants = {}, item?: string) {
  const plan = vesselPlan({ ...vesselDefaults(hull), engine, engines });
  const bare = { ...plan.vessel, gear: undefined };
  const inboards = enginesOf(plan).map((e) => (item ? { ...e, item } : e));
  const gear = proposeGear(bare, inboards, wants);
  return { plan, bare, inboards, gear, spec: { ...bare, gear }, shells: vesselShells(bare) };
}
const near = (a: number, b: number, eps: number, what: string) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} against ${b}`);
const kinds = (gear: GearSpec) => drivesOf(gear).map((d) => d.kind);
const hands = (gear: GearSpec) => drivesOf(gear).map((d) => (d.twin ? "both" : d.propeller ? (d.propeller.hand ?? "right") : "none"));
const mean = (r: { rootChord: number; tipChord: number }) => (r.rootChord + r.tipChord) / 2;
/** Where an engine's crankshaft's line is: 175 of its 545 mm up from its foot. */
const crank = (e: { y: number; height: number }) => e.y + (175 / 545) * e.height;

test("gear fit: on every hull type, with one to four inboards and every kind of drive asked, each inboard has a drive or is named as having none, and the check has nothing to say but of a waterjet's bottom", () => {
  for (const h of HULL_TYPES) {
    for (const engines of [1, 2, 3, 4]) {
      const plan = vesselPlan({ ...vesselDefaults(h.id), engine: "inboard", engines });
      const bare = { ...plan.vessel, gear: undefined };
      const inboards = enginesOf(plan);
      for (const drive of [undefined, ...KINDS]) {
        const what = `${h.id} with ${engines}, asked ${drive ?? "nothing"}`;
        const gear = proposeGear(bare, inboards, drive ? { drive } : {});
        const spec = { ...bare, gear };
        // an inboard has a drive of its own, but one standing ahead of another; one her hull cannot drive from is named
        const drives = drivesOf(gear);
        const turning = driving(spec, inboards).map((e) => e.id);
        assert.ok(drives.every((d) => turning.includes(d.engine!)) && new Set(drives.map((d) => d.engine)).size === drives.length, `${what}: each drive its own engine's`);
        assert.equal(drives.length + undriven(spec, inboards).length, turning.length, `${what}: her drives`);
        // her bottom's rise across an intake is what her hull is, and its maker only recommends it
        assert.deepEqual(gearCheck(spec).filter((f) => f.problem !== "rise"), [], what);
        // what she was asked is read back from her gear, so the settings' next choice gives her the same again; the
        // wizard's plan carries the proposal with nothing asked (wizard/flow.test.ts holds it to the whole check)
        if (!drive) assert.deepEqual(plan.vessel.gear, gear, `${what}: the wizard's`);
        if (!drive || engines === 2) assert.deepEqual(proposeGear(bare, inboards, gearWants(gear)), gear, `${what}: proposed again`);
        assert.equal(gear.fittings?.filter((f) => f.kind === "transducer").length, 1, `${what}: a depth transducer`);
        assert.ok(gear.fittings?.some((f) => f.kind === "discharge"), `${what}: a discharge`);
      }
    }
    // an outboard is its own drive
    const hung = boat(h.id, "outboard", 1);
    assert.deepEqual([kinds(hung.gear), hung.gear.fittings?.filter((f) => f.kind === "transducer").length], [[], 1], h.id);
  }
});

test("gear fit: twin shafts under a planing hull turn outward, a rudder behind each, and a keel deeper than both", () => {
  const { gear, spec, shells, inboards } = boat("planing-cruiser", "inboard", 2);
  const body = shells[0].open.body;
  assert.equal(gear.shafts?.length, 2);
  for (const s of gear.shafts!) {
    assert.ok(s.angle >= 8 && s.angle <= 15 && !s.vee, `the gear's down angle to the most an engine is installed at: ${s.angle}`);
    assert.equal(s.propeller.diameter, 0.406, "a 21 kW engine's 16 in");
    assert.equal(s.diameter, 0.03);
  }
  assert.deepEqual(gear.shafts!.map((s) => [s.hub[2], s.propeller.hand, s.engine]), [[-0.485, "left", inboards[0].id], [0.485, undefined, inboards[1].id]], "each on its engine's line, the port one left-handed");
  // its tips are the fitted share of its diameter from her bottom, to the millimetre its hub is rounded to
  for (const d of propellerDiscs(body, gear)) assert.ok(tipGap(body, d) >= 0.17 * d.diameter - 2e-3 && tipGap(body, d) < 0.17 * d.diameter + 0.03, `tips ${tipGap(body, d)}`);
  assert.equal(gear.rudders?.length, 2);
  // both rudders together: 3.5 % of her lateral plane with her keel, which the check holds to 3 %
  const plane = planeOf(spec, shells, 0);
  const [share] = rudderShares(spec);
  near(share.area, 0.035 * plane, 1e-3, "her rudders' area");
  assert.ok(share.plane === plane && share.area > share.least);
  for (const [i, r] of gear.rudders!.entries()) {
    const s: ShaftSpec = gear.shafts![i];
    near(s.hub[0] - r.root[0], (0.15 + 0.1) * 0.406, 1e-3, "a tenth of the diameter aft of the propeller's boss");
    near(mean(r) * r.span, (0.035 * plane) / 2, 1e-3, "its area");
    near(r.span / mean(r), 1.5, 5e-3, "one and a half times as deep as its mean chord");
    near(r.rootChord / r.tipChord, 1.1 / 0.9, 5e-3, "its taper");
    assert.deepEqual([r.thickness, r.stock], [0.1, 0.17]);
    assert.ok(r.root[1] - r.span >= s.hub[1] - 0.203 - 1e-3, "no deeper than its propeller's lowest tip");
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
  const sizes = (item: string) => {
    const g = boat("planing-cruiser", "inboard", 2, {}, item).gear;
    return [g.shafts![0].propeller.diameter, g.shafts![0].diameter, g.fittings!.find((f) => f.kind === "intake")?.diameter];
  };
  assert.deepEqual(sizes("inboard_21kw"), [0.406, 0.03, 0.041]);
  assert.deepEqual(sizes("inboard_59kw"), [Math.round(19 * INCH * 1000) / 1000, 0.035, 0.052]);
  assert.deepEqual(sizes("inboard_110kw"), [Math.round(21 * INCH * 1000) / 1000, 0.035, 0.074]);
  assert.deepEqual(sizes("inboard_235kw"), [Math.round(23 * INCH * 1000) / 1000, 0.045, 0.074]);
  // a power the library has no class of takes the nearest's
  assert.deepEqual(sizes("inboard_70kw"), sizes("inboard_59kw"));
});

test("gear fit: one propeller is right-handed, two turn outward, and more take their side's hand", () => {
  assert.deepEqual(hands(boat("planing-cruiser", "inboard", 1).gear), ["right"]);
  assert.deepEqual(hands(boat("planing-cruiser", "inboard", 2).gear), ["left", "right"]);
  // no arrangement is published for three or four: the planner's own
  assert.deepEqual(hands(boat("planing-cruiser", "inboard", 3).gear), ["left", "right", "right"]);
  assert.deepEqual(hands(boat("planing-cruiser", "inboard", 4).gear), ["left", "left", "right", "right"]);
  // a catamaran's are one in each hull, on that hull's own centre line: her port hull's is to port of her
  assert.deepEqual(hands(boat("catamaran", "inboard", 2).gear), ["left", "right"]);
  assert.deepEqual(hands(boat("planing-cruiser", "inboard", 2, { drive: "saildrive" }).gear), ["left", "right"]);
  // a pod and a sterndrive carry two that turn against each other, and a waterjet none
  assert.deepEqual(hands(boat("planing-cruiser", "inboard", 2, { drive: "pod" }).gear), ["both", "both"]);
  assert.deepEqual(hands(boat("fishing-boat-6.5m", "inboard", 2, { drive: "sterndrive" }).gear), ["both", "both"]);
  assert.deepEqual(hands(boat("planing-cruiser", "inboard", 2, { drive: "jet" }).gear), ["none", "none"]);
});

test("gear fit: a hull with no line for a shaft from her engine's aft end takes a V-drive's from its forward end", () => {
  const plate = boat("fishing-boat-6.5m", "inboard", 2);
  assert.deepEqual(kinds(plate.gear), ["vee", "vee"]);
  for (const [i, s] of plate.gear.shafts!.entries()) {
    const e = plate.inboards[i];
    // the smallest unit, to 55 kW: its output 147 mm under the crankshaft's line, at 15°
    assert.deepEqual([s.angle, s.vee, s.engine], [15, { drop: 0.147, length: 0.265 }, e.id]);
    const run = (s.angle * Math.PI) / 180;
    near(s.hub[0] + s.length * Math.cos(run), e.x + e.length / 2, 2e-3, "from her engine's forward end");
    near(s.hub[1] + s.length * Math.sin(run), crank(e) - 0.147, 2e-3, "from the unit's output");
  }
  // its propellers are under her, so she has rudders and a keel as a boat on shafts has
  assert.deepEqual([plate.gear.rudders?.length, plate.gear.keels?.length, vesselDraft(plate.spec).deepest], [2, 1, "keel"]);
  assert.deepEqual(gearWants(plate.gear), { drive: "vee" });
  // a larger engine takes the larger unit, and one above the most that takes has no V-drive
  const large = boat("planing-cruiser", "inboard", 2, { drive: "vee" }, "inboard_110kw").gear;
  assert.deepEqual(large.shafts!.map((s) => [s.angle, s.vee]), [[12, { drop: 0.246, length: 0.37 }], [12, { drop: 0.246, length: 0.37 }]]);
  assert.deepEqual(kinds(boat("planing-cruiser", "inboard", 2, { drive: "vee" }, "inboard_450kw").gear), ["shaft", "shaft"]);
});

test("gear fit: a sterndrive, where it is asked for, on a transom in the water", () => {
  const plate = boat("fishing-boat-6.5m", "inboard", 2, { drive: "sterndrive" });
  assert.equal(plate.gear.shafts, undefined);
  assert.deepEqual(plate.gear.legs!.map((l) => [l.at[0], l.at[2], l.drop, l.twin, l.propeller.diameter, l.engine]), [[0, -0.485, 0.544, true, 0.406, plate.inboards[0].id], [0, 0.485, 0.544, true, 0.406, plate.inboards[1].id]]);
  near(plate.gear.legs![0].at[1], crank(plate.inboards[0]), 1e-3, "the leg at her engine's crankshaft");
  // its propellers' end 813 mm aft of her transom
  near(Math.min(...propellerDiscs(plate.shells[0].open.body, plate.gear).map((d) => d.hub[0])) - 0.15 * 0.406, -0.813, 2e-3, "aft of her transom");
  assert.deepEqual([plate.gear.keels, plate.gear.rudders], [undefined, undefined], "a leg aft of her transom is below her by its nature, and steers her");
  assert.equal(vesselDraft(plate.spec).deepest, "propeller");
  assert.deepEqual(gearWants(plate.gear), { drive: "sterndrive" });
  // a sloop's stern is a counter out of the water: asked for one, she has what she would take anyway
  assert.deepEqual(kinds(boat("fin-keel-sloop", "inboard", 1, { drive: "sterndrive" }).gear), ["saildrive"]);
});

test("gear fit: a hull with foils of her own takes a saildrive, and her own keel and rudder serve", () => {
  const sloop = boat("fin-keel-sloop", "inboard", 1);
  const body = sloop.shells[0].open.body;
  const [engine] = sloop.inboards;
  assert.deepEqual(kinds(sloop.gear), ["saildrive"]);
  const drive = sloop.gear.saildrives![0];
  near(drive.x, engine.x - engine.length / 2, 1e-3, "at her engine's aft end");
  // its propeller's shaft 557 mm under the crankshaft's line, as the smaller unit is drawn; its 16 in propeller
  near(saildriveHub(body, drive)![1], crank(engine) - 0.557, 1e-3, "its depth is its maker's");
  near(drive.drop, bottomPoint(body, drive.x, 0)!.point[1] - (crank(engine) - 0.557), 1e-3, "from her bottom");
  assert.deepEqual([drive.off, drive.propeller, drive.engine], [0, { diameter: 0.406, blades: 3 }, engine.id]);
  assert.deepEqual([sloop.gear.rudders, sloop.gear.keels], [undefined, undefined]);
  assert.equal(vesselDraft(sloop.spec).agrees, true, "her keel is still the deepest of her, as she was given");
  // her own rudder is measured as a sailing hull's is, and named by no place in her gear
  const [share] = rudderShares(sloop.spec);
  assert.ok(share.index === -1 && share.area > share.least && Math.abs(share.least - RULES.rudderSail * share.plane) < 1e-12);
  assert.deepEqual(gearCheck(sloop.spec), []);
  // her depth transducer 0.45 m ahead of her keel, on her centre line
  assert.deepEqual(sloop.gear.fittings!.find((f) => f.kind === "transducer")!.where, { x: 5.6 + 0.45, off: 0 });
  // a 59 kW engine takes the larger unit, 611 mm down, with its own class's 19 in; no saildrive is drawn for more
  const larger = boat("fin-keel-sloop", "inboard", 1, {}, "inboard_59kw");
  near(saildriveHub(body, larger.gear.saildrives![0])![1], crank(engine) - 0.611, 1e-3, "the larger unit");
  assert.equal(larger.gear.saildrives![0].propeller.diameter, 0.483);
  assert.deepEqual(propellerReport(larger.spec, larger.inboards), [{ diameter: 0.483, hand: "right", kw: 59, asks: 0.483 }]);
  assert.ok(!kinds(boat("fin-keel-sloop", "inboard", 1, {}, "inboard_110kw").gear).includes("saildrive"));
  // a power boat asked for them has a rudder behind each, as she has no rudder of her own
  const cruiser = boat("planing-cruiser", "inboard", 2, { drive: "saildrive" });
  assert.deepEqual([kinds(cruiser.gear), cruiser.gear.rudders?.length, gearWants(cruiser.gear)], [["saildrive", "saildrive"], 2, { drive: "saildrive" }]);
});

test("gear fit: a deep hull takes a level engine's shaft without a keel; from 12 m a monohull has a sea chest", () => {
  const { gear, spec, shells } = boat("semi-displacement-cruiser", "inboard", 1);
  assert.deepEqual(gear.shafts!.map((s) => [s.angle, s.hub[2]]), [[8, 0]]);
  assert.equal(gear.keels, undefined);
  assert.equal(vesselDraft(spec).agrees, true);
  // her one rudder holds the share, and reaches no deeper than her propeller's lowest tip: wider for it than 1.5 to 1
  const [rudder] = gear.rudders!;
  near(mean(rudder) * rudder.span, 0.035 * planeOf(spec, shells, 0), 1e-3, "its area");
  near(rudder.root[1] - rudder.span, gear.shafts![0].hub[1] - 0.203, 1e-3, "its foot");
  assert.ok(rudder.span / mean(rudder) < 1.5);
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
  const { gear, spec } = boat("catamaran", "inboard", 2, { fins: 2, thrusters: "both" });
  assert.deepEqual(gear.shafts!.map((s) => s.hull ?? 0), [0, 1]);
  assert.deepEqual(gear.rudders!.map((r) => r.hull ?? 0), [0, 1]);
  assert.deepEqual(gear.keels!.map((k) => k.hull ?? 0), [0, 1]);
  // each hull's rudder against that hull's own lateral plane
  assert.deepEqual(rudderShares(spec).map((s) => [s.hull, s.index, s.area > s.least]), [[0, 0, true], [1, 1, true]]);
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
  const area = mean(starboard) * starboard.span;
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

test("gear fit: pods where they are asked for and her bottom takes them, and what she would take anyway where it does not", () => {
  const { gear, spec, inboards } = boat("planing-cruiser", "inboard", 2, { drive: "pod" });
  assert.deepEqual(gear.pods!.map((p) => [p.off, p.drop, p.length, p.twin, p.ahead, p.propeller.diameter]), [[-0.485, 0.45, 0.8, true, true, 0.406], [0.485, 0.45, 0.8, true, true, 0.406]]);
  assert.equal(gear.shafts, undefined);
  assert.equal(gear.rudders, undefined, "a pod steers her");
  // the keel is deeper than the pods, so that it takes the ground first
  assert.equal(vesselDraft(spec).deepest, "keel");
  assert.deepEqual(gearCheck(spec), []);
  assert.deepEqual(gearWants(gear), { drive: "pod" });
  assert.deepEqual(propellerReport(spec, inboards).map((p) => [p.hand, p.kw, p.asks]), [["both", 21, 0.406], ["both", 21, 0.406]]);
  const deep = boat("semi-displacement-cruiser", "inboard", 2, { drive: "pod" }).gear;
  assert.deepEqual([kinds(deep), gearWants(deep)], [["shaft", "shaft"], { drive: "shaft" }]);
});

test("gear fit: waterjets where they are asked for and her transom is in the water: no propeller, no rudder and no keel", () => {
  const { gear, spec, shells, inboards } = boat("planing-cruiser", "inboard", 2, { drive: "jet" });
  const body = shells[0].open.body;
  assert.deepEqual(kinds(gear), ["jet", "jet"]);
  for (const [i, j] of gear.jets!.entries()) {
    // the smallest unit, to 260 kW, by its maker's outline; its mainshaft where the outline puts its coupling above her bottom
    assert.deepEqual([j.coupling, j.intake, j.width, j.aft, j.height, j.impeller, j.engine], [0.4503, 0.762, 0.386, 0.609, 0.44, 0.215, inboards[i].id]);
    assert.equal(j.at[2], inboards[i].z);
    near(j.at[1], bottomPoint(body, j.at[0] + j.coupling, j.at[2])!.point[1] + 0.2212, 1e-3, "its mainshaft's height");
    assert.ok(j.at[1] <= 0, "the water at rest reaches it");
  }
  assert.deepEqual([gear.rudders, gear.keels, propellerReport(spec, inboards)], [undefined, undefined, []]);
  assert.equal(vesselDraft(spec).agrees, true, "nothing of hers reaches below her hull");
  assert.deepEqual(gearCheck(spec), []);
  assert.deepEqual(gearWants(gear), { drive: "jet" });
  // a larger engine takes the unit its power asks, and one above the largest has none
  const impeller = (item: string) => boat("planing-cruiser", "inboard", 2, { drive: "jet" }, item).gear.jets?.[0].impeller;
  assert.deepEqual([impeller("inboard_235kw"), impeller("inboard_300kw"), impeller("inboard_450kw"), impeller("inboard_600kw")], [0.215, 0.27, 0.32, undefined]);
  // a stern out of the water, or one deeper than the unit, has no place for one
  assert.deepEqual(kinds(boat("fin-keel-sloop", "inboard", 1, { drive: "jet" }).gear), ["saildrive"]);
  assert.deepEqual(kinds(boat("semi-displacement-cruiser", "inboard", 1, { drive: "jet" }).gear), ["shaft"]);
});

test("gear fit: each inboard may be asked a drive of its own, and what she then has is read back by engine", () => {
  const { bare, inboards } = boat("planing-cruiser", "inboard", 3);
  const [port, centre, starboard] = inboards.map((e) => e.id);
  // a boost jet between two shafts: a keel would stand ahead of its intake, so she has none, and the check says what that leaves
  const boost = proposeGear(bare, inboards, { drives: { [port]: "shaft", [centre]: "jet", [starboard]: "shaft" } });
  assert.deepEqual(drivesOf(boost).map((d) => [d.kind, d.engine, d.propeller?.hand]), [["shaft", port, "left"], ["shaft", starboard, undefined], ["jet", centre, undefined]]);
  assert.deepEqual([boost.keels, boost.rudders?.length], [undefined, 2]);
  assert.deepEqual(gearCheck({ ...bare, gear: boost }).map((f) => `${f.group} ${f.index} ${f.problem}`), ["shafts 0 keel", "shafts 1 keel", "jets 0 rise"]);
  assert.deepEqual(gearWants(boost), { drives: { [port]: "shaft", [starboard]: "shaft", [centre]: "jet" } });
  assert.deepEqual(proposeGear(bare, inboards, gearWants(boost)), boost);
  // wing jets beside a shaft: her keel is on her centre line, clear of both intakes
  const wings = proposeGear(bare, inboards, { drives: { [port]: "jet", [centre]: "shaft", [starboard]: "jet" } });
  assert.deepEqual([kinds(wings), wings.keels?.length, wings.rudders?.length, hands(wings)], [["shaft", "jet", "jet"], 1, 1, ["right", "none", "none"]]);
  assert.deepEqual(gearCheck({ ...bare, gear: wings }), []);
  // one engine asked, the others take what they would anyway
  assert.deepEqual(kinds(proposeGear(bare, inboards, { drives: { [centre]: "vee" } })), ["shaft", "vee", "shaft"]);
});

test("gear fit: an engine standing ahead of another has no drive of its own, one her hull cannot drive from is named, and only inboards are engines here", () => {
  const plate = boat("fishing-boat-6.5m", "inboard", 4);
  assert.equal(plate.inboards.length, 4);
  assert.deepEqual(drivesOf(plate.gear).map((d) => d.engine), [plate.inboards[0].id, plate.inboards[1].id], "the after two");
  assert.deepEqual(undriven(plate.spec, plate.inboards), []);
  // four abreast in a hull that narrows aft: her outer two have no bottom astern of them for any kind of drive
  const wide = boat("semi-displacement-cruiser", "inboard", 4);
  const ids = wide.inboards.map((e) => e.id);
  assert.deepEqual(driveKinds(wide.spec, wide.inboards), { [ids[1]]: "shaft", [ids[2]]: "shaft" });
  assert.deepEqual(undriven(wide.spec, wide.inboards).map((e) => e.id), [ids[0], ids[3]]);
  for (const drive of KINDS) assert.equal(undriven({ ...wide.bare, gear: proposeGear(wide.bare, wide.inboards, { drives: { [ids[0]]: drive } }) }, wide.inboards)[0].id, ids[0], drive);
  // a recipe whose drives name no engine: each is taken to be the next unnamed engine's
  const twin = boat("planing-cruiser", "inboard", 2);
  const unnamed: GearSpec = { ...twin.gear, shafts: twin.gear.shafts!.map(({ engine: _, ...s }) => s) };
  assert.deepEqual(driveKinds({ ...twin.bare, gear: unnamed }, twin.inboards), { [twin.inboards[0].id]: "shaft", [twin.inboards[1].id]: "shaft" });
  assert.deepEqual(propellerReport({ ...twin.bare, gear: unnamed }, twin.inboards).map((p) => [p.hand, p.kw]), [["left", 21], ["right", 21]]);
  assert.deepEqual(undriven({ ...twin.bare, gear: { ...unnamed, shafts: unnamed.shafts!.slice(1) } }, twin.inboards).map((e) => e.id), [twin.inboards[1].id]);
  const outboards = boat("fishing-boat-6.5m", "outboard", 2);
  assert.deepEqual(enginesOf(outboards.plan), []);
  assert.deepEqual(Object.keys(outboards.gear), ["fittings"]);
  assert.deepEqual(enginesOf(null), []);
});

test("gear fit: the catalogue's hulls with gear and the example cruiser carry what is proposed for them", () => {
  /** A Ship-D example as her hull type's boat, with inboards of this power where the wizard beds them; a catalogue hull has no plan, so her drives name no engine. */
  const proposed = (type: string, example: string, engines: number, kw: number, wants: GearWants) => {
    const t = hullType(type)!;
    const spec = { ...t.recipe(t.measures), hull: { shipd: SHIPD_EXAMPLES.find((e) => e.name === example)!.bodies[0].vector } };
    const details = { ...noDetails(), engines: Array.from({ length: engines }, (_, i) => ({ id: `e${i}`, kind: "inboard" as const, power: kw * 1000 })) };
    const plan = equippedPlan(spec, proposeEquipment(details, spec));
    const gear = proposeGear(plan.vessel, enginesOf(plan), wants);
    assert.deepEqual(gearCheck({ ...plan.vessel, gear }), [], example);
    assert.deepEqual(undriven({ ...plan.vessel, gear }, enginesOf(plan)), [], example);
    const unnamed = <T extends { engine?: string }>(parts: T[] | undefined) => parts?.map(({ engine: _, ...part }) => part);
    const drives = { shafts: unnamed(gear.shafts), pods: unnamed(gear.pods), legs: unnamed(gear.legs), saildrives: unnamed(gear.saildrives), jets: unnamed(gear.jets) };
    return { ...gear, ...Object.fromEntries(Object.entries(drives).filter(([, parts]) => parts)) };
  };
  // a stern tunnel has no place on the trawler, so of the two asked for she has the one in her bow
  assert.deepEqual(proposed("semi-displacement-cruiser", "trawler-14m", 1, 110, { thrusters: "both", fins: 2, sonar: true }), TRAWLER_GEAR);
  assert.equal(TRAWLER_GEAR.thrusters!.length, 1);
  assert.deepEqual(proposed("launch", "police-launch-11m", 2, 235, { drive: "pod" }), LAUNCH_PODS);
  assert.deepEqual(proposed("launch", "police-launch-11m", 2, 235, { drive: "jet" }), LAUNCH_JETS);
  // with her engines as far aft as the wizard beds them the cruiser has no line for a shaft from their aft ends
  assert.deepEqual(proposed("planing-cruiser", "planing-cruiser-12m", 2, 235, { thrusters: "bow" }), CRUISER_VEES);
  assert.deepEqual(kinds(CRUISER_VEES), ["vee", "vee"]);
  assert.deepEqual(proposed("planing-cruiser", "planing-cruiser-12m", 2, 235, { drive: "sterndrive", thrusters: "bow" }), CRUISER_STERNDRIVES);
  assert.deepEqual(proposed("fin-keel-sloop", "sailing-yacht-10m", 1, 21, {}), SLOOP_SAILDRIVE);
  // the example cruiser's engines stand further forward, which is what gives her shafts; her drives name her plan's engines
  const { building } = examplePlan("planing-cruiser-12m");
  const spec = vesselOf(building)!;
  assert.deepEqual(proposeGear({ ...spec, gear: undefined }, enginesOf(building), { thrusters: "bow" }), CRUISER_SHAFTS);
  assert.deepEqual(gearCheck(spec), []);
  assert.deepEqual(gearWants(spec.gear), { drive: "shaft", thrusters: "bow" });
  assert.deepEqual(driveKinds(spec, enginesOf(building)), { furniture_1: "shaft", furniture_2: "shaft" });
});
