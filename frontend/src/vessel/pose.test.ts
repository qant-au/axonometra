import assert from "node:assert/strict";
import { test } from "node:test";
import { legHubs, podHubs, type GearSpec } from "../hull/gear.ts";
import type { Vec3 } from "../hull/parts.ts";
import { runningId, vesselSignals } from "../host/vessel-signals.ts";
import type { Building } from "../model.ts";
import { vesselDefaults, vesselPlan } from "../wizard/flow.ts";
import { enginesOf, proposeGear, type GearWants } from "./gear-fit.ts";
import { vesselScene } from "./meshes.ts";
import { herData, motionOf, vesselMotions, vesselPose, type HerData, type Motion } from "./pose.ts";
import { vesselShells } from "./shell.ts";
import type { VesselSpec } from "./spec.ts";
import { vesselStore } from "./state.ts";

/** A hull type's boat from the wizard, her gear proposed with what is asked. */
function boat(hull: string, engines: number, wants: GearWants = {}) {
  const plan = vesselPlan({ ...vesselDefaults(hull), engine: "inboard", engines }) as Building & { vessel: VesselSpec };
  const inboards = enginesOf(plan);
  const spec: VesselSpec = { ...plan.vessel, gear: proposeGear({ ...plan.vessel, gear: undefined }, inboards, wants) };
  return { plan: { ...plan, vessel: spec }, spec, gear: spec.gear as GearSpec, ids: inboards.map((e) => e.id) };
}

