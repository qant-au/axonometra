import assert from "node:assert/strict";
import { test } from "node:test";
import { bodyRange, halfAt, sheerAt } from "../hull/sections.ts";
import { EXAMPLE_VESSELS } from "../plans/examples.ts";
import type { Furniture } from "../model.ts";
import { bedHeight, boxOf, clash, footprint, insideHull, shellOf, vesselCheck, type Box, type Finding } from "./check.ts";
import { MARINE } from "./components.ts";
import { vesselBuilding } from "./plan.ts";
import { vesselMounts, vesselShells } from "./shell.ts";
import { vesselDefaults, vesselPlan } from "../wizard/flow.ts";
import type { VesselSpec } from "./spec.ts";

const spec = EXAMPLE_VESSELS["fishing-boat-6.5m"].spec;
const cat: VesselSpec = { hull: { parametric: { hull: "catamaran", length: 12, beam: 6.7, hullBeam: 1.5, draft: 0.7, freeboard: 0.9 } }, open: { plating: 0.005, sole: 0.15, transom: { height: 0.635, width: 0 } } };
const [shell] = vesselShells(spec);
const box = (over: Partial<Box> = {}): Box => ({ x: 3, z: 0, w: 1.2, d: 0.5, rotation: 0, y: 0, h: 0.25, ...over });
/** A box at the height that beds it. */
const bedded = (over: Partial<Box> = {}): Box => {
  const b = box(over);
  return { ...b, y: bedHeight(shell, b)! };
};

test("check: a box's footprint is its corners, the middles of its sides and its middle, turned with it", () => {
  const near = (a: [number, number][], b: number[][]) => assert.deepEqual(a.map((p) => p.map((v) => Math.round(v * 1000) / 1000)), b);
  near(footprint(box()), [[2.4, -0.25], [2.4, 0], [2.4, 0.25], [3, -0.25], [3, 0], [3, 0.25], [3.6, -0.25], [3.6, 0], [3.6, 0.25]]);
  // a quarter turn: its length lies across the boat
  near(footprint(box({ rotation: 90 })).filter((_, i) => i % 2 === 0 && i !== 4), [[3.25, -0.6], [2.75, -0.6], [3.25, 0.6], [2.75, 0.6]]);
});

test("check: a box bedded on her bottom is inside her plating, and lower it is through it", () => {
  const b = bedded();
  assert.ok(b.y < 0 && b.y > -0.5, `bedded ${b.y} m from the waterline`);
  assert.ok(insideHull(shell, b));
  assert.ok(!insideHull(shell, { ...b, y: b.y - 0.02 }), "2 cm lower its corners are through the bottom");
  assert.ok(insideHull(shell, { ...b, y: b.y + 0.1 }), "higher is inside too");
  // the bed is where her bottom is as wide as the box: a wider box beds higher on a V bottom
  assert.ok(bedded({ d: 1.2 }).y > b.y + 0.02);
  // the hull is measured at the box's own heights: the plating is where the box's corners are
  const inner = shell.open.inner;
  for (const [x, z] of footprint(b)) assert.ok(Math.abs(z) <= (halfAt(inner, x, b.y) ?? 0) + 1e-6, `inside at ${x}, ${z}`);
});

test("check: a box through her side, past her ends or wider than she is has no place", () => {
  const b = bedded();
  const half = halfAt(shell.open.inner, 3, b.y + b.h)!;
  assert.ok(!insideHull(shell, { ...b, z: half }), "its middle on the plating: half of it outside");
  assert.ok(insideHull(shell, { ...b, y: 0.2, z: halfAt(shell.open.inner, 3.6, 0.2)! - 0.25 - 1e-3 }), "against the side, inside it");
  const [aft, fore] = bodyRange(shell.open.inner);
  assert.ok(!insideHull(shell, { ...b, x: aft - 0.3, y: 0.3 }), "aft of the transom");
  assert.ok(!insideHull(shell, { ...b, x: fore, y: 0.3 }), "past the stem");
  assert.equal(bedHeight(shell, box({ d: 5 })), null, "she is never 5 m wide");
  assert.equal(bedHeight(shell, box({ x: aft - 0.3 })), null, "no bottom aft of the transom");
  // above the sheer there is no plating: the box is held to her breadth at the sheer
  const sheer = sheerAt(shell.open.inner, 3)!;
  assert.ok(insideHull(shell, box({ y: sheer + 0.1, w: 0.4, d: 0.4 })));
  assert.ok(!insideHull(shell, box({ y: sheer + 0.1, w: 0.4, d: 0.4, z: halfAt(shell.open.inner, 3, sheer)! })));
});

