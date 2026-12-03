import assert from "node:assert/strict";
import { test } from "node:test";
import { fittingGeometry, gearParts, jetDeadrise, jetGeometry, legGeometry, podGeometry, propellerDiscs, propellerGeometry, saildriveGeometry, saildriveHub, seaChestGeometry, shaftGeometry, shaftPoint, sonarDrop, sonarGeometry, tunnelGeometry, windowGeometry, type Drawn, type JetSpec, type ShaftSpec } from "./gear.ts";
import { ringsMesh, meshVolume } from "./mesh.ts";
import { bottomPoint, sidePoint, type PartGeometry, type Vec3 } from "./parts.ts";
import { PLATE_FISHING_6_5, plateHull } from "./plate.ts";
import { halfAt, sheerAt } from "./sections.ts";

// The 6.5 m plate boat's hull: about 0.36 m of draft, hard chines.
const [body] = plateHull(PLATE_FISHING_6_5).bodies;
const points = (g: PartGeometry | Drawn[]): Vec3[] => (Array.isArray(g) ? g.flatMap((p) => p.geometry.rings.flat()) : g.rings.flat());
const range = (ps: Vec3[], axis: 0 | 1 | 2) => [Math.min(...ps.map((p) => p[axis])), Math.max(...ps.map((p) => p[axis]))];
const near = (a: number, b: number, eps: number, what: string) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} against ${b}`);
const of = (parts: Drawn[], kind: Drawn["kind"]) => parts.filter((p) => p.kind === kind);
/** How far the furthest of the points is from a level axis along her length. */
const round = (ps: Vec3[], y: number, z: number) => Math.max(...ps.map((p) => Math.hypot(p[1] - y, p[2] - z)));

test("gear: a propeller is its boss and its blades, reaching exactly to its diameter round its axis", () => {
  const hub: Vec3 = [1, -0.5, 0.3];
  for (const blades of [3, 4, 5]) {
    const parts = propellerGeometry(hub, { diameter: 0.4, blades });
    assert.equal(parts.length, 1 + blades);
    const out = (p: Vec3) => Math.hypot(p[1] - hub[1], p[2] - hub[2]);
    near(Math.max(...parts.slice(1).flatMap((g) => points(g).map(out))), 0.2, 1e-9, `${blades} blades' tips`);
    near(Math.max(...points(parts[0]).map(out)), 0.036, 1e-9, "the boss, 0.18 of the diameter across");
    // each blade the same, a turn of the circle on from the last
    const tips = parts.slice(1).map((g) => g.rings.at(-1)!.reduce((s, p) => [s[0] + p[1] - hub[1], s[1] + p[2] - hub[2]], [0, 0]));
    const turns = tips.map(([y, z]) => (Math.atan2(z, -y) * 180) / Math.PI).map((a) => Math.round((a + 360) % 360));
    assert.deepEqual(turns.map((a) => (a - turns[0] + 360) % 360), Array.from({ length: blades }, (_, k) => Math.round((360 * k) / blades)));
    // and no longer along the axis than its boss
    const [aft, fore] = range(parts.flatMap(points), 0);
    assert.ok(fore - aft <= 0.3 * 0.4 + 1e-9 && aft < hub[0] && fore > hub[0], `${aft} to ${fore}`);
  }
});

