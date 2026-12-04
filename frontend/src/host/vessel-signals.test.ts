import assert from "node:assert/strict";
import { test } from "node:test";
import { examplePlan } from "../plans/examples.ts";
import { exportFile, parseExport } from "../transfer.ts";
import { vesselStore, type SignalKDelta } from "../vessel/state.ts";
import { NOTIFICATIONS_ID, runningId, signalId, vesselSignals } from "./vessel-signals.ts";

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const values = (rows: Record<string, unknown>, timestamp?: string): SignalKDelta => ({ updates: [{ timestamp, values: Object.entries(rows).map(([path, value]) => ({ path, value })) }] });
const meta = (rows: Record<string, Record<string, unknown>>): SignalKDelta => ({ updates: [{ meta: Object.entries(rows).map(([path, value]) => ({ path, value })) }] });

test("a path's signal is named like an entity: one dot, lower case, its capitals split", () => {
  assert.equal(signalId("tanks.fuel.port.currentLevel"), "sensor.sk_tanks_fuel_port_current_level");
  assert.equal(signalId("navigation.attitude.roll"), "sensor.sk_navigation_attitude_roll");
  assert.equal(signalId("electrical.batteries.house.capacity.stateOfCharge"), "sensor.sk_electrical_batteries_house_capacity_state_of_charge");
  assert.equal(signalId("tanks.freshWater.0.currentLevel"), "sensor.sk_tanks_fresh_water_0_current_level");
  assert.equal(runningId("propulsion.port"), "binary_sensor.sk_propulsion_port_running");
});

test("a link to a signal is cleared by a shareable export and kept by a full one; a raw path would be carried along", () => {
  const { building } = examplePlan("planing-cruiser-12m");
  const tank = building.floors.flatMap((f) => f.furniture).find((i) => i.type.includes("fuel_tank"))!;
  tank.binds = { level: signalId("tanks.fuel.port.currentLevel"), state: runningId("propulsion.port"), raw: "tanks.fuel.port.currentLevel" };
  assert.ok(JSON.stringify(exportFile(building, false)).includes("sensor.sk_tanks_fuel_port_current_level"), "the full export keeps the link");
  const shared = JSON.stringify(exportFile(building, true));
  assert.ok(!shared.includes(".sk_"), "the shareable export has no link");
  assert.ok(shared.includes("tanks.fuel.port.currentLevel"), "a raw path does not read as a link");
  const again = parseExport(shared)
    .floors.flatMap((f) => f.furniture)
    .find((i) => i.type.includes("fuel_tank"))!;
  assert.deepEqual(again.binds, { level: null, state: null, raw: "tanks.fuel.port.currentLevel" });
});

test("a reading: its state, its SI value, its units, its name and its zone; a ratio as a percentage", () => {
  const store = vesselStore();
  store.apply(meta({ "tanks.fuel.port.currentLevel": { units: "ratio", displayName: "Port fuel", zones: [{ upper: 0.2, state: "warn" }] }, "propulsion.port.coolantTemperature": { units: "K", description: "Coolant" } }));
  store.apply(values({ "tanks.fuel.port.currentLevel": 0.6234, "propulsion.port.coolantTemperature": 353.15, "steering.autopilot.state": "auto", "electrical.switches.bilgePump.state": true }, "2020-01-01T00:00:00.000Z"));
  const s = vesselSignals(store).states();
  const level = s["sensor.sk_tanks_fuel_port_current_level"];
  assert.equal(level.state, "62.34");
  assert.deepEqual(level.attributes, { friendly_name: "Port fuel", signalk_path: "tanks.fuel.port.currentLevel", signalk_value: 0.6234, unit_of_measurement: "%", signalk_units: "ratio" });
  assert.equal(level.last_updated, "2020-01-01T00:00:00.000Z");
  const coolant = s["sensor.sk_propulsion_port_coolant_temperature"];
  assert.deepEqual([coolant.state, coolant.attributes.unit_of_measurement, coolant.attributes.friendly_name], ["353.15", "K", "Coolant"]);
  assert.equal(s["sensor.sk_steering_autopilot_state"].state, "auto");
  assert.equal(s["sensor.sk_steering_autopilot_state"].attributes.friendly_name, "steering.autopilot.state", "no name in her data: its path");
  assert.equal(s["sensor.sk_electrical_switches_bilge_pump_state"].state, "on");

  store.apply(values({ "tanks.fuel.port.currentLevel": 0.15 }));
  assert.equal(vesselSignals(store).states()["sensor.sk_tanks_fuel_port_current_level"].attributes.signalk_zone, "warn");
});