test("check: a box turned a quarter is measured as it lies", () => {
  const along = bedded({ w: 1.6, d: 0.4 });
  const across = bedded({ w: 1.6, d: 0.4, rotation: 90 });
  assert.ok(across.y > along.y + 0.02, "1.6 m across the boat beds higher than 0.4 m across");
  assert.ok(insideHull(shell, across) && !insideHull(shell, { ...across, y: along.y }), "at the lower bed its ends are through the bottom");
  // the same box turned a half turn takes the same place
  assert.ok(Math.abs(bedded({ w: 1.6, d: 0.4, rotation: 180 }).y - along.y) < 1e-9);
});

test("check: on a catamaran a box stands in the hull it is nearest, and between her hulls it is outside both", () => {
  const shells = vesselShells(cat);
  const starboard = shellOf(shells, box({ z: 2.5 }));
  assert.equal(starboard.center, 2.6);
  assert.equal(shellOf(shells, box({ z: -1 })).center, -2.6);
  const b = box({ x: 5, z: 2.6, w: 0.8, d: 0.4 });
  const y = bedHeight(starboard, b)!;
  assert.ok(insideHull(starboard, { ...b, y }), "bedded in her starboard hull");
  assert.ok(!insideHull(shellOf(shells, { ...b, z: 0.5 }), { ...b, y, z: 0.5 }), "between the hulls");
});

test("check: two boxes clash when they take some of the same space", () => {
  const a = box();
  assert.ok(clash(a, box({ x: 3.5, z: 0.2 })), "overlapping");
  assert.ok(clash(a, box({ w: 0.2, d: 0.2, h: 0.1, y: 0.05 })), "one inside the other");
  assert.ok(!clash(a, box({ y: 0.25 })), "one standing on the other");
  assert.ok(!clash(a, box({ x: 4.2 })), "end to end, touching");
  assert.ok(!clash(a, box({ z: 0.5 })), "side by side, touching");
  // turned boxes are measured as they lie: the boxes round them overlap, they do not
  const turned = box({ x: 4, z: 0.75, w: 1, d: 0.2, rotation: 45 });
  assert.ok(!clash(a, turned));
  assert.ok(clash(a, { ...turned, x: 3.6, z: 0.4 }));
  assert.ok(clash(box({ rotation: 90 }), box({ z: 0.5 })), "a quarter turn brings it across the one beside it");
});

// ——— the check of a plan ———

type Put = Partial<Furniture> & { id: string; type: string; on?: "deck_bilge" | "deck_sole" };
const SIZES: Record<string, [number, number, number]> = {
  fuel_tank_diesel: [1, 0.5, 0.2],
  fresh_water_tank: [1, 0.5, 0.2],
  battery_agm_105ah: [0.328, 0.171, 0.236],
  inboard_21kw: [0.715, 0.485, 0.545],
  outboard_147kw: [0.9, 0.572, 1.833],
  gyro_3000nms: [0.68, 0.688, 0.587],
  gyro_6000nms: [0.764, 0.755, 0.621],
  anchor_10kg: [0.724, 0.365, 0.307],
};
/** The example boat's plan with these items on it: a marine item by its id, at the size it comes from the library. */
function plan(items: Put[], of: VesselSpec = spec) {
  const b = vesselBuilding(of);
  for (const { on = "deck_bilge", ...it } of items) {
    const [w, d, h] = SIZES[it.type] ?? [1, 1, 1];
    const type = it.type in SIZES ? MARINE + it.type : it.type;
    b.floors.find((f) => f.id === on)!.furniture.push({ x: 2, z: 0, rotation: 0, w, d, h, variant: null, ...it, type } as Furniture);
  }
  return b;
}
const check = (items: Put[], of: VesselSpec = spec) => vesselCheck(plan(items, of), of);
/** The plan's items with each finding's fix applied. */
const fixed = (items: Put[], findings: Finding[]): Put[] => items.map((it) => ({ ...it, ...findings.find((f) => f.item === it.id)?.fix }));