test("gear: a shaft runs from its propeller up to the gearbox, the propeller turned to its line, a strut down to it from the bottom", () => {
  const s: ShaftSpec = { hub: [0.6, -0.62, 0], angle: 10, length: 1.6, diameter: 0.03, propeller: { diameter: 0.36, blades: 3 } };
  const parts = shaftGeometry(body, s);
  assert.deepEqual([of(parts, "shaft").length, of(parts, "propeller").length, of(parts, "strut").length], [1, 4, 1]);
  const end = shaftPoint(s, 1.6);
  near(end[0], 0.6 + 1.6 * Math.cos((10 * Math.PI) / 180), 1e-12, "the gearbox end, along");
  near(end[1], -0.62 + 1.6 * Math.sin((10 * Math.PI) / 180), 1e-12, "and up");
  const shaft = points(of(parts, "shaft"));
  near(range(shaft, 0)[1], end[0], 0.02, "the shaft reaches the gearbox");
  near(range(shaft, 1)[1], end[1], 0.02, "climbing to it");
  // the propeller's tips are still on its diameter, measured from the shaft's line through the hub
  const a = (10 * Math.PI) / 180;
  const off = (p: Vec3) => Math.hypot(-(p[0] - 0.6) * Math.sin(a) + (p[1] + 0.62) * Math.cos(a), p[2]);
  near(Math.max(...of(parts, "propeller").slice(1).flatMap((p) => points(p.geometry).map(off))), 0.18, 1e-9, "the tips");
  // the strut hangs from the bottom above its bearing down to the shaft there
  const bearing = shaftPoint(s, 0.3 * 0.36);
  const strut = points(of(parts, "strut"));
  near(range(strut, 1)[1], bottomPoint(body, bearing[0], 0)!.point[1], 1e-9, "the strut's top on her bottom");
  near(range(strut, 1)[0], bearing[1], 1e-9, "its foot on the shaft");
  assert.ok(range(strut, 0)[0] < bearing[0] && range(strut, 0)[1] > bearing[0], "over its bearing");
  // a shaft that is inside her where its bearing would be has none
  assert.equal(of(shaftGeometry(body, { ...s, hub: [0.6, -0.3, 0] }), "strut").length, 0);
});

test("gear: a pod hangs under the bottom on its leg, its propellers on the pod's axis, aft of it or ahead", () => {
  const p = { x: 1, off: 0.5, drop: 0.3, length: 0.6, diameter: 0.16, propeller: { diameter: 0.3, blades: 4 } };
  const top = bottomPoint(body, 1, 0.5)!.point;
  const parts = podGeometry(body, p);
  assert.deepEqual([of(parts, "pod").length, of(parts, "propeller").length], [2, 5]);
  near(range(points(of(parts, "pod")), 1)[1], top[1], 1e-9, "the leg's top on her bottom");
  near(range(points(of(parts, "pod")), 1)[0], top[1] - 0.3 - 0.08, 1e-6, "the pod's underside, half its diameter under the axis");
  const hubs = (ps: Drawn[]) => of(ps, "propeller").filter((_, i) => i % 5 === 0).map((b) => range(points(b.geometry), 0).reduce((s, v) => s + v / 2, 0));
  assert.ok(hubs(parts)[0] < 1 - 0.3, "pushing, aft of the pod");
  near(round(points(of(parts, "propeller")), top[1] - 0.3, top[2]), 0.15, 1e-9, "the tips, on the diameter round the pod's axis");
  const twin = podGeometry(body, { ...p, twin: true, ahead: true });
  assert.equal(of(twin, "propeller").length, 10);
  assert.ok(hubs(twin).every((x) => x > 1 + 0.3) && hubs(twin)[1] > hubs(twin)[0], "pulling, two ahead of the pod one behind the other");
  near(points(of(parts, "propeller"))[0][2], 0.5, 0.2, "across at its leg");
  assert.deepEqual(podGeometry(body, { ...p, off: 5 }), [], "no bottom there, no pod");
});

test("gear: a sterndrive's leg hangs on the transom, its propellers on the axis aft of it", () => {
  const parts = legGeometry({ at: [0, -0.05, 0.4], drop: 0.45, reach: 0.6, propeller: { diameter: 0.36, blades: 3 } });
  assert.deepEqual([of(parts, "leg").length, of(parts, "propeller").length], [2, 4]);
  const prop = points(of(parts, "propeller"));
  near(round(prop, -0.5, 0.4), 0.18, 1e-9, "the tips, on the diameter round the axis below the mounting");
  assert.ok(range(prop, 0)[1] < -0.5 && range(prop, 0)[0] > -0.7, "aft of the transom by its reach");
  assert.ok(range(points(of(parts, "leg")), 0)[1] <= 1e-9, "nothing of it forward of the transom's face");
  assert.equal(of(legGeometry({ at: [0, 0, 0], drop: 0.45, reach: 0.6, propeller: { diameter: 0.36, blades: 3 }, twin: true }), "propeller").length, 8);
});

