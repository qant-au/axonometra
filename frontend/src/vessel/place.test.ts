// Axonometra: a boat's data read into her plan (place.ts). Every boat here is made up.

import assert from "node:assert/strict";
import { test } from "node:test";
import { MARINE_LIBRARY } from "../host/marine.ts";
import { runningId, signalId } from "../host/vessel-signals.ts";
import { examplePlan } from "../plans/examples.ts";
import type { Building } from "../model.ts";
import { noDetails, type EngineDetails, type TankDetails, type TankFluid, type VesselDetails } from "../wizard/details.ts";
import { vesselDefaults, vesselPlan, type VesselBasics } from "../wizard/flow.ts";
import { designFloat, vesselCheck } from "./check.ts";
import { MARINE, RECORDS, componentMass } from "./components.ts";
import { gearCheck } from "./gear-check.ts";
import { drivesOf, enginesOf, proposeAgain } from "./gear-fit.ts";
import { applyReading, chooseItems, itemFor, placeItems, readHerData, tankShapes, tankVolume, type Placing } from "./place.ts";
import { outboardRoom } from "./shell.ts";
import { vesselOf, type VesselSpec } from "./spec.ts";

/** The example cruiser's hull, for the choices that look at her transom. */
const CRUISER = vesselOf(examplePlan("planing-cruiser-12m").building)!;
const details = (d: Partial<VesselDetails>): VesselDetails => ({ ...noDetails(), ...d });

const near = (a: number | null, b: number, text?: string) => assert.ok(a !== null && Math.abs(a - b) < 1e-9, `${text ?? ""} ${a} is not ${b}`);

test("a tank's capacity is cubic metres unless its unit says otherwise, or it is too large to be", () => {
  // a 12 m boat that displaces 9 m³
  const read = (capacity: number | undefined, units?: string, gallon?: "us" | "imperial") => tankVolume({ capacity, units }, 9, gallon);
  assert.deepEqual(read(0.4), { volume: 0.4, read: "si" });
  assert.deepEqual(read(0.4, "m3"), { volume: 0.4, read: "si" });
  assert.deepEqual(read(400, "m3"), { volume: 400, read: "si" }, "a unit that is named is believed, however large");
  // with no unit, more than she displaces cannot be cubic metres: litres
  assert.deepEqual(read(9), { volume: 9, read: "si" });
  near(read(400).volume, 0.4);
  assert.equal(read(400).read, "litres");
  for (const unit of ["L", "l", "litres", "Liter", "dm3"]) {
    near(read(400, unit).volume, 0.4, unit);
    assert.equal(read(400, unit).read, "unit", unit);
  }
  // a gallon that says which
  for (const unit of ["USgal", "US gal", "gal (US)", "US liq gal", "us gallons"]) {
    near(read(100, unit).volume, 0.3785411784, unit);
    assert.equal(read(100, unit).read, "unit", unit);
  }
  for (const unit of ["imp gal", "gal (UK)", "Imperial gallon", "UKgal"]) {
    near(read(100, unit).volume, 0.454609, unit);
    assert.equal(read(100, unit).read, "unit", unit);
  }
  // one that does not is a choice: the US gallon until the other is chosen
  for (const unit of ["gal", "gallons", "Gal."]) {
    near(read(100, unit).volume, 0.3785411784, unit);
    near(read(100, unit, "imperial").volume, 0.454609, unit);
    assert.equal(read(100, unit).read, "gallon", unit);
  }
  // a unit that is none of these is not read, and nothing is made of the figure
  assert.deepEqual(read(100, "kg"), { volume: null, read: "unknown" });
  assert.deepEqual(read(100, "ft3"), { volume: null, read: "unknown" });
  // no capacity, or one that is no size
  assert.deepEqual(read(undefined), { volume: null, read: "none" });
  assert.deepEqual(read(0), { volume: null, read: "none" });
  assert.deepEqual(read(-1, "L"), { volume: null, read: "none" });
});

