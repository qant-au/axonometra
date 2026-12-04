// Axonometra: what a boat's data says of her (vessel-details.ts). Every boat here is made up.

import assert from "node:assert/strict";
import { test } from "node:test";
import { vesselStore, type SignalKDelta, type VesselStore } from "../vessel/state.ts";
import { noDetails } from "../wizard/details.ts";
import { createHass } from "./hass.ts";
import { staticSignals } from "./signals.ts";
import { memoryStore } from "./store.ts";
import { detailsFrom } from "./vessel-details.ts";
import { vesselSignals } from "./vessel-signals.ts";

const values = (rows: Record<string, unknown>): SignalKDelta => ({ updates: [{ timestamp: "2026-01-01T00:00:00Z", values: Object.entries(rows).map(([path, value]) => ({ path, value })) }] });
const meta = (rows: Record<string, Record<string, unknown>>): SignalKDelta => ({ updates: [{ meta: Object.entries(rows).map(([path, value]) => ({ path, value })) }] });
const boat = (rows: Record<string, unknown>, metas: Record<string, Record<string, unknown>> = {}): VesselStore => {
  const store = vesselStore();
  store.apply(values(rows));
  store.apply(meta(metas));
  return store;
};

/** A made-up motor yacht: twin diesels on shafts, a generator, two thrusters, four fuel tanks. */
const YACHT = {
  "": { name: "Example", mmsi: "000000000" },
  "design.length": { overall: 20, waterline: 18 },
  "design.beam": 5.4,
  "design.draft": { current: 1.4, maximum: 1.5 },
  "design.airHeight": 5.9,
  "design.displacement": 40000,
  "tanks.fuel.fuel1.capacity": 0.6,
  "tanks.fuel.fuel1.currentLevel": 0.5,
  "tanks.fuel.fuel2.capacity": 0.6,
  "tanks.fuel.fuel10.currentLevel": 0.2,
  "tanks.fuel.fuel1.type": "diesel",
  "tanks.freshWater.freshWaterPort.capacity": 0.4,
  "tanks.freshWater.freshWaterStarboard.capacity": 0.4,
  "tanks.blackWater.blackWater.currentLevel": 0.1,
  "tanks.wasteWater.wasteWater.capacity": 0.2,
  "propulsion.port.revolutions": 20,
  "propulsion.port.drive.type": "shaft",
  "propulsion.port.fuel.type": "diesel",
  "propulsion.starboard.revolutions": 20,
  "propulsion.starboard.drive.type": "shaft",
  "propulsion.generator1.state": "started",
  "propulsion.bowThruster.state": "stopped",
  "propulsion.sternThruster.state": "stopped",
  "electrical.batteries.house.capacity.nominal": 51840000,
  "electrical.batteries.house.voltage": 26.4,
  "electrical.batteries.start.voltage": 25.6,
  "electrical.chargers.house.voltage": 27,
  "environment.inside.saloon.temperature": 295,
  "environment.inside.engineRoom.temperature": 310,
  "environment.inside.temperature": 294,
  "steering.finStabilisers.port.angle": 0.1,
  "steering.finStabilisers.starboard.angle": -0.1,
};

test("her name and measures are read from her root and her design: length overall before any other, her greatest draft before her draft now", () => {
  const d = detailsFrom(boat(YACHT));
  assert.deepEqual({ name: d.name, mmsi: d.mmsi, length: d.length, beam: d.beam, draft: d.draft, airHeight: d.airHeight, displacement: d.displacement }, { name: "Example", mmsi: "000000000", length: 20, beam: 5.4, draft: 1.5, airHeight: 5.9, displacement: 40000 });
  // a length that is not given overall is her hull's, else her waterline's; a draft with no greatest is the one she has now
  const other = detailsFrom(boat({ "design.length": { waterline: 9, hull: 10 }, "design.draft": { minimum: 0.4, current: 0.6 } }));
  assert.equal(other.length, 10);
  assert.equal(other.draft, 0.6);
  // what her data does not say is not there, and nothing is made up for it
  assert.deepEqual(detailsFrom(boat({ "navigation.speedOverGround": 3 })), noDetails());
  assert.deepEqual(detailsFrom(boat({ "design.beam": "wide", "design.length": { overall: "long" } })), noDetails(), "a measure that is no number is not read");
});

test("her tanks are the things under each tank group, each with its path and its capacity where her data has one", () => {
  const d = detailsFrom(boat(YACHT, { "tanks.fuel.fuel2": { displayName: "Day Tank" } }));
  assert.deepEqual(d.tanks, [
    { id: "fuel.fuel1", fluid: "fuel", path: "tanks.fuel.fuel1", type: "diesel", capacity: 0.6 },
    { id: "fuel.fuel2", fluid: "fuel", path: "tanks.fuel.fuel2", name: "Day Tank", capacity: 0.6 },
    // a tank with a level and no capacity is still a tank of hers; its keys are in the order of their numbers
    { id: "fuel.fuel10", fluid: "fuel", path: "tanks.fuel.fuel10" },
    { id: "freshWater.freshWaterPort", fluid: "freshWater", path: "tanks.freshWater.freshWaterPort", capacity: 0.4 },
    { id: "freshWater.freshWaterStarboard", fluid: "freshWater", path: "tanks.freshWater.freshWaterStarboard", capacity: 0.4 },
    { id: "wasteWater.wasteWater", fluid: "wasteWater", path: "tanks.wasteWater.wasteWater", capacity: 0.2 },
    { id: "blackWater.blackWater", fluid: "blackWater", path: "tanks.blackWater.blackWater" },
  ]);
  // a capacity's unit is carried as its metadata names it, for whoever reads the figure
  const litres = detailsFrom(boat({ "tanks.fuel.main.capacity": 200, "tanks.fuel.main.name": "Main" }, { "tanks.fuel.main.capacity": { units: "L" } }));
  assert.deepEqual(litres.tanks, [{ id: "fuel.main", fluid: "fuel", path: "tanks.fuel.main", name: "Main", capacity: 200, units: "L" }]);
});