test("gear: a thruster's tunnel runs from skin to skin at its axis, and only where she has sides for it", () => {
  const t = { x: 4.5, y: -0.12, diameter: 0.11 };
  const tunnel = tunnelGeometry(body, t)!;
  const half = halfAt(body, 4.5, -0.12)!;
  assert.ok(half > 0.1, `her half-breadth there is ${half}`);
  const ps = points(tunnel);
  assert.deepEqual(range(ps, 2).map((v) => Math.round(v * 1e6) / 1e6), [-half, half].map((v) => Math.round(v * 1e6) / 1e6));
  near(range(ps, 1)[1] - range(ps, 1)[0], 0.11, 1e-9, "its bore");
  assert.equal(tunnelGeometry(body, { ...t, y: sheerAt(body, 4.5)! + 0.5 }), null, "above her sheer");
  assert.equal(tunnelGeometry(body, { ...t, y: -2 }), null, "below her bottom");
  assert.equal(tunnelGeometry(body, { ...t, diameter: 3 * half }), null, "no longer than its own bore");
});

test("gear: a fitting is its flange on the skin, an intake's or a discharge's seacock standing on it inside her", () => {
  const at = bottomPoint(body, 2, 0.4)!;
  const intake = fittingGeometry(body, { kind: "intake", where: { x: 2, off: 0.4 }, diameter: 0.05 });
  assert.deepEqual(intake.map((p) => p.kind), ["fitting", "seacock"]);
  // how far each reaches from the skin along its outward normal: the flange out of her, the seacock into her
  const along = (g: Drawn) => points(g.geometry).map((p) => p.reduce((s, v, i) => s + (v - at.point[i]) * at.normal[i], 0));
  near(Math.max(...along(intake[0])), 0.006, 1e-9, "the flange stands proud");
  near(Math.min(...along(intake[0])), 0, 1e-9, "from the skin");
  near(Math.min(...along(intake[1])), -0.125, 1e-9, "the seacock, two and a half diameters in");
  assert.ok(Math.max(...along(intake[1])) <= 1e-9, "none of it outside");
  assert.deepEqual(fittingGeometry(body, { kind: "discharge", where: { x: 1, y: 0.3, side: 1 }, diameter: 0.04 }).map((p) => p.kind), ["fitting", "seacock"], "a discharge in her side");
  assert.deepEqual(fittingGeometry(body, { kind: "transducer", where: { x: 2, off: 0 }, diameter: 0.06 }).map((p) => p.kind), ["fitting"], "a transducer has none");
  assert.deepEqual(fittingGeometry(body, { kind: "intake", where: { x: 2, off: 5 }, diameter: 0.05 }), [], "no skin there");
});

test("gear: a sonar's column is drawn up into its trunk, or lowered out of it by its stroke", () => {
  const s = { x: 3.5, off: 0.1, diameter: 0.2, stroke: 0.4, trunk: 0.6 };
  const skin = bottomPoint(body, 3.5, 0.1)!.point[1];
  const [trunk, up] = sonarGeometry(body, s).map((p) => range(points(p.geometry), 1));
  assert.deepEqual([trunk, up].map((r) => r.map((v) => Math.round((v - skin) * 1e9) / 1e9)), [[0, 0.6], [0, 0.6]], "up: all of it in the trunk");
  const down = range(points(sonarGeometry(body, { ...s, deployed: 1 })[1].geometry), 1);
  near(down[0], skin - 0.4, 1e-12, "down: its face a stroke below her skin");
  near(down[1], skin + 0.2, 1e-12, "its top still in the trunk");
  assert.deepEqual([sonarDrop(s), sonarDrop({ ...s, deployed: 0.5 }), sonarDrop({ ...s, deployed: 7 })], [0, 0.2, 0.4]);
  // the trunk is wider than what it takes
  const wide = (g: Drawn) => range(points(g.geometry), 0)[1] - range(points(g.geometry), 0)[0];
  const parts = sonarGeometry(body, s);
  assert.ok(wide(parts[0]) > wide(parts[1]) && Math.abs(wide(parts[1]) - 0.2) < 1e-12);
  assert.deepEqual(sonarGeometry(body, { ...s, off: 5 }), []);
});