test("a tank of hers is the library's for what it holds; the library has none for a well, oil, gas or ballast", () => {
  const chosen = chooseItems(
    details({
      tanks: [
        { id: "fuel.a", fluid: "fuel", path: "tanks.fuel.a", name: "Main", type: "petrol", capacity: 0.2 },
        { id: "fuel.b", fluid: "fuel", path: "tanks.fuel.b", capacity: 300 },
        { id: "freshWater.a", fluid: "freshWater", path: "tanks.freshWater.a", capacity: 50, units: "gal" },
        { id: "wasteWater.a", fluid: "wasteWater", path: "tanks.wasteWater.a", capacity: 80, units: "L" },
        { id: "blackWater.a", fluid: "blackWater", path: "tanks.blackWater.a" },
        { id: "liveWell.a", fluid: "liveWell", path: "tanks.liveWell.a", capacity: 0.1 },
        { id: "gas.a", fluid: "gas", path: "tanks.gas.a", capacity: 12, units: "kg" },
      ],
    }),
    CRUISER,
    9,
  );
  assert.deepEqual(
    chosen.map((c) => [c.thing, c.item, c.volume === null || c.volume === undefined ? c.volume : Math.round(c.volume * 1e6) / 1e6, c.notes.join(" ")]),
    [
      ["tanks.fuel.a", "fuel_tank_petrol", 0.2, ""],
      // no fuel said by the tank or by an engine: diesel, and the report says so; 300 with no unit is litres
      ["tanks.fuel.b", "fuel_tank_diesel", 0.3, "litres fuel"],
      ["tanks.freshWater.a", "fresh_water_tank", 0.189271, "gallon"],
      ["tanks.wasteWater.a", "grey_water_tank", 0.08, "unit"],
      ["tanks.blackWater.a", "black_water_tank", null, "none"],
      ["tanks.liveWell.a", null, 0.1, "library"],
      ["tanks.gas.a", null, null, "library"],
    ],
  );
  assert.equal(chosen[0].name, "Main");
  assert.ok(chosen.every((c) => c.kind === "tank"));
  near(chooseItems(details({ tanks: [{ id: "freshWater.a", fluid: "freshWater", capacity: 50, units: "gal" }] }), CRUISER, 9, "imperial")[0].volume!, 0.2273045);
});

test("what a fuel tank holds, where it does not say: what her engines burn, else petrol for outboards alone and diesel otherwise", () => {
  const fuel = (engines: VesselDetails["engines"]) => chooseItems(details({ tanks: [{ id: "fuel.a", fluid: "fuel", capacity: 0.1 }], engines }), CRUISER, 9)[0];
  assert.deepEqual([fuel([{ id: "a", kind: "inboard", fuel: "petrol" }]).item, fuel([{ id: "a", kind: "inboard", fuel: "petrol" }]).notes], ["fuel_tank_petrol", []], "her engine says");
  assert.deepEqual([fuel([{ id: "a", fuel: "diesel" }, { id: "b" }]).item, fuel([{ id: "a", fuel: "diesel" }, { id: "b" }]).notes], ["fuel_tank_diesel", []], "one of her engines says");
  // engines that burn different fuels do not settle it
  assert.deepEqual(fuel([{ id: "a", kind: "outboard", fuel: "petrol" }, { id: "b", kind: "inboard", fuel: "diesel" }]).notes, ["fuel"]);
  assert.equal(fuel([{ id: "a", kind: "outboard" }, { id: "b", kind: "outboard" }]).item, "fuel_tank_petrol");
  assert.equal(fuel([{ id: "a", kind: "outboard" }, { id: "b", kind: "inboard" }]).item, "fuel_tank_diesel");
  assert.equal(fuel([{ id: "a" }]).item, "fuel_tank_diesel");
  assert.equal(fuel([]).item, "fuel_tank_diesel", "a boat with no engine in her data");
  assert.deepEqual(fuel([{ id: "a", fuel: "electric" }]).notes, ["fuel"], "a fuel that goes in no tank says nothing of the tank");
});

test("an engine, a generator and a battery are the library's nearest to a stated figure, and with none the smallest; an engine is an outboard only where her data says so", () => {
  const chosen = chooseItems(
    details({
      engines: [
        { id: "port", path: "propulsion.port", name: "Port" },
        { id: "wing", path: "propulsion.wing", kind: "inboard", drive: "saildrive" },
        { id: "aux", path: "propulsion.aux", kind: "outboard" },
        { id: "big", kind: "inboard", power: 100000 },
        { id: "kicker", kind: "outboard", power: 30000 },
      ],
      generators: [{ id: "generator1", path: "propulsion.generator1" }, { id: "genset2", power: 8000 }, { id: "gen3", power: 40000 }],
      batteries: [
        { id: "start", path: "electrical.batteries.start" },
        { id: "house", path: "electrical.batteries.house", capacity: 51840000 },
        { id: "aux", capacity: 9000000 },
        { id: "small", capacity: 4600000 },
      ],
    }),
    CRUISER,
    9,
  );
  assert.deepEqual(
    chosen.map((c) => [c.thing, c.kind, c.item, c.notes.join(" ")]),
    [
      ["propulsion.port", "engine", "inboard_21kw", "kind smallest"],
      ["propulsion.wing", "engine", "inboard_21kw", "smallest"],
      ["propulsion.aux", "engine", "outboard_147kw", "smallest"],
      ["propulsion.big", "engine", "inboard_110kw", ""],
      ["propulsion.kicker", "engine", "outboard_37kw", ""],
      ["propulsion.generator1", "generator", "generator_4kw", "smallest"],
      ["propulsion.genset2", "generator", "generator_7kw", ""],
      ["propulsion.gen3", "generator", "generator_17kw", ""],
      ["electrical.batteries.start", "battery", "battery_agm_105ah", "smallest"],
      // 14.4 kWh is more than the library's largest bank holds: the largest
      ["electrical.batteries.house", "battery", "battery_bank_4", ""],
      // of two that hold the same, the first the library has
      ["electrical.batteries.aux", "battery", "battery_agm_210ah", ""],
      ["electrical.batteries.small", "battery", "battery_lfp_100ah", ""],
    ],
  );
  assert.deepEqual(chooseItems(noDetails(), CRUISER, 9), []);
});