/** Her data as a test gives it: readings by their paths, and the thing each engine of her plan is. */
function data(readings: Record<string, number | string | boolean>, engines: Record<string, string> = {}): HerData {
  return {
    read: (path) => readings[path] ?? null,
    thing: (item) => engines[item] ?? null,
    things: (group) => [...new Set(Object.keys(readings).filter((p) => p.startsWith(`${group}.`)).map((p) => p.split(".").slice(0, 2).join(".")))].sort(),
  };
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const near = (a: number, b: number, what: string, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} against ${b}`);
/** A point turned about a motion's axis by an angle, right-handed, as the view turns it. */
function turned(m: Motion, p: Vec3, angle: number): Vec3 {
  const [ux, uy, uz] = m.axis;
  const v = [p[0] - m.pivot[0], p[1] - m.pivot[1], p[2] - m.pivot[2]];
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const dot = ux * v[0] + uy * v[1] + uz * v[2];
  const cross = [uy * v[2] - uz * v[1], uz * v[0] - ux * v[2], ux * v[1] - uy * v[0]];
  const axis = [ux, uy, uz];
  return [0, 1, 2].map((k) => m.pivot[k] + v[k] * c + cross[k] * s + axis[k] * dot * (1 - c)) as Vec3;
}

test("pose: a propeller turns with its engine, by its hand, and not at all in neutral", () => {
  const { spec, gear, ids } = boat("planing-cruiser", 2);
  const [port, starboard] = ids;
  const engines = { [port]: "propulsion.port", [starboard]: "propulsion.starboard" };
  assert.deepEqual(gear.shafts!.map((s) => [s.engine, s.propeller.hand ?? "right"]), [[port, "left"], [starboard, "right"]], "twins turn outward: her port one left-handed");
  const at = (readings: Record<string, number | string | boolean>, who = engines) => {
    const pose = vesselPose(spec, data(readings, who));
    return [pose["shafts.0.0"], pose["shafts.1.0"]];
  };
  // 1,800 and 900 revolutions a minute, ahead: a thirtieth as fast, each by its hand about its shaft's line forward
  assert.deepEqual(at({ "propulsion.port.revolutions": 30, "propulsion.port.transmission.gear": "Forward", "propulsion.starboard.revolutions": 15, "propulsion.starboard.transmission.gear": "Forward" }), [-1, 0.5]);
  // never drawn faster than a turn a second
  assert.deepEqual(at({ "propulsion.port.revolutions": 63, "propulsion.starboard.revolutions": 100 }), [-1, 1], "and ahead where her data has no gear");
  assert.deepEqual(at({ "propulsion.port.revolutions": 30, "propulsion.port.transmission.gear": "Reverse", "propulsion.starboard.revolutions": 15, "propulsion.starboard.transmission.gear": "Reverse" }), [1, -0.5], "astern, each the other way");
  for (const gearbox of ["Neutral", "Fault", "something else"]) {
    const still = at({ "propulsion.port.revolutions": 30, "propulsion.port.transmission.gear": gearbox, "propulsion.starboard.revolutions": 15, "propulsion.starboard.transmission.gear": gearbox });
    assert.ok(Object.is(still[0], 0) && Object.is(still[1], 0), `${gearbox}: neither turns`);
  }
  // an engine that is stopped turns nothing, and one whose revolutions are not read says nothing
  assert.deepEqual(at({ "propulsion.port.revolutions": 0, "propulsion.starboard.transmission.gear": "Forward" }), [0, undefined]);
  // an engine that is linked to nothing of her data turns nothing, whatever her data has
  assert.deepEqual(at({ "propulsion.port.revolutions": 30, "propulsion.starboard.revolutions": 30 }, { [starboard]: "propulsion.starboard" }), [undefined, 1]);
  assert.deepEqual(vesselPose(spec, data({})), {}, "no readings: nothing is moved");

  // each turns about the middle of its hub, along its shaft's line forward and up
  const motions = vesselMotions(spec);
  gear.shafts!.forEach((s, i) => {
    const m = motions[`shafts.${i}.0`];
    assert.deepEqual([m.kind, m.pivot, m.on], ["spin", s.hub, undefined]);
    near(m.axis[0], Math.cos(rad(s.angle)), "along her");
    near(m.axis[1], Math.sin(rad(s.angle)), "climbing forward");
    // a right-handed one going ahead: the top of its disc goes to starboard, clockwise seen from astern
    const top: Vec3 = [s.hub[0] - Math.sin(rad(s.angle)) * 0.2, s.hub[1] + Math.cos(rad(s.angle)) * 0.2, s.hub[2]];
    assert.ok(turned(m, top, 0.1)[2] > s.hub[2], "about its axis by more than nothing, the top goes to starboard");
  });
});

test("pose: two propellers on one axis turn opposite ways, and go with what steers them", () => {
  const legs = boat("planing-cruiser", 2, { drive: "sterndrive" });
  const engines = Object.fromEntries(legs.ids.map((id, i) => [id, `propulsion.${i}`]));
  const ahead = { "propulsion.0.revolutions": 30, "propulsion.1.revolutions": 30 };
  assert.ok(legs.gear.legs!.every((l) => l.twin), "the legs proposed have two propellers each");
  // the forward one left-handed, the after one right-handed, on both of her legs
  assert.deepEqual(vesselPose(legs.spec, data(ahead, engines)), { "legs.0.0": -1, "legs.0.1": 1, "legs.1.0": -1, "legs.1.1": 1 });
  let motions = vesselMotions(legs.spec);
  legs.gear.legs!.forEach((l, i) => {
    assert.deepEqual(motions[`legs.${i}`], { kind: "turn", pivot: l.at, axis: [0, 1, 0] });
    legHubs(l).forEach((hub, k) => assert.deepEqual(motions[`legs.${i}.${k}`], { kind: "spin", pivot: hub, axis: [1, 0, 0], on: `legs.${i}` }));
    assert.ok(legHubs(l)[0][0] > legHubs(l)[1][0], "the first hub is the forward one");
  });
  // a pod's pull ahead of it: the forward one is the second of its hubs
  const pods = boat("planing-cruiser", 2, { drive: "pod" });
  assert.ok(pods.gear.pods!.every((p) => p.twin && p.ahead));
  assert.deepEqual(vesselPose(pods.spec, data(ahead, Object.fromEntries(pods.ids.map((id, i) => [id, `propulsion.${i}`])))), { "pods.0.0": 1, "pods.0.1": -1, "pods.1.0": 1, "pods.1.1": -1 });
  motions = vesselMotions(pods.spec);
  const body = vesselShells(pods.spec)[0].open.body;
  pods.gear.pods!.forEach((p, i) => {
    assert.deepEqual([motions[`pods.${i}`].kind, motions[`pods.${i}`].axis, motions[`pods.${i}`].pivot[0], motions[`pods.${i}`].pivot[2]], ["turn", [0, 1, 0], p.x, p.off]);
    podHubs(body, p).forEach((hub, k) => assert.deepEqual(motions[`pods.${i}.${k}`], { kind: "spin", pivot: hub, axis: [1, 0, 0], on: `pods.${i}` }));
  });
  // a saildrive's one propeller turns, and nothing of it steers
  const sail = boat("planing-cruiser", 2, { drive: "saildrive" });
  assert.deepEqual(vesselPose(sail.spec, data({ ...ahead, "steering.rudderAngle": 0.2 }, Object.fromEntries(sail.ids.map((id, i) => [id, `propulsion.${i}`])))), { "saildrives.0.0": -1, "saildrives.1.0": 1, ...Object.fromEntries(sail.gear.rudders!.map((_, i) => [`rudders.${i}`, 0.2])) });
});

test("pose: a rudder is turned to her helm about its stock", () => {
  const { spec, gear } = boat("planing-cruiser", 2);
  assert.equal(gear.rudders!.length, 2);
  // 35 degrees of helm to starboard, which is as far as helm goes
  assert.deepEqual(vesselPose(spec, data({ "steering.rudderAngle": rad(35) })), { "rudders.0": rad(35), "rudders.1": rad(35) });
  assert.deepEqual(vesselPose(spec, data({ "steering.rudderAngle": rad(-12) })), { "rudders.0": rad(-12), "rudders.1": rad(-12) });
  assert.deepEqual(vesselPose(spec, data({ "navigation.attitude.roll": 0.1 })), {}, "no helm read: her rudders stay as they are drawn");
  const motions = vesselMotions(spec);
  gear.rudders!.forEach((r, i) => {
    const m = motions[`rudders.${i}`];
    assert.equal(r.stock, 0.17);
    assert.deepEqual(m, { kind: "turn", pivot: [r.root[0] - 0.17 * r.rootChord, r.root[1], r.root[2]], axis: [0, 1, 0] });
    // to starboard: its trailing edge swings to starboard and its leading edge to port, and its stock stays
    const [lead, trail] = [turned(m, r.root, rad(35)), turned(m, [r.root[0] - r.rootChord, r.root[1], r.root[2]], rad(35))];
    near(trail[2] - r.root[2], 0.83 * r.rootChord * Math.sin(rad(35)), "its trailing edge");
    near(lead[2] - r.root[2], -0.17 * r.rootChord * Math.sin(rad(35)), "its leading edge");
    assert.deepEqual(turned(m, m.pivot, rad(35)), m.pivot);
  });
  // a rudder drawn with helm on it in her recipe is turned from there: its incidence is about its span, which runs down
  const helmed: VesselSpec = { ...spec, gear: { ...gear, rudders: gear.rudders!.map((r) => ({ ...r, incidence: -10 })) } };
  near(vesselPose(helmed, data({ "steering.rudderAngle": rad(10) }))["rudders.0"], 0, "drawn 10 degrees to starboard and read there: not turned", 1e-12);
  // a hull with foils of her own: the aftmost of them is her rudder, and turns about its quarter chord
  const sloop = boat("fin-keel-sloop", 1);
  assert.equal(sloop.spec.foils!.length, 2);
  const aft = sloop.spec.foils![0].root[0] < sloop.spec.foils![1].root[0] ? 0 : 1;
  const own = sloop.spec.foils![aft];
  assert.deepEqual(vesselPose(sloop.spec, data({ "steering.rudderAngle": 0.3 })), { [`foils.${aft}`]: 0.3 });
  assert.deepEqual(vesselMotions(sloop.spec)[`foils.${aft}`], { kind: "turn", pivot: [own.root[0] - 0.25 * own.rootChord, own.root[1], own.root[2]], axis: [0, 1, 0] });
  assert.ok(!(`foils.${1 - aft}` in vesselMotions(sloop.spec)), "her keel does not turn");
});

test("pose: what steers her and is no rudder follows her helm inside its maker's range, or its own angle", () => {
  for (const [drive, group, most] of [["pod", "pods", 30], ["sterndrive", "legs", 28], ["jet", "jets", 27]] as const) {
    const { spec, gear, ids } = boat("planing-cruiser", 2, { drive });
    assert.equal(gear[group]!.length, 2, drive);
    const steers = (readings: Record<string, number>, engines: Record<string, string> = {}) => {
      const pose = vesselPose(spec, data(readings, engines));
      return [pose[`${group}.0`], pose[`${group}.1`]];
    };
    assert.deepEqual(steers({ "steering.rudderAngle": rad(10) }), [rad(10), rad(10)], drive);
    assert.deepEqual(steers({ "steering.rudderAngle": rad(35) }), [rad(most), rad(most)], `${drive}: no further than its maker gives`);
    assert.deepEqual(steers({ "steering.rudderAngle": rad(-35) }), [rad(-most), rad(-most)], drive);
    assert.deepEqual(steers({}), [undefined, undefined], `${drive}: no helm read`);
    // her data's own angle for one of them is what that one shows, as it is read
    assert.deepEqual(steers({ "steering.rudderAngle": rad(5), "propulsion.port.drive.thrustAngle": rad(33) }, { [ids[0]]: "propulsion.port" }), [rad(33), rad(5)], drive);
    assert.deepEqual(steers({ "propulsion.port.drive.thrustAngle": -0.1 }, { [ids[0]]: "propulsion.port" }), [-0.1, undefined], drive);
    // each turns about an upright axis, so that an angle above nothing swings its after end to starboard
    const motions = vesselMotions(spec);
    for (const i of [0, 1]) {
      const m = motions[`${group}.${i}`];
      assert.deepEqual([m.kind, m.axis], ["turn", [0, 1, 0]]);
      assert.ok(turned(m, [m.pivot[0] - 0.3, m.pivot[1], m.pivot[2]], 0.2)[2] > m.pivot[2], `${drive}: its after end to starboard`);
    }
  }
  // a jet has no propeller, and only its nozzle turns
  const jets = boat("planing-cruiser", 2, { drive: "jet" });
  assert.deepEqual(Object.keys(vesselMotions(jets.spec)).sort(), ["jets.0", "jets.1"]);
  assert.deepEqual([motionOf({ group: "jets", index: 1, kind: "nozzle" }), motionOf({ group: "jets", index: 1, kind: "bucket" }), motionOf({ group: "jets", index: 1, kind: "jet" })], ["jets.1", undefined, undefined]);
});

test("pose: a fin is turned against her roll, degree for degree inside its travel", () => {
  const { spec, gear } = boat("semi-displacement-cruiser", 1, { fins: 2 });
  assert.deepEqual(gear.fins!.map((f) => [Math.sign(f.root[2]), f.travel]), [[-1, 45], [1, 45]]);
  const fins = (roll: number, of = spec) => {
    const pose = vesselPose(of, data({ "navigation.attitude.roll": roll }));
    return [pose["fins.0"], pose["fins.1"]];
  };
  assert.deepEqual(fins(rad(10)), [rad(10), rad(10)]);
  assert.deepEqual(fins(rad(-4)), [rad(-4), rad(-4)]);
  assert.deepEqual(fins(rad(60)), [rad(45), rad(45)], "no further than its travel");
  assert.deepEqual(fins(rad(-60)), [rad(-45), rad(-45)]);
  assert.deepEqual(vesselPose(spec, data({ "steering.rudderAngle": 0.1 }))["fins.0"], undefined, "no roll read: her fins stay as they are drawn");
  // a fin with no travel is fixed, and one drawn at an angle in her recipe is turned from there
  const fixed: VesselSpec = { ...spec, gear: { ...gear, fins: [{ ...gear.fins![0], travel: undefined }, { ...gear.fins![1], incidence: 4 }] } };
  const [none, set] = fins(rad(10), fixed);
  assert.equal(none, undefined);
  near(set!, rad(6), "from the 4 degrees it is drawn at");
  // the one turn is about each fin's own span, out from her: as she lists to starboard, the leading edge of the fin on
  // that side lifts and that of the one on her port side drops
  const motions = vesselMotions(spec);
  gear.fins!.forEach((f, i) => {
    const m = motions[`fins.${i}`];
    assert.deepEqual([m.kind, m.pivot], ["turn", [f.root[0] - 0.25 * f.rootChord, f.root[1], f.root[2]]]);
    near(Math.hypot(...m.axis), 1, "its axis");
    assert.ok(m.axis[1] < 0 && Math.sign(m.axis[2]) === Math.sign(f.root[2]), "down and out from her");
    const lead = turned(m, f.root, rad(10));
    assert.ok(Math.sign(lead[1] - f.root[1]) === Math.sign(f.root[2]), `the leading edge of the fin to ${f.root[2] > 0 ? "starboard lifts" : "port drops"}`);
  });
});

test("pose: a thruster's tunnel is lit while her data says it runs, and each tunnel is the thruster its key says", () => {
  const bow = boat("planing-cruiser", 2, { thrusters: "bow" });
  assert.equal(bow.gear.thrusters!.length, 1);
  const lit = (spec: VesselSpec, readings: Record<string, number | string | boolean>) => {
    const pose = vesselPose(spec, data(readings));
    return (spec.gear!.thrusters ?? []).map((_, i) => pose[`thrusters.${i}`]);
  };
  assert.deepEqual(lit(bow.spec, { "propulsion.bowThruster": true }), [1]);
  assert.deepEqual(lit(bow.spec, { "propulsion.bowThruster": false }), [0]);
  assert.deepEqual(lit(bow.spec, { "propulsion.bowThruster": "problem" }), [0], "one that is unusable does not run");
  assert.deepEqual(lit(bow.spec, { "propulsion.thruster": true }), [1], "a key that says no end");
  assert.deepEqual(lit(bow.spec, { "propulsion.sternThruster": true }), [undefined], "a stern thruster is never her bow tunnel's");
  assert.deepEqual(lit(bow.spec, { "propulsion.bowThruster": false, "propulsion.sternThruster": true }), [0]);
  assert.deepEqual(lit(bow.spec, { "propulsion.port": true, "propulsion.bow": true }), [undefined], "a key that does not say thruster is none");
  assert.deepEqual(vesselMotions(bow.spec)["thrusters.0"].kind, "lit");
  // two tunnels, her after one listed first: each is told by where it is along her, not by its place in the list
  const both: VesselSpec = { ...bow.spec, gear: { ...bow.gear, thrusters: [{ ...bow.gear.thrusters![0], x: 1.2 }, bow.gear.thrusters![0]] } };
  const ends = (readings: Record<string, number | string | boolean>) => {
    const got = lit(both, readings);
    return [got[1], got[0]];
  };
  assert.deepEqual(ends({ "propulsion.bowThruster": true, "propulsion.sternThruster": false }), [1, 0]);
  assert.deepEqual(ends({ "propulsion.thruster_aft": true, "propulsion.bow_thruster": false }), [0, 1]);
  assert.deepEqual(ends({ "propulsion.sternThruster": true }), [undefined, 1]);
  // keys that say no end are taken in their order, from her bow aft
  assert.deepEqual(ends({ "propulsion.thruster1": true, "propulsion.thruster2": false }), [1, 0]);
  assert.deepEqual(ends({ "propulsion.thruster": true, "propulsion.bowThruster": false }), [0, 1], "what says her bow goes there first");
});

test("pose: her readings come from the host's states, through her engines' links", () => {
  const { plan, spec, ids } = boat("planing-cruiser", 2);
  const store = vesselStore();
  store.apply({ updates: [{ values: Object.entries({ "propulsion.port.state": "started", "propulsion.port.revolutions": 20, "propulsion.port.transmission.gear": "Forward", "propulsion.starboard.revolutions": 0, "propulsion.bowThruster.state": "stopped", "steering.rudderAngle": -0.2, "navigation.attitude": { roll: 0.05, pitch: 0.01 } }).map(([path, value]) => ({ path, value })) }] });
  const states = { ...vesselSignals(store).states(), "sensor.outside": { entity_id: "sensor.outside", state: "12", attributes: {} } };
  for (const floor of plan.floors) for (const item of floor.furniture) if (item.id === ids[0]) item.binds = { running: runningId("propulsion.port") };
  const her = herData(plan, states);
  assert.deepEqual([her.read("propulsion.port.revolutions"), her.read("propulsion.port.transmission.gear"), her.read("steering.rudderAngle"), her.read("navigation.attitude.roll"), her.read("propulsion.port"), her.read("propulsion.bowThruster")], [20, "Forward", -0.2, 0.05, true, false]);
  assert.deepEqual([her.read("propulsion.port.oilPressure"), her.read("sensor.outside")], [null, null], "what she has not sent");
  assert.deepEqual([her.thing(ids[0]), her.thing(ids[1]), her.thing("nothing")], ["propulsion.port", null, null]);
  assert.deepEqual(her.things("propulsion"), ["propulsion.bowThruster", "propulsion.port", "propulsion.starboard"]);
  // her port engine at 1,200 revolutions a minute ahead, her helm to port; her starboard engine is linked to nothing
  assert.deepEqual(vesselPose(spec, her), { "shafts.0.0": -(20 / 30), "rudders.0": -0.2, "rudders.1": -0.2 });
  // a reading that is lost moves nothing: the propeller it turned is still, and her rudders go back as they are drawn
  store.stale();
  assert.deepEqual(vesselPose(spec, herData(plan, vesselSignals(store).states())), {});
  // a link to a signal that is none of her data's names no thing
  for (const floor of plan.floors) for (const item of floor.furniture) if (item.id === ids[0]) item.binds = { running: "binary_sensor.some_other" };
  assert.equal(herData(plan, { ...states, "binary_sensor.some_other": { attributes: {} } }).thing(ids[0]), null);
});

test("pose: every piece of her gear that moves names a motion of her scene", () => {
  for (const [hull, engines, wants] of [["planing-cruiser", 2, { thrusters: "both" }], ["planing-cruiser", 2, { drive: "pod" }], ["planing-cruiser", 2, { drive: "sterndrive" }], ["planing-cruiser", 2, { drive: "jet" }], ["semi-displacement-cruiser", 1, { fins: 2 }], ["fin-keel-sloop", 1, {}], ["catamaran", 2, {}]] as const) {
    const { plan, spec, gear } = boat(hull, engines, wants);
    const scene = vesselScene(plan, spec);
    const what = `${hull} ${JSON.stringify(wants)}`;
    const moved = scene.meshes.filter((m) => m.motion);
    for (const m of moved) assert.ok(scene.motions[m.motion!], `${what}: ${m.name} moves as ${m.motion}`);
    assert.deepEqual([...new Set(moved.map((m) => m.motion))].sort(), Object.keys(scene.motions).sort(), `${what}: and every motion moves something`);
    for (const [id, motion] of Object.entries(scene.motions)) if (motion.on) assert.equal(scene.motions[motion.on].kind, "turn", `${what}: ${id} is carried by what steers`);
    // a propeller is its boss and its blades, moving as one; what carries it is every other piece of its part
    for (const [group, parts] of [["shafts", gear.shafts], ["pods", gear.pods], ["legs", gear.legs], ["saildrives", gear.saildrives]] as const)
      (parts ?? []).forEach((p, i) => {
        const pieces = scene.meshes.filter((m) => m.part?.group === group && m.part.index === i);
        assert.equal(pieces.filter((m) => m.name === "propeller" && m.motion === `${group}.${i}.0`).length, 1 + p.propeller.blades, `${what}: ${group}.${i}`);
        const rest = pieces.filter((m) => m.name !== "propeller").map((m) => m.motion);
        assert.ok(rest.every((id) => id === (group === "pods" || group === "legs" ? `${group}.${i}` : undefined)), `${what}: the rest of ${group}.${i}`);
      });
    // a motion's pivot is on the piece it moves: within that piece's own extent
    for (const m of moved) {
      const { pivot, kind } = scene.motions[m.motion!];
      if (kind === "lit" || m.name === "propeller") continue;
      const zs = m.positions.filter((_, k) => k % 3 === 2);
      assert.ok(pivot[2] >= Math.min(...zs) - 0.5 && pivot[2] <= Math.max(...zs) + 0.5, `${what}: ${m.motion} turns about a point on its own hull`);
    }
  }
  // a catamaran's drive is on its own hull: its propeller's axis runs through that hull, not through her middle
  const cat = boat("catamaran", 2);
  const centers = vesselShells(cat.spec).map((s) => s.center);
  const spins = Object.entries(vesselMotions(cat.spec)).filter(([, m]) => m.kind === "spin");
  assert.equal(spins.length, 2);
  assert.deepEqual(spins.map(([, m]) => Math.round(m.pivot[2] * 100) / 100).sort((a, b) => a - b), centers.map((c) => Math.round(c * 100) / 100).sort((a, b) => a - b));
});

test("pose: a sonar's transducer slides down as far as her plan has it lowered, at its maker's rate", () => {
  const { spec, plan } = boat("semi-displacement-cruiser", 1, { sonar: true });
  const sonar = spec.gear!.sonars![0];
  // straight down from where it is drawn when up, no faster than 250 mm in 20 s
  assert.deepEqual(vesselMotions(spec)["sonars.0"], { kind: "slide", pivot: [0, 0, 0], axis: [0, -1, 0], rate: 0.0125 });
  assert.equal(vesselPose(spec, data({}))["sonars.0"], 0);
  const lowered = (deployed: number): VesselSpec => ({ ...spec, gear: { ...spec.gear, sonars: [{ ...sonar, deployed }] } });
  near(vesselPose(lowered(1), data({}))["sonars.0"], sonar.stroke, "all the way down");
  near(vesselPose(lowered(0.4), data({}))["sonars.0"], 0.4 * sonar.stroke, "part of the way");
  // her scene draws it up whatever her recipe says, with that motion; its trunk stays where it is
  const lowest = (b: unknown, s: VesselSpec) =>
    vesselScene(b, s)
      .meshes.filter((m) => m.name === "sonar")
      .map((m) => ({ motion: m.motion, y: Math.min(...m.positions.filter((_, i) => i % 3 === 1)) }));
  const up = lowest(plan, spec);
  assert.deepEqual(up.map((m) => m.motion), [undefined, "sonars.0"]);
  assert.deepEqual(lowest({ ...plan, vessel: lowered(1) }, lowered(1)), up);
});