test("gear: a sea chest stands on her bottom at each corner, level on top", () => {
  const c = { x: 2.5, off: 0.3, length: 0.4, width: 0.3, height: 0.25 };
  const chest = seaChestGeometry(body, c)!;
  const [foot, top] = chest.rings;
  for (const p of foot) near(p[1], bottomPoint(body, p[0], p[2])!.point[1], 1e-12, "a corner on her bottom");
  assert.deepEqual([range(foot, 0), range(foot, 2)].map((r) => r.map((v) => Math.round(v * 1e9) / 1e9)), [[2.3, 2.7], [0.15, 0.45]]);
  near(top[0][1], Math.max(...foot.map((p) => p[1])) + 0.25, 1e-12, "its height above the highest of them");
  assert.ok(top.every((p) => p[1] === top[0][1]) && meshVolume(ringsMesh(chest)) > 0.4 * 0.3 * 0.2);
  assert.equal(seaChestGeometry(body, { ...c, off: 5 }), null);
});

test("gear: a window's pane lies on her side and follows it; a porthole is round", () => {
  const w = { x: 2.5, y: 0.5, side: 1 as const, width: 0.8, height: 0.3 };
  const pane = windowGeometry(body, w)!;
  assert.equal(pane.rings.length, 2);
  // either face is 6 mm from her skin, inside and out, at every point of its outline
  for (const [ring, lift] of [[pane.rings[0], -0.006], [pane.rings[1], 0.006]] as const)
    for (const p of ring) {
      const skin = sidePoint(body, p[0], p[1], 1)!;
      assert.ok(Math.abs(Math.hypot(p[1] - skin.point[1], p[2] - skin.point[2]) - Math.abs(lift)) < 2e-3, `${p} against her skin at ${skin.point}`);
    }
  assert.deepEqual([range(pane.rings[0], 0)].map((r) => r.map((v) => Math.round(v * 1e9) / 1e9)), [[2.1, 2.9]]);
  assert.ok(pane.rings[0].every((p) => p[2] > 0), "on the side asked for");
  assert.ok(windowGeometry(body, { ...w, side: -1 })!.rings[0].every((p) => p[2] < 0));
  const port = windowGeometry(body, { ...w, round: true, width: 0.25 })!;
  assert.equal(port.rings[0].length, 16);
  for (const p of port.rings[0]) assert.ok(Math.abs(Math.hypot(p[0] - 2.5, p[1] - 0.5) - 0.125) < 2e-3, "a circle of its diameter, seen from her side");
  assert.equal(windowGeometry(body, { ...w, y: sheerAt(body, 2.5)! }), null, "through her sheer");
  assert.equal(windowGeometry(body, { ...w, x: 6.4 }), null, "past her bow");
});