test("the library's generators and batteries have their makers' boxes in their records, where the pack takes them from; a battery holds its ampere-hours at its voltage", () => {
  const sized = Object.entries(RECORDS).filter(([, r]) => r.kind === "generator" || r.kind === "battery");
  assert.equal(sized.length, 8);
  for (const [id, r] of sized) {
    assert.ok(r.size?.every((v) => v > 0), id);
    assert.deepEqual(MARINE_LIBRARY.items.find((it) => it.id === id)!.size, r.size, id);
  }
  assert.equal(RECORDS.battery_agm_105ah.energy, 105 * 12 * 3600);
  assert.equal(RECORDS.battery_lfp_100ah.energy, 100 * 12.8 * 3600);
  assert.equal(RECORDS.battery_bank_4.energy, 4 * RECORDS.battery_agm_105ah.energy!);
  assert.equal(RECORDS.battery_bank_2.energy, RECORDS.battery_agm_210ah.energy);
});

// ——— a place for each ———

const tank = (fluid: TankFluid, key: string, capacity?: number): TankDetails => ({ id: `${fluid}.${key}`, fluid, path: `tanks.${fluid}.${key}`, capacity });
const engine = (id: string, more: Partial<EngineDetails> = {}): EngineDetails => ({ id, path: `propulsion.${id}`, ...more });
const bank = (id: string) => ({ id, path: `electrical.batteries.${id}` });

/** Five made-up boats: the hull type each is drawn on, her size where it is not the type's own, and what her data has. */
const BOATS: Record<string, { hull: string; measures?: Partial<VesselBasics>; data: Partial<VesselDetails> }> = {
  open: { hull: "fishing-boat-6.5m", data: { engines: [engine("main", { kind: "outboard" })], tanks: [tank("fuel", "main", 0.12)], batteries: [bank("start")] } },
  sloop: {
    hull: "fin-keel-sloop",
    data: { engines: [engine("main", { kind: "inboard", drive: "saildrive", fuel: "diesel" })], tanks: [tank("fuel", "main", 0.1), tank("freshWater", "bow", 0.2), tank("blackWater", "holding", 0.06)], batteries: [bank("house"), bank("start")] },
  },
  cruiser: {
    hull: "planing-cruiser",
    data: { engines: [engine("port"), engine("starboard")], tanks: [tank("fuel", "port", 0.4), tank("fuel", "starboard", 0.4), tank("freshWater", "main", 0.3), tank("blackWater", "main", 0.08)], batteries: [bank("house")] },
  },
  yacht: {
    hull: "semi-displacement-cruiser",
    measures: { length: 20, beam: 5.4, draft: 1.5 },
    data: {
      engines: [engine("port"), engine("starboard")],
      generators: [{ id: "generator1", path: "propulsion.generator1" }],
      tanks: [...[1, 2, 3, 4].map((n) => tank("fuel", `fuel${n}`, 0.6)), tank("freshWater", "freshWaterPort", 0.7), tank("freshWater", "freshWaterStarboard", 0.7), tank("wasteWater", "wasteWater", 0.35), tank("blackWater", "blackWater", 0.2)],
      batteries: [bank("house"), bank("start")],
    },
  },
  catamaran: {
    hull: "catamaran",
    data: { engines: [engine("port", { kind: "inboard" }), engine("starboard", { kind: "inboard" })], tanks: [tank("fuel", "port", 0.2), tank("fuel", "starboard", 0.2), tank("freshWater", "port", 0.25), tank("freshWater", "starboard", 0.25)], batteries: [bank("house")] },
  },
};

/** One of the boats as a plan with nothing on it, or with the engines her hull type comes with, and what her data has. */
function boat(name: keyof typeof BOATS, engines = 0) {
  const { hull, measures, data } = BOATS[name];
  const basics = { ...vesselDefaults(hull), ...measures };
  const plan = vesselPlan({ ...basics, engines: engines || 0 });
  return { plan, spec: plan.vessel, details: details(data) };
}