test("check: a plan with nothing of the marine library's on it has nothing to report", () => {
  assert.deepEqual(check([]), []);
  // a sofa through her side is upstream's furniture: not looked at
  assert.deepEqual(check([{ id: "s", type: "sofa", on: "deck_sole", z: 3 }]), []);
  assert.deepEqual(vesselCheck(null, spec), []);
});

test("check: a tank on the bilge level is through her bottom until it is bedded, and the fix beds it", () => {
  const tank: Put = { id: "t", type: "fuel_tank_diesel" };
  const found = check([tank]);
  assert.equal(found.length, 1);
  assert.deepEqual({ ...found[0], fix: undefined }, { floor: "deck_bilge", item: "t", problem: "hull", fix: undefined });
  const lift = found[0].fix!.mount_y!;
  assert.deepEqual(Object.keys(found[0].fix!), ["mount_y"]);
  assert.ok(lift > 0.05 && lift < 0.15, `lifted ${lift} m off the level`);
  assert.equal(lift, Math.round(lift * 1000) / 1000, "to the millimetre");
  assert.deepEqual(check(fixed([tank], found)), []);
  // a millimetre lower it is through her bottom again: the fix is the lowest it can stand
  assert.equal(check([{ ...tank, mount_y: lift - 0.002 }])[0]?.problem, "hull");
  // turned a quarter it beds higher, and is fixed as it lies
  const across = check([{ ...tank, rotation: 90 }]);
  assert.ok(across[0].fix!.mount_y! > lift + 0.02);
  assert.deepEqual(check(fixed([{ ...tank, rotation: 90 }], across)), []);
});

test("check: under the sole an item ends under its plate, and an engine on its bed may stand up through it", () => {
  const { sole, spec: open } = shell.open;
  const bilge = vesselBuilding(spec).floors[0].elevation;
  // a tank lifted until its top is in the sole's plate
  const high: Put = { id: "t", type: "fuel_tank_diesel", mount_y: Math.round((sole.y - 0.1 - bilge) * 1000) / 1000 };
  const found = check([high]);
  assert.deepEqual(found.map((f) => [f.item, f.problem]), [["t", "sole"]]);
  assert.deepEqual(check(fixed([high], found)), [], "bedded, it is under the plate");
  // its top just under the plate is in order
  assert.deepEqual(check([{ ...high, mount_y: Math.round((sole.y - open.plating - 0.2 - bilge) * 1000) / 1000 }]), []);
  // aft of the sole there is no plate over it: the same height is in order there
  const aft: Put = { id: "a", type: "battery_agm_105ah", x: sole.from - 0.3, mount_y: 0.4 };
  const y = bilge + aft.mount_y!;
  assert.ok(y < sole.y && y + 0.236 > sole.y, "it stands through the sole's height");
  assert.deepEqual(check([aft]), []);
  assert.deepEqual(check([{ ...aft, x: sole.from + 0.3 }]).map((f) => f.problem), ["sole"]);
  // an inboard on its bed stands 0.4 m above the sole, under its box
  const engine: Put = { id: "e", type: "inboard_21kw" };
  const bedded = fixed([engine], check([engine]));
  assert.ok(boxOf({ elevation: bilge }, { ...(plan(bedded).floors[0].furniture[0] as Furniture) }).y + 0.545 > sole.y + 0.1);
  assert.deepEqual(check(bedded), []);
});