const propeller = { diameter: 0.36, blades: 3 };
const GEAR = {
  shafts: [
    { hub: [0.6, -0.62, -0.4] as Vec3, angle: 10, length: 1.6, diameter: 0.03, propeller },
    { hub: [0.6, -0.62, 0] as Vec3, angle: 10, length: 1.6, diameter: 0.03, propeller, hull: 1 },
    { hub: [0.6, -0.62, 0.4] as Vec3, angle: 10, length: 1.6, diameter: 0.03, propeller },
  ],
  rudders: [{ root: [0.3, -0.3, 0] as Vec3, rootChord: 0.3, tipChord: 0.2, span: 0.4 }],
  thrusters: [{ x: 4.5, y: -0.12, diameter: 0.11 }, { x: 4.5, y: -9, diameter: 0.11 }],
  fins: [{ root: [3, -0.3, 0.6] as Vec3, rootChord: 0.4, tipChord: 0.3, span: 0.3, direction: 60 }],
  fittings: [{ kind: "intake" as const, where: { x: 2, off: 0.4 }, diameter: 0.05 }, { kind: "transducer" as const, where: { x: 2.5, off: 0 }, diameter: 0.06 }],
  sonars: [{ x: 3.5, off: 0.1, diameter: 0.2, stroke: 0.4, trunk: 0.6 }],
  seaChests: [{ x: 2.5, off: 5, length: 0.4, width: 0.3, height: 0.25 }, { x: 2.5, off: 0.3, length: 0.4, width: 0.3, height: 0.25 }],
  windows: [{ x: 2.5, y: 0.5, side: 1 as const, width: 0.8, height: 0.3 }, { x: 2.5, y: 0.5, side: -1 as const, width: 0.8, height: 0.3, hull: 1 }],
};

test("gear: a hull's parts are those the recipe gives it, each naming the recipe's part it is", () => {
  const named = (hull: number) => [...new Set(gearParts(body, GEAR, hull).map((p) => `${p.group} ${p.index} ${p.kind}`))];
  assert.deepEqual(named(0), [
    "shafts 0 shaft", "shafts 0 propeller", "shafts 0 strut", "shafts 2 shaft", "shafts 2 propeller", "shafts 2 strut", "rudders 0 rudder", "thrusters 0 thruster", "fins 0 fin",
    "fittings 0 fitting", "fittings 0 seacock", "fittings 1 fitting", "sonars 0 sonar", "seaChests 1 seachest", "windows 0 window",
  ], "the second thruster and the first sea chest are put where she has no skin, and draw nothing");
  assert.deepEqual(named(1), ["shafts 1 shaft", "shafts 1 propeller", "shafts 1 strut", "windows 1 window"], "her other hull has its own");
  assert.deepEqual(gearParts(body, {}), []);
  // a keel of her gear is a foil as her rudder is, drawn first: down from its root by its span
  const keel = gearParts(body, { keels: [{ root: [3, -0.36, 0], rootChord: 2, tipChord: 2, span: 0.3, thickness: 0.04 }], rudders: GEAR.rudders });
  assert.deepEqual(keel.map((p) => `${p.group} ${p.index} ${p.kind}`), ["keels 0 keel", "rudders 0 rudder"]);
  near(range(points(keel[0].geometry), 1)[0], -0.66, 1e-9, "the keel's foot");
  assert.deepEqual(range(points(keel[0].geometry), 0).map((v) => Math.round(v * 1e6) / 1e6), [1, 3], "its chord aft of its root");
  // every part lofts into a closed mesh with a volume of its own
  for (const p of gearParts(body, GEAR)) assert.ok(meshVolume(ringsMesh(p.geometry)) > 0, `${p.group} ${p.index} ${p.kind}`);
});

test("gear: her propellers as the discs they sweep: a shaft's on its line, a pod's and a leg's level, two where they are twinned", () => {
  const pod = { x: 1, off: 0.5, drop: 0.3, length: 0.6, diameter: 0.16, propeller: { diameter: 0.3, blades: 4 }, twin: true };
  const leg = { at: [0, -0.05, 0.4] as Vec3, drop: 0.45, reach: 0.6, propeller };
  const discs = propellerDiscs(body, { shafts: GEAR.shafts, pods: [pod, { ...pod, off: 5 }], legs: [leg] });
  assert.deepEqual(discs.map((d) => [d.group, d.index, d.angle, d.diameter]), [["shafts", 0, 10, 0.36], ["shafts", 2, 10, 0.36], ["pods", 0, 0, 0.3], ["pods", 0, 0, 0.3], ["legs", 0, 0, 0.36]]);
  assert.deepEqual(discs[0].hub, [0.6, -0.62, -0.4]);
  const top = bottomPoint(body, 1, 0.5)!.point;
  // the pod's two, a boss apart aft of it, on the axis its drop below her bottom; the leg's its reach aft of the transom
  assert.deepEqual(discs.slice(2, 4).map((d) => d.hub.map((v) => Math.round(v * 1e6) / 1e6)), [[0.655, Math.round((top[1] - 0.3) * 1e6) / 1e6, 0.5], [0.565, Math.round((top[1] - 0.3) * 1e6) / 1e6, 0.5]]);
  assert.deepEqual(discs[4].hub, [-0.6, -0.5, 0.4]);
  // each is where its drawn propeller is: the furthest of the blades from the hub is half the diameter out
  const drawn = gearParts(body, { pods: [pod] }).filter((p) => p.kind === "propeller").flatMap((p) => points(p.geometry));
  near(Math.max(...drawn.map((p) => Math.hypot(p[1] - discs[2].hub[1], p[2] - discs[2].hub[2]))), 0.15, 1e-9, "the pod's tips round its discs' axis");
  assert.deepEqual(propellerDiscs(body, { shafts: GEAR.shafts }, 1).map((d) => d.index), [1]);
});