/** A plan with what a placing adds and moves, and her recipe with her outboards counted. */
function landed(plan: Building & { vessel: VesselSpec }, placing: Placing): Building & { vessel: VesselSpec } {
  const out = structuredClone(plan);
  for (const f of out.floors) {
    for (const it of f.furniture) Object.assign(it, placing.moved.find((m) => m.item === it.id)?.fix);
    f.furniture.push(...placing.added.filter((a) => a.floor === f.id).map((a) => a.item));
  }
  if (placing.outboards !== undefined) out.vessel.outboards = placing.outboards;
  return out;
}

test("a tank's box holds what it is to hold, in every shape it is tried in; the first is the library's own shape", () => {
  for (const volume of [0.02, 0.1, 0.615, 3]) {
    const shapes = tankShapes(volume);
    assert.equal(shapes.length, 15);
    for (const [w, d, h] of shapes) assert.ok(Math.abs(w * d * h - volume) / volume < 1e-3, `${volume}: ${w} x ${d} x ${h}`);
    assert.equal(new Set(shapes.map((s) => s.join())).size, 15, "each its own shape");
  }
  assert.deepEqual(tankShapes(0.1)[0], [1, 0.5, 0.2]);
  assert.deepEqual(tankShapes(0.8)[0], [2, 1, 0.4]);
});

test("each of five boats lands with nothing left off and nothing for the placement check to say: tanks under her sole, a pair side by side, her engines where the wizard beds them", () => {
  for (const name of Object.keys(BOATS)) {
    const { plan, spec, details: d } = boat(name);
    const chosen = chooseItems(d, spec, designFloat(spec).volume);
    const placing = placeItems(plan, spec, chosen);
    assert.deepEqual(placing.left, [], `${name}: nothing is left off`);
    assert.equal(placing.added.length, chosen.length, name);
    const after = landed(plan, placing);
    assert.deepEqual(vesselCheck(after, after.vessel), [], `${name}: the placement check has nothing to say`);
    const bilge = plan.floors.find((f) => f.id === "deck_bilge")!;
    for (const a of placing.added) {
      assert.equal(a.item.id, itemFor(a.thing), a.thing);
      const kind = RECORDS[a.item.type.slice(MARINE.length)].kind;
      if (kind !== "tank") continue;
      assert.equal(a.floor, "deck_bilge", `${name}: ${a.thing} is on her bilge level`);
      assert.ok((a.item.mount_y ?? 0) + a.item.h <= bilge.height + 1e-9, `${name}: ${a.thing} is wholly under her sole`);
      const held = chosen.find((c) => c.thing === a.thing)!.volume!;
      assert.ok(Math.abs(a.item.w * a.item.d * a.item.h - held) / held < 1e-3, `${name}: ${a.thing} holds what her data says`);
    }
    // her engines stand where the wizard beds as many on this hull
    const engines = d.engines.filter((e) => e.kind !== "outboard");
    if (engines.length) {
      const bedded = vesselPlan({ ...vesselDefaults(BOATS[name].hull), ...BOATS[name].measures, engine: "inboard", engines: engines.length }).floors.flatMap((f) => f.furniture);
      const mine = placing.added.filter((a) => a.thing.startsWith("propulsion.") && a.item.type.includes("inboard"));
      assert.deepEqual(mine.map((a) => [a.item.x, a.item.z, a.item.mount_y ?? 0]).sort(), bedded.map((it) => [it.x, it.z, it.mount_y ?? 0]).sort(), `${name}: her engines`);
    }
  }
});