test("check: an item on the sole is held inside her plating too, and is not fixed by sinking it through its level", () => {
  assert.deepEqual(check([{ id: "b", type: "battery_agm_105ah", on: "deck_sole", z: 0.5 }]), []);
  // through her side: nothing beds it there
  assert.deepEqual(check([{ id: "b", type: "battery_agm_105ah", on: "deck_sole", z: 1.4 }]), [{ floor: "deck_sole", item: "b", problem: "hull" }]);
  // forward, where her bottom rises through the sole's height: lifted, it stands on her bottom
  const forward: Put = { id: "t", type: "fresh_water_tank", on: "deck_sole", x: 5.3 };
  const found = check([forward]);
  assert.equal(found[0].problem, "hull");
  assert.ok(found[0].fix!.mount_y! > 0);
  assert.deepEqual(check(fixed([forward], found)), []);
  // an anchor on its roller reaches past the stem: its middle is what is held
  const [, fore] = bodyRange(shell.open.inner);
  const sheer = sheerAt(shell.open.inner, fore - 0.3)!;
  const anchor: Put = { id: "a", type: "anchor_10kg", on: "deck_sole", x: fore - 0.2, mount_y: Math.round((sheer - 0.15) * 1000) / 1000 };
  assert.deepEqual(check([anchor]), []);
  assert.deepEqual(check([{ ...anchor, x: fore + 0.2 }]).map((f) => f.problem), ["hull"]);
  // the same box as a tank is through her bow
  assert.deepEqual(check([{ ...anchor, type: "fresh_water_tank", w: 0.724, d: 0.365, h: 0.307 }]).map((f) => f.problem), ["hull"]);
});

test("check: two items that take some of the same space are named once, the later against the earlier", () => {
  const a: Put = { id: "a", type: "fuel_tank_diesel", x: 2 };
  const b: Put = { id: "b", type: "fresh_water_tank", x: 2.6 };
  const bedded = fixed([a, b], check([a, b]));
  assert.deepEqual(check(bedded), [{ floor: "deck_bilge", item: "b", problem: "clash", other: "a" }]);
  const apart = [a, { ...b, x: 3.05 }];
  assert.deepEqual(check(fixed(apart, check(apart))), [], "end to end");
  // what an item stands on counts: a battery under a tank that is carried above her bottom is in its bearers
  const lifted: Put = { ...bedded[0], mount_y: bedded[0].mount_y! + 0.2 };
  const under = fixed([{ id: "c", type: "battery_agm_105ah", x: 2 }], check([{ id: "c", type: "battery_agm_105ah", x: 2 }]));
  assert.ok(under[0].mount_y! + 0.236 < lifted.mount_y!, "the battery's top is under the tank's base");
  assert.deepEqual(check([lifted, under[0]]), [{ floor: "deck_bilge", item: "c", problem: "clash", other: "a" }]);
  // across levels too: an engine standing up through the sole, and a battery on the sole over it
  const engine = fixed([{ id: "e", type: "inboard_21kw" }], check([{ id: "e", type: "inboard_21kw" }]));
  assert.deepEqual(check([engine[0], { id: "c", type: "battery_agm_105ah", on: "deck_sole", x: 2 }]).map((f) => [f.item, f.problem, f.other]), [["c", "clash", "e"]]);
});