test("an object's plain parts are signals of their own, with the units her metadata gives each", () => {
  const store = vesselStore();
  store.apply(meta({ "navigation.attitude": { displayName: "Attitude", properties: { roll: { units: "rad" }, pitch: { units: "rad" } } } }));
  store.apply(values({ "navigation.attitude": { roll: 0.1, pitch: -0.02 }, "notifications.propulsion.port.coolantTemperature": { state: "alarm", method: ["visual", "sound"], message: "Port engine hot", status: { silenced: false } } }));
  const source = vesselSignals(store);
  const s = source.states();
  assert.deepEqual([s["sensor.sk_navigation_attitude_roll"].state, s["sensor.sk_navigation_attitude_roll"].attributes.signalk_units, s["sensor.sk_navigation_attitude_roll"].attributes.friendly_name], ["0.1", "rad", "Attitude roll"]);
  assert.equal(s["sensor.sk_navigation_attitude_pitch"].attributes.signalk_value, -0.02);
  assert.equal(s["sensor.sk_notifications_propulsion_port_coolant_temperature_state"].state, "alarm");
  assert.equal(s["sensor.sk_notifications_propulsion_port_coolant_temperature_message"].state, "Port engine hot");
  assert.ok(!("sensor.sk_notifications_propulsion_port_coolant_temperature_method" in s), "a list is no signal");
  assert.ok(!("sensor.sk_navigation_attitude" in s));

  // a notification that is withdrawn takes its parts with it
  store.apply(values({ "notifications.propulsion.port.coolantTemperature": null }));
  const after = source.states();
  assert.ok(!("sensor.sk_notifications_propulsion_port_coolant_temperature_state" in after));
  assert.equal(after["sensor.sk_notifications_propulsion_port_coolant_temperature"].state, "unavailable");
});

test("a reading that is lost is unavailable and never a number", () => {
  const store = vesselStore();
  const at = (seconds: number) => new Date(Date.UTC(2020, 0, 1, 0, 0, seconds)).toISOString();
  store.apply(meta({ "environment.depth.belowKeel": { units: "m", timeout: 2 } }));
  store.apply(values({ "tanks.fuel.port.currentLevel": 0.5, "environment.depth.belowKeel": 4.2, "propulsion.port.oilPressure": null, "propulsion.port.revolutions": Number.NaN }, at(0)));
  const source = vesselSignals(store);
  const read = (id: string) => source.states()[id];
  assert.equal(read("sensor.sk_propulsion_port_oil_pressure").state, "unavailable", "no value");
  assert.equal(read("sensor.sk_propulsion_port_revolutions").state, "unavailable", "not a number");
  assert.ok(!("signalk_value" in read("sensor.sk_propulsion_port_oil_pressure").attributes));
  assert.equal(read("sensor.sk_environment_depth_below_keel").state, "4.2");

  // the server times a source out
  store.apply({ updates: [{ timestamp: at(1), values: [{ path: "tanks.fuel.port.currentLevel", value: null, state: { timedOut: true, lastValue: { value: 0.5 } } }] }] });
  const level = read("sensor.sk_tanks_fuel_port_current_level");
  assert.deepEqual([level.state, level.attributes.signalk_stale, "signalk_value" in level.attributes], ["unavailable", true, false]);

  // the stream moves on past a reading's own timeout, with nothing new about it
  store.apply(values({ "navigation.speedOverGround": 3 }, at(5)));
  assert.equal(read("sensor.sk_environment_depth_below_keel").state, "unavailable");
  store.apply(values({ "environment.depth.belowKeel": 4.4 }, at(6)));
  assert.equal(read("sensor.sk_environment_depth_below_keel").state, "4.4", "read again");

  // the connection drops
  store.stale();
  assert.ok(Object.values(source.states()).every((e) => e.state === "unavailable"));
});