test("a pair named port and starboard stands each on its side, the one the other's mirror; one tank alone stands at her centre of buoyancy", () => {
  const at = (name: keyof typeof BOATS) => {
    const { plan, spec, details: d } = boat(name);
    return { spec, on: new Map(placeItems(plan, spec, chooseItems(d, spec, designFloat(spec).volume)).added.map((a) => [a.thing, a.item])) };
  };
  const cruiser = at("cruiser");
  const [port, starboard] = [cruiser.on.get("tanks.fuel.port")!, cruiser.on.get("tanks.fuel.starboard")!];
  assert.ok(port.z + port.d / 2 <= 1e-9 && starboard.z - starboard.d / 2 >= -1e-9, "each wholly on its side");
  assert.deepEqual([starboard.x, starboard.z, starboard.w, starboard.d, starboard.h], [port.x, -port.z, port.w, port.d, port.h]);
  const yacht = at("yacht");
  const [wp, ws] = [yacht.on.get("tanks.freshWater.freshWaterPort")!, yacht.on.get("tanks.freshWater.freshWaterStarboard")!];
  assert.deepEqual([ws.x, ws.z], [wp.x, -wp.z]);
  assert.ok(wp.z < 0);
  // her largest tanks are nearest her centre of buoyancy, and her tanks' weight, full, lies near it along her
  const { lcb, lwl } = designFloat(yacht.spec);
  assert.ok(Math.abs(wp.x - lcb) < lwl / 40, `${wp.x} against ${lcb}`);
  const tanks = [...yacht.on.values()].filter((it) => it.type.includes("tank"));
  const [mass, moment] = tanks.reduce(([m, mx], it) => [m + componentMass(it)!, mx + componentMass(it)! * (it.x - lcb)], [0, 0]);
  assert.ok(Math.abs(moment / mass) < lwl / 20, `her tanks' weight lies ${moment / mass} m from her centre of buoyancy`);
  // a catamaran's pair stands one in each hull, on its centre line
  const cat = at("catamaran");
  const [cp, cs] = [cat.on.get("tanks.freshWater.port")!, cat.on.get("tanks.freshWater.starboard")!];
  assert.deepEqual([cs.x, cs.z], [cp.x, -cp.z]);
  assert.ok(cp.z < -1, "in her port hull");
  // a boat with two pairs and two tanks alone: each pair stands abreast, and the rest balance them along her
  const two = vesselPlan({ ...vesselDefaults("fin-keel-sloop"), length: 16, beam: 4.8, draft: 2.3, engines: 0 });
  const pairs = details({ tanks: [tank("fuel", "port", 0.38), tank("fuel", "starboard", 0.38), tank("freshWater", "port", 0.3), tank("freshWater", "starboard", 0.3), tank("wasteWater", "grey", 0.15), tank("blackWater", "black", 0.09)] });
  const placed = placeItems(two, two.vessel, chooseItems(pairs, two.vessel, designFloat(two.vessel).volume));
  assert.deepEqual(placed.left, []);
  const stood = new Map(placed.added.map((a) => [a.thing, a.item]));
  for (const fluid of ["fuel", "freshWater"]) {
    const [p, sb] = [stood.get(`tanks.${fluid}.port`)!, stood.get(`tanks.${fluid}.starboard`)!];
    assert.deepEqual([sb.x, sb.z, sb.w, sb.d, sb.h, sb.mount_y], [p.x, -p.z, p.w, p.d, p.h, p.mount_y], `${fluid}: the pair stands abreast`);
    assert.ok(p.z < 0);
  }
  assert.deepEqual(vesselCheck(landed(two, placed), two.vessel), []);
  const open = at("open");
  const fuel = open.on.get("tanks.fuel.main")!;
  assert.ok(Math.abs(fuel.x - designFloat(open.spec).lcb) < designFloat(open.spec).lwl / 40 && fuel.z === 0);
});

test("a tank that stands nowhere under her sole is left off and named, its box no smaller; the rest still land", () => {
  const { plan, spec, details: d } = boat("open");
  const chosen = chooseItems({ ...d, tanks: [...d.tanks, tank("freshWater", "huge", 1.2)] }, spec, designFloat(spec).volume);
  const placing = placeItems(plan, spec, chosen);
  assert.deepEqual(placing.left.map((c) => c.thing), ["tanks.freshWater.huge"]);
  assert.equal(placing.added.length, chosen.length - 1);
  assert.deepEqual(vesselCheck(landed(plan, placing), landed(plan, placing).vessel), []);
  // nothing is put where another thing of the level is, over it or under it
  const boxes = placing.added.filter((a) => a.floor === "deck_bilge").map((a) => a.item);
  for (const a of boxes) for (const b of boxes) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 1e-9 || Math.abs(a.z - b.z) >= (a.d + b.d) / 2 - 1e-9, `${a.id} and ${b.id}`);
});