/** Which way a drawn propeller turns going ahead: its first blade hangs straight down, where a right-handed one moves to port, so its forward edge is to port there. */
const handOf = (propeller: PartGeometry[], hubZ: number) => (propeller[1].rings.at(-1)!.reduce((a, b) => (b[0] > a[0] ? b : a))[2] > hubZ ? "left" : "right");

test("gear: a propeller is right-handed unless it is given left, which is its mirror image", () => {
  const hub: Vec3 = [1, -0.5, 0.3];
  const p = { diameter: 0.4, blades: 4 };
  const right = propellerGeometry(hub, p);
  const left = propellerGeometry(hub, { ...p, hand: "left" });
  assert.deepEqual([handOf(right, hub[2]), handOf(left, hub[2])], ["right", "left"]);
  // seen from astern a right-handed propeller turns clockwise: the blade standing up moves to starboard, its forward edge leading
  const up = right[3].rings.at(-1)!;
  assert.ok(Math.min(...up.map((q) => q[1])) > hub[1], "the third of four blades stands up");
  assert.ok(up.reduce((a, b) => (b[0] > a[0] ? b : a))[2] > hub[2], "its forward edge to starboard");
  // every point of the left-handed one is a point of the right-handed one seen in a mirror across her length
  const mirrored = right.flatMap(points).map(([x, y, z]): Vec3 => [x, y, 2 * hub[2] - z]);
  const all = left.flatMap(points);
  assert.equal(all.length, mirrored.length);
  for (const q of all) assert.ok(mirrored.some((m) => Math.hypot(m[0] - q[0], m[1] - q[1], m[2] - q[2]) < 1e-9), `no mirror point for ${q}`);
  // on its shaft it keeps its hand, turned to the shaft's line
  const s: ShaftSpec = { hub: [0.6, -0.62, 0], angle: 10, length: 1.6, diameter: 0.03, propeller: { diameter: 0.36, blades: 3, hand: "left" } };
  assert.equal(handOf(of(shaftGeometry(body, s), "propeller").map((d) => d.geometry), 0), "left");
  assert.equal(handOf(of(shaftGeometry(body, { ...s, propeller: { diameter: 0.36, blades: 3 } }), "propeller").map((d) => d.geometry), 0), "right");
});

test("gear: of two propellers on one axis the forward one is left-handed and the after one right-handed, whatever the recipe gives", () => {
  const pod = { x: 1, off: 0.5, drop: 0.3, length: 0.6, diameter: 0.16, propeller: { diameter: 0.3, blades: 4 }, twin: true };
  /** The hands of a unit's two drawn propellers, the forward one first. */
  const hands = (parts: Drawn[], z: number) => {
    const drawn = of(parts, "propeller").map((d) => d.geometry);
    const two = [drawn.slice(0, 5), drawn.slice(5)].sort((a, b) => range(b.flatMap(points), 0)[1] - range(a.flatMap(points), 0)[1]);
    return two.map((one) => handOf(one, z));
  };
  assert.deepEqual(hands(podGeometry(body, pod), 0.5), ["left", "right"], "pushing");
  assert.deepEqual(hands(podGeometry(body, { ...pod, ahead: true }), 0.5), ["left", "right"], "pulling");
  assert.deepEqual(hands(podGeometry(body, { ...pod, propeller: { ...pod.propeller, hand: "left" } }), 0.5), ["left", "right"]);
  assert.deepEqual(hands(legGeometry({ at: [0, -0.05, 0.4], drop: 0.45, reach: 0.6, propeller: { diameter: 0.36, blades: 4 }, twin: true }), 0.4), ["left", "right"]);
});