test("a tank's level where her data has none: its volume over its capacity, under the name its level would have", () => {
  const store = vesselStore();
  store.apply(meta({ "tanks.fuel.port": { displayName: "Port fuel" } }));
  store.apply(values({ "tanks.fuel.port.currentVolume": 0.3, "tanks.fuel.port.capacity": 0.6, "tanks.fuel.stbd.currentVolume": 0.3, "tanks.freshWater.0.capacity": 0.2, "tanks.freshWater.0.currentVolume": 0.5 }));
  const source = vesselSignals(store);
  const level = source.states()["sensor.sk_tanks_fuel_port_current_level"];
  assert.equal(level.state, "50");
  assert.deepEqual(level.attributes, { friendly_name: "Port fuel level", signalk_path: "tanks.fuel.port.currentLevel", signalk_value: 0.5, unit_of_measurement: "%", signalk_units: "ratio", signalk_derived: "currentVolume / capacity", signalk_of: "Port fuel" });
  assert.ok(!("sensor.sk_tanks_fuel_stbd_current_level" in source.states()), "no capacity: no level");
  assert.equal(source.states()["sensor.sk_tanks_fresh_water_0_current_level"].state, "100", "never more than full");

  store.apply(values({ "tanks.fuel.port.capacity": 0 }));
  assert.equal(source.states()["sensor.sk_tanks_fuel_port_current_level"].state, "unavailable", "a capacity of nothing gives no level");

  // her own level, once her data has one, is the one told
  store.apply(meta({ "tanks.fuel.port.currentLevel": { units: "ratio" } }));
  store.apply(values({ "tanks.fuel.port.capacity": 0.6, "tanks.fuel.port.currentLevel": 0.7 }));
  const own = source.states()["sensor.sk_tanks_fuel_port_current_level"];
  assert.deepEqual([own.state, "signalk_derived" in own.attributes], ["70", false]);

  // a lost volume is a lost level
  const other = vesselStore();
  other.apply(values({ "tanks.fuel.port.currentVolume": 0.3, "tanks.fuel.port.capacity": 0.4 }));
  other.apply({ updates: [{ values: [{ path: "tanks.fuel.port.currentVolume", value: null, state: { timedOut: true } }] }] });
  assert.equal(vesselSignals(other).states()["sensor.sk_tanks_fuel_port_current_level"].state, "unavailable");
});

test("whether an engine runs: from its state, else from its revolutions", () => {
  const store = vesselStore();
  store.apply(meta({ "propulsion.port": { displayName: "Port engine" } }));
  store.apply(values({ "propulsion.port.state": "started", "propulsion.port.revolutions": 0, "propulsion.starboard.state": "stopped", "propulsion.generator1.state": "unusable", "propulsion.wing.revolutions": 12, "propulsion.aux.revolutions": 0, "propulsion.spare.oilPressure": 2 }));
  const source = vesselSignals(store);
  const s = source.states();
  assert.deepEqual([s["binary_sensor.sk_propulsion_port_running"].state, s["binary_sensor.sk_propulsion_port_running"].attributes.friendly_name], ["on", "Port engine running"]);
  assert.equal(s["binary_sensor.sk_propulsion_port_running"].attributes.signalk_derived, "state", "her state is believed before her revolutions");
  assert.equal(s["binary_sensor.sk_propulsion_starboard_running"].state, "off");
  assert.equal(s["binary_sensor.sk_propulsion_generator1_running"].state, "problem");
  assert.deepEqual([s["binary_sensor.sk_propulsion_wing_running"].state, s["binary_sensor.sk_propulsion_wing_running"].attributes.signalk_derived], ["on", "revolutions"]);
  assert.equal(s["binary_sensor.sk_propulsion_aux_running"].state, "off");
  assert.ok(!("binary_sensor.sk_propulsion_spare_running" in s), "neither a state nor revolutions: nothing to say");

  store.apply({ updates: [{ values: [{ path: "propulsion.port.state", value: null, state: { timedOut: true } }] }] });
  assert.equal(source.states()["binary_sensor.sk_propulsion_port_running"].state, "unavailable");
});

test("changes are gathered, and a reading sent again unchanged tells nobody and keeps its signal", async () => {
  const store = vesselStore();
  store.apply(values({ "tanks.fuel.port.currentLevel": 0.5, "propulsion.port.revolutions": 20 }, "2020-01-01T00:00:00.000Z"));
  const source = vesselSignals(store, 5);
  let told = 0;
  const stop = source.subscribe(() => told++);
  const first = source.states();
  assert.equal(source.states(), first, "nothing changed: the same record");

  for (let i = 1; i <= 10; i++) store.apply(values({ "propulsion.port.revolutions": 20 + i }, `2020-01-01T00:00:${String(i).padStart(2, "0")}.000Z`));
  await wait(30);
  assert.equal(told, 1, "ten changes, told once");
  const second = source.states();
  assert.notEqual(second, first);
  assert.equal(second["sensor.sk_propulsion_port_revolutions"].state, "30");
  assert.equal(second["sensor.sk_tanks_fuel_port_current_level"], first["sensor.sk_tanks_fuel_port_current_level"], "the tank's signal is the same object");

  store.apply(values({ "tanks.fuel.port.currentLevel": 0.5 }, "2020-01-01T00:01:00.000Z"));
  await wait(30);
  assert.equal(told, 1, "the same level again: nobody told");
  assert.equal(source.states(), second);

  store.keep(["tanks.*"]);
  await wait(30);
  assert.equal(told, 2);
  assert.deepEqual(Object.keys(source.states()), ["sensor.sk_tanks_fuel_port_current_level"], "a path no longer followed takes its signals with it");

  stop();
  store.apply(values({ "tanks.fuel.port.currentLevel": 0.4 }));
  await wait(30);
  assert.equal(told, 2, "no longer listening");
  assert.equal(source.states()["sensor.sk_tanks_fuel_port_current_level"].state, "0.4", "the states are still current (and with no units in her data, the number as it came)");
});