test("outboards hang on her transom's mounts, shared out again with those she has; one more than her transom takes is left off", () => {
  // an open boat with nothing on her: two from her data hang where the wizard hangs two, port and starboard by their keys
  const { plan, spec } = boat("open");
  const two = chooseItems(details({ engines: [engine("starboard", { kind: "outboard" }), engine("port", { kind: "outboard" })] }), spec, 1);
  const placing = placeItems(plan, spec, two);
  assert.equal(placing.outboards, 2);
  const wizard = vesselPlan({ ...vesselDefaults("fishing-boat-6.5m"), engines: 2 }).floors.flatMap((f) => f.furniture);
  const hung = new Map(placing.added.map((a) => [a.thing, a.item]));
  assert.deepEqual([hung.get("propulsion.port"), hung.get("propulsion.starboard")].map((it) => [it!.x, it!.z, it!.mount_y]), wizard.sort((a, b) => a.z - b.z).map((it) => [it.x, it.z, it.mount_y]));
  assert.ok(hung.get("propulsion.port")!.z < 0);
  assert.ok(placing.added.every((a) => a.floor === "deck_sole"));
  assert.deepEqual(vesselCheck(landed(plan, placing), landed(plan, placing).vessel), []);

  // one on her plan already and one more from her data: her transom is cut for two, and the one she has moves over
  const one = vesselPlan({ ...vesselDefaults("fishing-boat-6.5m"), engines: 1 });
  const more = placeItems(one, one.vessel, chooseItems(details({ engines: [engine("starboard", { kind: "outboard" })] }), one.vessel, 1));
  assert.equal(more.outboards, 2);
  assert.equal(more.added.length, 1);
  assert.deepEqual(more.moved.map((m) => m.item), [one.floors.flatMap((f) => f.furniture)[0].id]);
  assert.ok(more.moved[0].fix.z! < 0 && more.added[0].item.z > 0, "hers to port, the one added to starboard as its key says");
  assert.deepEqual(vesselCheck(landed(one, more), landed(one, more).vessel), []);
  assert.deepEqual(vesselCheck(one, one.vessel), [], "the plan itself is as it was");

  // more than her transom takes
  const room = outboardRoom(spec);
  const many = placeItems(plan, spec, chooseItems(details({ engines: Array.from({ length: room + 1 }, (_, i) => engine(`e${i}`, { kind: "outboard" })) }), spec, 1));
  assert.equal(many.outboards, room);
  assert.equal(many.added.length, room);
  assert.equal(many.left.length, 1);
});

test("what is on her plan is stood clear of: an engine from her data beside the one she has, a tank clear of both", () => {
  const { spec, details: d } = boat("cruiser");
  const plan = vesselPlan({ ...vesselDefaults("planing-cruiser"), engines: 1 });
  const before = JSON.stringify(plan);
  const placing = placeItems(plan, spec, chooseItems({ ...d, engines: [engine("starboard")] }, spec, designFloat(spec).volume));
  assert.equal(JSON.stringify(plan), before, "placing changes nothing of her plan");
  assert.deepEqual(placing.left, []);
  assert.deepEqual(vesselCheck(landed(plan, placing), landed(plan, placing).vessel), []);
  assert.deepEqual(placeItems(plan, spec, []), { added: [], moved: [], left: [] });
  assert.equal(placeItems({ floors: [] }, spec, chooseItems(d, spec, 9)).left.length, 7, "a plan with no level has no place for anything");
});

// ——— the reading ———

/** Her data as the host's signals: a path's own, and for a key under propulsion the one that says whether it runs. */
const signals = (...paths: string[]) => Object.fromEntries(paths.map((p) => [/^propulsion\.[^.]+$/.test(p) ? runningId(p) : signalId(p), { attributes: { signalk_path: p } }]));
/** The signals a boat's data has for what it says she carries: each tank's level, each engine and generator, each bank's charge. */
const signalsOf = (d: VesselDetails) => signals(...d.tanks.map((t) => `${t.path}.currentLevel`), ...[...d.engines, ...d.generators].map((e) => e.path!), ...d.batteries.map((b) => `${b.path}.capacity.stateOfCharge`));
const itemsOf = (plan: Building) => plan.floors.flatMap((f) => f.furniture);

test("reading her data lands each of five boats, every item linked to its thing and her gear proposed for her engines; read again there is nothing to do, and applied again nothing is added twice", () => {
  for (const name of Object.keys(BOATS)) {
    const { plan, spec, details: d } = boat(name);
    const states = signalsOf(d);
    const before = JSON.stringify(plan);
    const reading = readHerData(plan, spec, d, states);
    assert.equal(JSON.stringify(plan), before, `${name}: a reading changes nothing`);
    assert.ok(reading.changes, name);
    assert.deepEqual([reading.here, reading.placing.left, reading.links], [[], [], []], name);

    const next = structuredClone(plan);
    applyReading(next, reading);
    assert.deepEqual(vesselCheck(next, next.vessel), [], `${name}: the placement check has nothing to say`);
    assert.equal(itemsOf(next).length, reading.chosen.length, name);
    for (const c of reading.chosen) {
      const binds = Object.values(itemsOf(next).find((it) => it.id === itemFor(c.thing))!.binds ?? {});
      assert.ok(binds.length > 0, `${name}: ${c.thing} is linked`);
      for (const id of binds) assert.ok(states[id].attributes.signalk_path.startsWith(c.thing), `${name}: ${c.thing} reads its own thing`);
    }
    // her gear is what the wizard proposes for as many inboards on this hull, and her transom is cut for her outboards
    const inboards = d.engines.filter((e) => e.kind !== "outboard").length;
    const wizard = vesselPlan({ ...vesselDefaults(BOATS[name].hull), ...BOATS[name].measures, engine: inboards ? "inboard" : "outboard", engines: d.engines.length });
    assert.deepEqual(drivesOf(next.vessel.gear).map((drive) => drive.kind), drivesOf(wizard.vessel.gear).map((drive) => drive.kind), `${name}: her drives`);
    assert.equal(next.vessel.outboards, wizard.vessel.outboards, `${name}: her outboards`);
    assert.deepEqual(gearCheck(next.vessel), gearCheck(wizard.vessel), `${name}: the gear check`);

    const again = readHerData(next, next.vessel, d, states);
    assert.equal(again.changes, false, `${name}: read again`);
    assert.deepEqual([again.placing.added, again.placing.moved, again.links], [[], [], []], name);
    assert.deepEqual(again.here.map((h) => [h.thing, h.item]), reading.chosen.map((c) => [c.thing, itemFor(c.thing)]), name);
    assert.equal(again.vessel, next.vessel, `${name}: her recipe is left as it is`);
    const twice = structuredClone(next);
    applyReading(twice, again);
    applyReading(twice, reading);
    assert.deepEqual(twice, next, `${name}: applied again`);
  }
});