test("gear: a V-drive's unit stands at its shaft's upper end, its input its drop above its output", () => {
  const s: ShaftSpec = { hub: [0.6, -0.62, 0], angle: 12, length: 1.6, diameter: 0.03, propeller: { diameter: 0.36, blades: 3 }, vee: { drop: 0.246, length: 0.37 } };
  const parts = shaftGeometry(body, s);
  assert.deepEqual([of(parts, "shaft").length, of(parts, "propeller").length, of(parts, "gearbox").length], [1, 4, 1]);
  const unit = points(of(parts, "gearbox"));
  const out = shaftPoint(s, 1.6);
  assert.deepEqual(range(unit, 0).map((v) => Math.round(v * 1e9) / 1e9), [out[0], out[0] + 0.37].map((v) => Math.round(v * 1e9) / 1e9), "forward of its output by its length");
  assert.ok(range(unit, 1)[0] < out[1] && range(unit, 1)[1] > out[1] + 0.246, "it takes in its output and its input");
  near((range(unit, 2)[0] + range(unit, 2)[1]) / 2, 0, 1e-12, "on the shaft's line");
  assert.equal(of(shaftGeometry(body, { ...s, vee: undefined }), "gearbox").length, 0);
});

test("gear: a saildrive's leg hangs through her bottom, its propeller on the axis its drop below her, aft of the leg", () => {
  const s = { x: 2, off: 0.2, drop: 0.33, propeller: { diameter: 0.4, blades: 3 } };
  const top = bottomPoint(body, 2, 0.2)!.point;
  const parts = saildriveGeometry(body, s);
  assert.deepEqual([of(parts, "saildrive").length, of(parts, "propeller").length], [2, 4]);
  const hub = saildriveHub(body, s)!;
  near(hub[1], top[1] - 0.33, 1e-12, "the axis");
  near(hub[2], 0.2, 1e-12, "across at its leg");
  assert.ok(hub[0] < 2, "the propeller aft of the leg");
  near(round(points(of(parts, "propeller")), hub[1], hub[2]), 0.2, 1e-9, "the tips, on the diameter round the axis");
  near(range(points([of(parts, "saildrive")[0]]), 1)[1], top[1], 1e-9, "the leg's top on her bottom");
  near(range(points([of(parts, "saildrive")[0]]), 1)[0], top[1] - 0.33, 1e-9, "its foot on the axis");
  assert.ok(range(points([of(parts, "saildrive")[0]]), 0)[0] < 2 && range(points([of(parts, "saildrive")[0]]), 0)[1] > 2, "through her bottom where the recipe puts it");
  assert.deepEqual(propellerDiscs(body, { saildrives: [s] }).map((d) => [d.group, d.index, d.angle, d.diameter, d.hub]), [["saildrives", 0, 0, 0.4, hub]]);
  assert.deepEqual([saildriveGeometry(body, { ...s, off: 5 }), saildriveHub(body, { ...s, off: 5 }), propellerDiscs(body, { saildrives: [{ ...s, off: 5 }] })], [[], null, []], "no bottom there, no saildrive");
});