test("what is under propulsion is an engine unless its key says generator, thruster or stabiliser; an engine's kind is what her data says of its drive", () => {
  const d = detailsFrom(boat(YACHT, { "propulsion.port": { displayName: "Port Engine" } }));
  assert.deepEqual(d.engines, [
    { id: "port", path: "propulsion.port", name: "Port Engine", kind: "inboard", drive: "shaft", fuel: "diesel" },
    { id: "starboard", path: "propulsion.starboard", kind: "inboard", drive: "shaft" },
  ]);
  assert.deepEqual(d.generators, [{ id: "generator1", path: "propulsion.generator1" }]);
  assert.deepEqual(d.thrusters, [
    { id: "bowThruster", path: "propulsion.bowThruster", at: "bow" },
    { id: "sternThruster", path: "propulsion.sternThruster", at: "stern" },
  ]);
  const kinds = (drive: unknown) => detailsFrom(boat({ "propulsion.main.revolutions": 10, ...(drive === undefined ? {} : { "propulsion.main.drive.type": drive }) })).engines;
  assert.deepEqual(kinds("outboard"), [{ id: "main", path: "propulsion.main", kind: "outboard" }]);
  assert.deepEqual(kinds("saildrive"), [{ id: "main", path: "propulsion.main", kind: "inboard", drive: "saildrive" }]);
  assert.deepEqual(kinds("jet"), [{ id: "main", path: "propulsion.main", kind: "inboard", drive: "jet" }]);
  assert.deepEqual(kinds("pod"), [{ id: "main", path: "propulsion.main", kind: "inboard", drive: "pod" }]);
  // "other" says nothing a plan can draw, and an engine of no stated kind has none: it is not taken for an outboard
  assert.deepEqual(kinds("other"), [{ id: "main", path: "propulsion.main" }]);
  assert.deepEqual(kinds(undefined), [{ id: "main", path: "propulsion.main" }]);
  // its label is its name where no display name is set, and no figure is read out of it
  assert.deepEqual(detailsFrom(boat({ "propulsion.main.label": "Main 110 kW", "propulsion.main.revolutions": 10 })).engines, [{ id: "main", path: "propulsion.main", name: "Main 110 kW" }]);
  assert.deepEqual(detailsFrom(boat({ "propulsion.thruster.state": "stopped" })).thrusters, [{ id: "thruster", path: "propulsion.thruster" }], "a thruster whose key says no end");
});

test("her banks are the batteries, with the capacity her data states; chargers and the rest of her electrics are none", () => {
  const d = detailsFrom(boat(YACHT));
  assert.deepEqual(d.batteries, [
    { id: "house", path: "electrical.batteries.house", capacity: 51840000 },
    { id: "start", path: "electrical.batteries.start" },
  ]);
});

test("her named spaces are the zones inside her that have readings; a reading of the inside as a whole is no zone", () => {
  assert.deepEqual(detailsFrom(boat(YACHT)).zones, [
    { id: "engineRoom", path: "environment.inside.engineRoom" },
    { id: "saloon", path: "environment.inside.saloon" },
  ]);
});

test("a stabiliser is the first key of a path that says so, of the kind that key says; a gyro that is a sensor is none", () => {
  assert.deepEqual(detailsFrom(boat(YACHT)).stabilisers, [{ id: "finStabilisers", path: "steering.finStabilisers", kind: "fins" }]);
  const d = detailsFrom(boat({ "stabilisers.gyro.state": "on", "stabilisers.gyro.speed": 100, "propulsion.gyroStabilizer.state": "started", "sensors.gyro.rate": 0.1, "navigation.finKeel": 1, "stabiliser": 1 }));
  assert.deepEqual(d.stabilisers, [
    { id: "gyroStabilizer", path: "propulsion.gyroStabilizer", kind: "gyro" },
    { id: "stabilisers", path: "stabilisers" },
  ]);
  assert.deepEqual(d.engines, [], "a stabiliser under propulsion is no engine");
});

test("a fact of hers is read from a reading that is lost: her length does not go stale", () => {
  const store = boat(YACHT);
  const before = detailsFrom(store);
  store.stale();
  assert.deepEqual(detailsFrom(store), before);
});

test("the host answers for her details from a boat's signals, and not at all from signals that are no boat's", async () => {
  const state = boat(YACHT);
  const { hass } = await createHass({ store: memoryStore(), signals: vesselSignals(state) });
  assert.deepEqual(await hass.callWS({ type: "axonometra/vessel/details" }), detailsFrom(state));
  for (const signals of [staticSignals({}), undefined]) {
    const plain = await createHass({ store: memoryStore(), signals });
    await assert.rejects(plain.hass.callWS({ type: "axonometra/vessel/details" }), { code: "not_supported" });
  }
});