test("what is on her plan already is hers by its link, made or still to make, and is not added again; a thing with no reading is known again by the item a reading added", () => {
  // a cruiser with the wizard's two inboards, not yet linked: they are her data's two engines
  const d = boat("cruiser").details;
  const plan = vesselPlan({ ...vesselDefaults("planing-cruiser"), engines: 2 });
  const [port, starboard] = itemsOf(plan).sort((a, b) => a.z - b.z);
  const reading = readHerData(plan, plan.vessel, d, signalsOf(d));
  assert.deepEqual(reading.here.map((h) => [h.thing, h.item]), [["propulsion.port", port.id], ["propulsion.starboard", starboard.id]]);
  assert.deepEqual(reading.links.map((l) => [l.item, l.thing]), [[port.id, "propulsion.port"], [starboard.id, "propulsion.starboard"]]);
  assert.deepEqual(reading.placing.added.map((a) => a.thing).sort(), ["electrical.batteries.house", "tanks.blackWater.main", "tanks.freshWater.main", "tanks.fuel.port", "tanks.fuel.starboard"]);
  const next = structuredClone(plan);
  applyReading(next, reading);
  assert.equal(itemsOf(next).length, 7);
  assert.deepEqual(itemsOf(next).find((it) => it.id === port.id)!.binds, { running: runningId("propulsion.port") });
  assert.deepEqual(vesselCheck(next, next.vessel), []);
  assert.equal(readHerData(next, next.vessel, d, signalsOf(d)).changes, false);

  // with no signal of hers at all, nothing on her plan is known to be hers: all of it is added, with no link, and
  // read again each is known by its item
  const bare = readHerData(plan, plan.vessel, d, {});
  assert.deepEqual([bare.here, bare.links], [[], []]);
  assert.equal(bare.placing.added.length + bare.placing.left.length, 7);
  assert.ok(bare.placing.added.every((a) => !a.item.binds));
  const added = structuredClone(plan);
  applyReading(added, bare);
  const then = readHerData(added, added.vessel, d, {});
  assert.equal(then.changes, false);
  assert.deepEqual(then.here.map((h) => h.item), bare.placing.added.map((a) => a.item.id).sort((a, b) => then.chosen.findIndex((c) => itemFor(c.thing) === a) - then.chosen.findIndex((c) => itemFor(c.thing) === b)));
});

