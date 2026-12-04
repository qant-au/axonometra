// Axonometra: a boat's data read into her plan (place.ts). Every boat here is made up.

import assert from "node:assert/strict";
import { test } from "node:test";
import { MARINE_LIBRARY } from "../host/marine.ts";
import { examplePlan } from "../plans/examples.ts";
import { noDetails, type VesselDetails } from "../wizard/details.ts";
import { RECORDS } from "./components.ts";
import { chooseItems, tankVolume } from "./place.ts";
import { vesselOf } from "./spec.ts";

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