test("a signal says what her data calls the thing it is a reading of: the nearest name above its path", () => {
  const store = vesselStore();
  store.apply(meta({ "propulsion.port": { displayName: "Port engine" }, "electrical.batteries.house": { displayName: "House bank" }, "electrical.batteries.house.capacity.stateOfCharge": { displayName: "House bank state of charge" } }));
  store.apply(values({ "propulsion.port.fuel.rate": 1e-6, "propulsion.port.state": "started", "electrical.batteries.house.capacity.stateOfCharge": 0.8, "propulsion.starboard.revolutions": 20, "navigation.attitude": { roll: 0.1 } }));
  const s = vesselSignals(store).states();
  assert.equal(s["sensor.sk_propulsion_port_fuel_rate"].attributes.signalk_of, "Port engine");
  assert.equal(s[runningId("propulsion.port")].attributes.signalk_of, "Port engine");
  // a path's own name is its signal's; what it is a reading of is named above it
  assert.deepEqual([s["sensor.sk_electrical_batteries_house_capacity_state_of_charge"].attributes.friendly_name, s["sensor.sk_electrical_batteries_house_capacity_state_of_charge"].attributes.signalk_of], ["House bank state of charge", "House bank"]);
  for (const id of ["sensor.sk_propulsion_starboard_revolutions", runningId("propulsion.starboard"), "sensor.sk_navigation_attitude_roll"]) assert.ok(!("signalk_of" in s[id].attributes), id);
});

test("her notifications that stand are one signal with a fixed name, the most severe first", () => {
  const store = vesselStore();
  const source = vesselSignals(store);
  store.apply(values({ "tanks.fuel.0.currentLevel": 0.5 }));
  assert.ok(!(NOTIFICATIONS_ID in source.states()), "none raised yet: no list");
  store.apply(
    values({
      "notifications.propulsion.port.alternatorVoltage": { state: "warn", method: ["visual"], message: "Port engine alternator not charging" },
      "notifications.propulsion.port.coolantTemperature": { state: "alarm", method: ["visual", "sound"], message: "Port engine coolant temperature high" },
      "notifications.mob.1f2e": { state: "emergency", method: ["visual", "sound"], message: "Person overboard" },
      "notifications.server.newVersion": { state: "normal", method: [], message: "A new version of the server is available" },
      "notifications.navigation.anchor": { state: "nominal", method: [] },
      "notifications.environment.depth.belowTransducer": { state: "alert", method: ["visual"] },
      "notifications.odd": "not a notification",
    }),
  );
  const list = source.states()[NOTIFICATIONS_ID];
  assert.equal(list.state, "4");
  assert.equal(list.attributes.signalk_path, "notifications");
  assert.deepEqual(list.attributes.signalk_notifications, [
    { path: "mob.1f2e", state: "emergency", message: "Person overboard", entity: "sensor.sk_notifications_mob_1f2e_state" },
    { path: "propulsion.port.coolantTemperature", state: "alarm", message: "Port engine coolant temperature high", entity: "sensor.sk_notifications_propulsion_port_coolant_temperature_state" },
    { path: "propulsion.port.alternatorVoltage", state: "warn", message: "Port engine alternator not charging", entity: "sensor.sk_notifications_propulsion_port_alternator_voltage_state" },
    { path: "environment.depth.belowTransducer", state: "alert", message: "", entity: "sensor.sk_notifications_environment_depth_below_transducer_state" },
  ]);
  // each names the signal of its own state
  for (const n of list.attributes.signalk_notifications as { entity: string; state: string }[]) assert.equal(source.states()[n.entity].state, n.state);
  // one that is cleared stays in her data as "normal", and stands no longer; a reading that changes leaves the list as it was
  store.apply(values({ "notifications.propulsion.port.coolantTemperature": { state: "normal", method: [], message: "Port engine coolant temperature high" } }));
  assert.equal(source.states()[NOTIFICATIONS_ID].state, "3");
  const before = source.states()[NOTIFICATIONS_ID];
  store.apply(values({ "tanks.fuel.0.currentLevel": 0.4 }));
  assert.equal(source.states()[NOTIFICATIONS_ID], before, "the same signal: nobody is told");
  // with the connection down every reading is lost, and nothing is known to stand
  store.stale();
  assert.deepEqual([source.states()[NOTIFICATIONS_ID].state, source.states()[NOTIFICATIONS_ID].attributes.signalk_notifications], ["0", []]);
});