test("her gear is asked for the thrusters and fins her data has and she has not, and never for less; what no proposal has is named and not drawn", () => {
  const plan = vesselPlan({ ...vesselDefaults("semi-displacement-cruiser"), length: 20, beam: 5.4, draft: 1.5 });
  const read = (d: Partial<VesselDetails>, p: Building & { vessel: VesselSpec } = plan) => readHerData(p, p.vessel, details(d), {});
  const thruster = (id: string, at?: "bow" | "stern") => ({ id, path: `propulsion.${id}`, at });
  const fin = (id: string) => ({ id, kind: "fins" as const });

  let r = read({ thrusters: [thruster("bowThruster", "bow")] });
  assert.deepEqual([r.wants, r.skipped, r.changes], [{ thrusters: "bow" }, [], true]);
  assert.equal(r.vessel.gear?.thrusters?.length, 1);
  assert.equal(plan.vessel.gear?.thrusters, undefined, "her plan is as it was");
  for (const pair of [[thruster("bowThruster", "bow"), thruster("sternThruster", "stern")], [thruster("thruster1"), thruster("thruster2")]]) {
    r = read({ thrusters: pair });
    assert.deepEqual(r.wants, { thrusters: "both" });
    assert.equal(r.vessel.gear?.thrusters?.length, 2);
  }
  // a thruster at her stern alone is no part of a proposal
  r = read({ thrusters: [thruster("sternThruster", "stern")] });
  assert.deepEqual([r.wants, r.skipped, r.changes], [{}, ["propulsion.sternThruster"], false]);
  assert.equal(r.vessel, plan.vessel);

  r = read({ stabilisers: [fin("stabiliser")] });
  assert.deepEqual(r.wants, { fins: 2 });
  assert.equal(r.vessel.gear?.fins?.length, 2);
  assert.deepEqual(read({ stabilisers: [1, 2, 3, 4].map((n) => fin(`fin${n}`)) }).wants, { fins: 4 });
  r = read({ stabilisers: [{ id: "gyro", kind: "gyro" }, { id: "stabiliser" }] });
  assert.deepEqual([r.wants, r.skipped, r.changes], [{}, ["gyro", "stabiliser"], false]);

  // she has both thrusters and four fins: her data's one thruster and one pair ask for nothing
  const fitted = structuredClone(plan);
  fitted.vessel.gear = proposeAgain(fitted.vessel, enginesOf(fitted), { thrusters: "both", fins: 4 });
  r = read({ thrusters: [thruster("bowThruster", "bow")], stabilisers: [fin("stabiliser")] }, fitted);
  assert.deepEqual([r.wants, r.skipped, r.changes], [{}, [], false]);
  // and with a bow thruster, her data's two ask for the other
  fitted.vessel.gear = proposeAgain(fitted.vessel, enginesOf(fitted), { thrusters: "bow", fins: undefined });
  assert.deepEqual(read({ thrusters: [thruster("bowThruster", "bow")] }, fitted).wants, {});
  assert.deepEqual(read({ thrusters: [thruster("bowThruster", "bow"), thruster("sternThruster", "stern")] }, fitted).wants, { thrusters: "both" });

  // a catamaran is given neither
  r = read({ thrusters: [thruster("bowThruster", "bow")], stabilisers: [fin("stabiliser")] }, boat("catamaran").plan);
  assert.deepEqual([r.wants, r.skipped, r.changes], [{}, ["propulsion.bowThruster", "stabiliser"], false]);
});

test("her gear is asked for no more than a proposal gives her: a thruster or a fin her hull has no place for is named, and read again nothing is asked", () => {
  type Plan = Building & { vessel: VesselSpec };
  const thrusters = [
    { id: "bowThruster", path: "propulsion.bowThruster", at: "bow" as const },
    { id: "sternThruster", path: "propulsion.sternThruster", at: "stern" as const },
  ];
  // the example cruiser has a thruster at her bow, and a proposal gives her none at her stern: that much is the premise
  const cruiser = examplePlan("planing-cruiser-12m").building as Plan;
  assert.equal(cruiser.vessel.gear?.thrusters?.length, 1);
  assert.equal(proposeAgain(cruiser.vessel, enginesOf(cruiser), { thrusters: "both" }).thrusters?.length, 1);
  let r = readHerData(cruiser, cruiser.vessel, details({ thrusters }), {});
  assert.deepEqual([r.wants, r.skipped, r.changes], [{}, ["propulsion.sternThruster"], false]);
  assert.equal(r.vessel, cruiser.vessel);

  // the example open boat has neither, and a proposal gives her one thruster and no fin
  const open = examplePlan("fishing-boat-6.5m").building as Plan;
  assert.deepEqual([open.vessel.gear?.thrusters, open.vessel.gear?.fins], [undefined, undefined]);
  const hers = details({ thrusters, stabilisers: [{ id: "stabiliser", kind: "fins" }] });
  r = readHerData(open, open.vessel, hers, {});
  assert.deepEqual([r.wants, r.skipped, r.changes], [{ thrusters: "bow" }, ["propulsion.sternThruster", "stabiliser"], true]);
  assert.deepEqual([r.vessel.gear?.thrusters?.length, r.vessel.gear?.fins], [1, undefined]);
  const next = structuredClone(open);
  applyReading(next, r);
  r = readHerData(next, next.vessel, hers, {});
  assert.deepEqual([r.wants, r.skipped, r.changes], [{}, ["propulsion.sternThruster", "stabiliser"], false]);
  assert.equal(r.vessel, next.vessel);
});

test("what the library has no item for, and what has no place, are left off and named, the first before the second", () => {
  const { plan, spec, details: d } = boat("open");
  const reading = readHerData(plan, spec, { ...d, tanks: [...d.tanks, tank("freshWater", "huge", 1.2), tank("liveWell", "well", 0.05)] }, {});
  assert.deepEqual(reading.placing.left.map((c) => [c.thing, c.item]), [["tanks.liveWell.well", null], ["tanks.freshWater.huge", "fresh_water_tank"]]);
  assert.equal(reading.placing.added.length, 3);
  const next = structuredClone(plan);
  applyReading(next, reading);
  assert.deepEqual(vesselCheck(next, next.vessel), []);
  assert.equal(next.vessel.outboards, 1);
});