test("check: an outboard outside the hull hangs on a transom mount, and inside her it is an item like any other", () => {
  const mounts = vesselMounts({ ...spec, outboards: 2 });
  const loose: Put[] = [
    { id: "p", type: "outboard_147kw", on: "deck_sole", x: -0.8, z: -0.5, rotation: 12 },
    { id: "s", type: "outboard_147kw", on: "deck_sole", x: -0.9, z: 0.7 },
  ];
  const found = check(loose);
  assert.deepEqual(found.map((f) => [f.item, f.problem]), [["p", "mount"], ["s", "mount"]]);
  // from port to starboard, each facing forward, on the mount as its maker draws it: the transom's face 0.72 m from the
  // cowl's aft face, and the bracket's seat 0.763 m under the cowl's top
  const [w, , h] = SIZES.outboard_147kw;
  assert.deepEqual(found.map((f) => [f.fix!.z, f.fix!.rotation]), mounts.map((m) => [m.at[2], 0]));
  for (const f of found) assert.ok(Math.abs(f.fix!.x! - w / 2 + 0.71973 - mounts[0].at[0]) < 1e-3, "the transom's face where the drawing has it");
  const hung = fixed(loose, found);
  assert.deepEqual(check(hung), [], "on their mounts, 0.66 m apart, they are not held against each other");
  const base = 0.15 + hung[0].mount_y!;
  assert.ok(Math.abs(base + h - 0.763 - mounts[0].at[1]) < 1e-3, "the seat at the mount's height");
  assert.ok(base < mounts[0].at[1] - 1, "the leg hangs a metre below the mount");
  // moved a centimetre off it, it hangs on nothing
  assert.deepEqual(check([{ ...hung[0], z: hung[0].z! + 0.01 }, hung[1]]).map((f) => f.item), ["p"]);
  // the transom takes three: a fourth has no mount, and nothing fixes that
  const four = check([...hung, { id: "c", type: "outboard_147kw", on: "deck_sole", x: -0.8, z: 0 }, { id: "d", type: "outboard_147kw", on: "deck_sole", x: -0.8, z: 2 }]);
  assert.deepEqual(four.filter((f) => !f.fix).map((f) => [f.item, f.problem]), [["d", "mount"]]);
  assert.equal(four.filter((f) => f.fix).length, 3, "the other three are shared out again over three mounts");
  // standing on the sole it is inside her, and checked like anything else
  const stowed: Put = { id: "o", type: "outboard_147kw", on: "deck_sole", x: 2.5 };
  assert.deepEqual(check([stowed]), []);
  assert.deepEqual(check([stowed, { id: "b", type: "battery_agm_105ah", on: "deck_sole", x: 2.5 }]).map((f) => f.problem), ["clash"]);
});

test("check: on a catamaran each item is held to the hull it stands in", () => {
  const bilge = vesselBuilding(cat).floors[0];
  const tanks: Put[] = [
    { id: "p", type: "fuel_tank_diesel", x: 5, z: -2.6 },
    { id: "s", type: "fuel_tank_diesel", x: 5, z: 2.6 },
    { id: "m", type: "fuel_tank_diesel", x: 5, z: 0 },
  ];
  const found = check(tanks, cat);
  assert.deepEqual(found.map((f) => [f.item, f.problem, f.fix !== undefined]), [["p", "hull", true], ["s", "hull", true], ["m", "hull", false]]);
  assert.equal(found[0].fix!.mount_y, found[1].fix!.mount_y, "her hulls are the same");
  assert.ok(bilge.elevation + found[0].fix!.mount_y! < 0);
  assert.deepEqual(check(fixed(tanks.slice(0, 2), found), cat), []);
});

test("check: her gyros alone are given boats no lighter than she is", () => {
  // a 12 m planing cruiser displaces some 16 t at her drawn waterline
  const of = vesselPlan(vesselDefaults("planing-cruiser")).vessel;
  const bedded = (items: Put[]) => fixed(items, check(items, of));
  const one: Put = { id: "a", type: "gyro_3000nms", x: 5 };
  const found = check(bedded([one]), of);
  assert.deepEqual(found.map((f) => [f.item, f.problem, f.rated]), [["a", "small", 9.5]], "10.5 short tons");
  assert.ok(found[0].displaced! > 15 && found[0].displaced! < 18 && found[0].displaced === Math.round(found[0].displaced! * 10) / 10, `she displaces ${found[0].displaced} t`);
  // two of them together are given 19 t, and one of the next size 21.8 t
  assert.deepEqual(check(bedded([one, { id: "b", type: "gyro_3000nms", x: 6.5 }]), of), []);
  assert.deepEqual(check(bedded([{ id: "a", type: "gyro_6000nms", x: 5 }]), of), []);
  // with fins beside it a gyro is not alone, and is not held to her whole weight
  const fin = { root: [6, -0.6, 1.2] as [number, number, number], rootChord: 0.6, tipChord: 0.5, span: 0.4, direction: 60, travel: 45 };
  assert.deepEqual(vesselCheck(plan(bedded([one]), of), { ...of, gear: { ...of.gear, fins: [fin] } }), []);
  // the example boat is far lighter than the smallest is given
  assert.deepEqual(check(fixed([one], check([one]))), []);
});