test("gear: a waterjet is its intake block on her bottom, its pump to her transom, and its nozzle and bucket aft of her", () => {
  // the sizes of a 215 mm unit as its maker draws it
  const j: JetSpec = { at: [0, -0.14, 0.4], coupling: 0.45, intake: 0.762, width: 0.386, aft: 0.609, height: 0.44, impeller: 0.215 };
  const parts = jetGeometry(body, j);
  assert.deepEqual(parts.map((p) => p.kind), ["jet", "jet", "jet", "nozzle", "bucket"]);
  const [block, pump, housing, nozzle, bucket] = parts.map((p) => points(p.geometry));
  // the block: from her transom forward by its length, its width across, its foot on her bottom and its top on the mainshaft's line
  assert.deepEqual([range(block, 0), range(block, 2)].map((r) => r.map((v) => Math.round(v * 1e5) / 1e5)), [[0, 0.762], [0.207, 0.593]]);
  for (const q of parts[0].geometry.rings[0]) near(q[1], bottomPoint(body, q[0], q[2])!.point[1], 1e-12, "a corner on her bottom");
  near(range(block, 1)[1], -0.14, 1e-12, "its top");
  // the pump from its coupling to her transom, round the mainshaft's line
  assert.deepEqual(range(pump, 0).map((v) => Math.round(v * 1e9) / 1e9), [0, 0.45]);
  near(round(pump, -0.14, 0.4), 0.6 * 0.215, 1e-9, "the pump");
  // outside her: its height on her transom, and its reach aft
  near(range(housing, 1)[1] - range(housing, 1)[0], 0.44, 1e-9, "its height");
  near(range(housing, 0)[1], 0, 1e-12, "from her transom");
  near(Math.min(...[housing, nozzle, bucket].map((ps) => range(ps, 0)[0])), -0.609, 1e-12, "its reach aft");
  assert.ok(range(nozzle, 0)[1] <= range(housing, 0)[0] + 1e-12 && range(bucket, 1)[0] > -0.14, "the nozzle aft of the housing, the bucket raised over it");
  for (const p of parts) assert.ok(meshVolume(ringsMesh(p.geometry)) > 0, p.kind);
  // her bottom rises across it: this boat's, a hard chine's flat panel
  const rise = jetDeadrise(body, j)!;
  near(rise, (Math.atan2(bottomPoint(body, 0.381, 0.593)!.point[1] - bottomPoint(body, 0.381, 0.207)!.point[1], 0.386) * 180) / Math.PI, 1e-9, "from the block's inner edge to its outer");
  assert.ok(rise > 5 && rise < 30, `${rise}`);
  near(jetDeadrise(body, { ...j, at: [0, -0.14, 0] })!, (Math.atan2(bottomPoint(body, 0.381, 0.193)!.point[1] - bottomPoint(body, 0.381, 0)!.point[1], 0.193) * 180) / Math.PI, 1e-9, "on her centre line, from it outward");
  assert.deepEqual([jetGeometry(body, { ...j, at: [0, -0.14, 5] }), jetDeadrise(body, { ...j, at: [0, -0.14, 5] })], [[], null], "no bottom there, no jet");
  assert.deepEqual(propellerDiscs(body, { jets: [j] }), [], "it has no propeller");
});

test("gear: a saildrive and a waterjet are parts of her recipe as the others are", () => {
  const gear = {
    saildrives: [{ x: 2, off: 0.2, drop: 0.33, propeller: { diameter: 0.4, blades: 3 } }, { x: 2, off: 0, drop: 0.33, propeller: { diameter: 0.4, blades: 3 }, hull: 1 }],
    jets: [{ at: [0, -0.14, 0.4] as Vec3, coupling: 0.45, intake: 0.762, width: 0.386, aft: 0.609, height: 0.44, impeller: 0.215 }],
  };
  const named = (hull: number) => [...new Set(gearParts(body, gear, hull).map((p) => `${p.group} ${p.index} ${p.kind}`))];
  assert.deepEqual(named(0), ["saildrives 0 saildrive", "saildrives 0 propeller", "jets 0 jet", "jets 0 nozzle", "jets 0 bucket"]);
  assert.deepEqual(named(1), ["saildrives 1 saildrive", "saildrives 1 propeller"]);
});
