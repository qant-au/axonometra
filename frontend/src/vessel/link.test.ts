import assert from "node:assert/strict";
import { test } from "node:test";
import { runningId, signalId, vesselSignals } from "../host/vessel-signals.ts";
import type { Building, Furniture } from "../model.ts";
import type { ModuleField } from "../modules.ts";
import { EXAMPLE_VESSELS } from "../plans/examples.ts";
import { MARINE } from "./components.ts";
import { linkFields, proposeLinks, writeLinks } from "./link.ts";
import { vesselBuilding } from "./plan.ts";
import { vesselStore } from "./state.ts";

const spec = EXAMPLE_VESSELS["fishing-boat-6.5m"].spec;

type Over = Partial<Furniture>;
/** A made-up plan: the items given, each [id, the marine item it is, where it is and what it is linked to]. */
function plan(items: [string, string, Over?][]): Building {
  const b = vesselBuilding(spec);
  for (const [id, type, over] of items) b.floors[0].furniture.push({ id, type: type.includes("_") && !type.startsWith("side") ? MARINE + type : type, x: 2, z: 0, rotation: 0, w: 1, d: 0.5, h: 0.3, variant: null, entity: null, power: null, ...over } as Furniture);
  return b;
}
/** Her data as the host's signals: a path's own, and for a key under propulsion the one that says whether it runs. */
const data = (...paths: string[]) => Object.fromEntries(paths.map((p) => [/^propulsion\.[^.]+$/.test(p) ? runningId(p) : signalId(p), { attributes: { signalk_path: p } }]));
const told = (b: Building, states: Parameters<typeof proposeLinks>[1]) => proposeLinks(b, states).links.map((l) => `${l.item}.${l.slot} = ${l.signal}`);

test("link: her things are taken by her items of their kind, port before starboard, and on a side from her bow aft", () => {
  const b = plan([
    ["stbd", "inboard_59kw", { z: 0.6 }],
    ["port", "inboard_59kw", { z: -0.6 }],
    ["aft", "fuel_tank_diesel", { x: 1 }],
    ["fwd", "fuel_tank_petrol", { x: 4 }],
    ["water", "fresh_water_tank", { z: 0.5 }],
    ["raft", "life_raft_4"],
    ["side", "sideboard"],
  ]);
  const states = data("propulsion.starboard", "propulsion.port", "tanks.fuel.1.currentLevel", "tanks.fuel.0.currentLevel", "tanks.fuel.10.currentLevel", "tanks.freshWater.freshWaterStarboard.currentLevel", "tanks.freshWater.freshWaterPort.currentLevel", "tanks.wasteWater.0.currentLevel");
  assert.deepEqual(told(b, states), [
    "stbd.running = binary_sensor.sk_propulsion_starboard_running",
    "port.running = binary_sensor.sk_propulsion_port_running",
    // both fuels are her fuel tanks: the forward one takes the first key, and a key's number counts as a number
    "aft.level = sensor.sk_tanks_fuel_1_current_level",
    "fwd.level = sensor.sk_tanks_fuel_0_current_level",
    // one water tank and two things: it stands to starboard, and takes the one that says so
    "water.level = sensor.sk_tanks_fresh_water_fresh_water_starboard_current_level",
  ]);
  assert.deepEqual(proposeLinks(b, states).open, []);
  assert.equal(proposeLinks(b, states).links[0].thing, "propulsion.starboard");
  assert.equal(proposeLinks(b, states).links[0].floor, b.floors[0].id);
});

test("link: a key that says a side is taken on that side, on her centre line where that is all there is, and never on the other side", () => {
  const twin = () =>
    plan([
      ["port", "inboard_59kw", { z: -0.6 }],
      ["stbd", "inboard_59kw", { z: 0.6 }],
    ]);
  // her data has one engine, and says which: the other is left with nothing
  assert.deepEqual(told(twin(), data("propulsion.starboard")), ["stbd.running = binary_sensor.sk_propulsion_starboard_running"]);
  assert.deepEqual(
    proposeLinks(twin(), data("propulsion.starboard")).open.map((o) => o.item),
    ["port"],
  );
  // a side is a word of the key, however the key is written
  assert.deepEqual(told(twin(), data("propulsion.stbdEngine", "propulsion.portEngine")), ["port.running = binary_sensor.sk_propulsion_port_engine_running", "stbd.running = binary_sensor.sk_propulsion_stbd_engine_running"]);
  assert.deepEqual(told(twin(), data("propulsion.engine_starboard", "propulsion.engine_port")), ["port.running = binary_sensor.sk_propulsion_engine_port_running", "stbd.running = binary_sensor.sk_propulsion_engine_starboard_running"]);
  // and a word that only has "port" in it says none: these two go in the order of their keys
  assert.deepEqual(told(twin(), data("propulsion.transport", "propulsion.aux")), ["port.running = binary_sensor.sk_propulsion_aux_running", "stbd.running = binary_sensor.sk_propulsion_transport_running"]);
  // keys that say no side go from her port side to her starboard in their order
  assert.deepEqual(told(twin(), data("propulsion.1", "propulsion.0")), ["port.running = binary_sensor.sk_propulsion_0_running", "stbd.running = binary_sensor.sk_propulsion_1_running"]);
  // one engine on her centre line takes what there is, whatever side it says
  assert.deepEqual(told(plan([["only", "inboard_59kw"]]), data("propulsion.port")), ["only.running = binary_sensor.sk_propulsion_port_running"]);
});

test("link: under propulsion a key says what is a generator and what is a thruster, and an engine is the rest", () => {
  const b = plan([
    ["main", "inboard_110kw"],
    ["set", "generator_7kw"],
    ["hung", "outboard_37kw", { z: 0.4 }],
  ]);
  const states = data("propulsion.bowThruster", "propulsion.generator1", "propulsion.sternThruster", "propulsion.main", "propulsion.wing", "propulsion.wing.drive.trimState");
  assert.deepEqual(told(b, states), ["main.running = binary_sensor.sk_propulsion_main_running", "set.running = binary_sensor.sk_propulsion_generator1_running", "hung.running = binary_sensor.sk_propulsion_wing_running", "hung.tilt = sensor.sk_propulsion_wing_drive_trim_state"]);
  // with no generator in her data the set takes no engine's reading, and with no engine left an engine takes no thruster's
  assert.deepEqual(told(b, data("propulsion.port", "propulsion.bowThruster")), ["main.running = binary_sensor.sk_propulsion_port_running"]);
  assert.deepEqual(
    proposeLinks(b, data("propulsion.port", "propulsion.bowThruster")).open.map((o) => o.item),
    ["set", "hung"],
  );
  for (const key of ["genset", "portGenerator", "gen"]) assert.deepEqual(told(plan([["set", "generator_4kw"]]), data(`propulsion.${key}`)).length, 1, key);
  // a key that only begins like one is an engine's
  assert.deepEqual(told(plan([["set", "generator_4kw"]]), data("propulsion.genoa")), []);
});

test("link: a battery takes its charge and its current, each where her data has it", () => {
  const b = plan([
    ["house", "battery_bank_4"],
    ["start", "battery_agm_105ah", { x: 1 }],
  ]);
  const states = data("electrical.batteries.house.capacity.stateOfCharge", "electrical.batteries.house.current", "electrical.batteries.house.voltage", "electrical.batteries.start.current");
  assert.deepEqual(told(b, states), ["house.charge = sensor.sk_electrical_batteries_house_capacity_state_of_charge", "house.charging = sensor.sk_electrical_batteries_house_current", "start.charging = sensor.sk_electrical_batteries_start_current"]);
  // a voltage alone is no reading an item takes
  assert.deepEqual(proposeLinks(b, data("electrical.batteries.house.voltage")), { links: [], open: [0, 0].map((_, i) => ({ floor: b.floors[0].id, item: ["house", "start"][i] })), of: {} });
});

test("link: a link already made is kept, its thing is its item's, and no thing is given twice", () => {
  const states = data("propulsion.port", "propulsion.starboard", "propulsion.wing", "electrical.batteries.house.capacity.stateOfCharge", "electrical.batteries.house.current", "electrical.batteries.start.capacity.stateOfCharge", "electrical.batteries.start.current", "tanks.fuel.0.currentLevel");
  const b = plan([
    // the port engine reads the wing engine's, by hand: it stays, and the wing engine's is given to no other
    ["port", "inboard_59kw", { z: -0.6, binds: { running: "binary_sensor.sk_propulsion_wing_running" } }],
    ["stbd", "inboard_59kw", { z: 0.6 }],
    ["mid", "inboard_59kw"],
    // this bank's current is the start battery's already: its charge is the same thing's
    ["bank", "battery_bank_2", { binds: { charging: "sensor.sk_electrical_batteries_start_current" } }],
    ["other", "battery_bank_2", { x: 1 }],
    // linked to a signal that is none of hers: left alone
    ["tank", "fuel_tank_diesel", { binds: { level: "sensor.dipstick" } }],
  ]);
  assert.deepEqual(told(b, states), ["stbd.running = binary_sensor.sk_propulsion_starboard_running", "mid.running = binary_sensor.sk_propulsion_port_running", "bank.charge = sensor.sk_electrical_batteries_start_capacity_state_of_charge", "other.charge = sensor.sk_electrical_batteries_house_capacity_state_of_charge", "other.charging = sensor.sk_electrical_batteries_house_current"]);
  // written, there is nothing more to propose, and what was there before is still there
  const { links } = proposeLinks(b, states);
  writeLinks(b, links);
  const binds = Object.fromEntries(b.floors[0].furniture.map((i) => [i.id, i.binds]));
  assert.deepEqual(binds.port, { running: "binary_sensor.sk_propulsion_wing_running" });
  assert.deepEqual(binds.bank, { charging: "sensor.sk_electrical_batteries_start_current", charge: "sensor.sk_electrical_batteries_start_capacity_state_of_charge" });
  assert.deepEqual(binds.tank, { level: "sensor.dipstick" });
  // and the proposal says which thing of hers each item is, by a link made by hand as by one written here
  assert.deepEqual(proposeLinks(b, states), { links: [], open: [], of: { port: "propulsion.wing", stbd: "propulsion.starboard", mid: "propulsion.port", bank: "electrical.batteries.start", other: "electrical.batteries.house" } });
});

test("link: nothing is proposed from nothing", () => {
  const b = plan([["tank", "fuel_tank_diesel"]]);
  assert.deepEqual(proposeLinks(b, {}), { links: [], open: [{ floor: b.floors[0].id, item: "tank" }], of: {} });
  // a host's other entities are none of her data
  assert.deepEqual(proposeLinks(b, { "sensor.fuel": { attributes: { unit_of_measurement: "%" } }, "sensor.gone": undefined }).links, []);
  assert.deepEqual(proposeLinks(vesselBuilding(spec), data("tanks.fuel.0.currentLevel")), { links: [], open: [], of: {} });
  assert.deepEqual(proposeLinks(null, data("tanks.fuel.0.currentLevel")), { links: [], open: [], of: {} });
});

test("link: the signals the host makes of her stream are the ones linked, a worked-out level and what says an engine runs among them", () => {
  const boat = vesselStore();
  boat.apply({ context: "vessels.self", updates: [{ timestamp: "2020-01-01T00:00:00Z", values: [{ path: "tanks.fuel.0.currentVolume", value: 0.1 }, { path: "tanks.fuel.0.capacity", value: 0.2 }, { path: "propulsion.port.revolutions", value: 20 }, { path: "propulsion.port.drive.trimState", value: 0.5 }] }] });
  const b = plan([
    ["tank", "fuel_tank_petrol"],
    ["hung", "outboard_85kw"],
  ]);
  assert.deepEqual(told(b, vesselSignals(boat).states()), ["tank.level = sensor.sk_tanks_fuel_0_current_level", "hung.running = binary_sensor.sk_propulsion_port_running", "hung.tilt = sensor.sk_propulsion_port_drive_trim_state"]);
});

test("link: the panel shows each choice, writes them as one change, and keeps them shown until the plan changes again", () => {
  const states = data("tanks.fuel.0.currentLevel", "propulsion.port");
  let b = plan([
    ["tank", "fuel_tank_diesel"],
    ["main", "inboard_59kw", { name: "Old Faithful" }],
    ["bank", "battery_bank_2"],
  ]);
  const shown: string[] = [];
  let changes = 0;
  const fields = (language = "en") =>
    linkFields(b, states, language, (it) => it.name || `<${it.type.split(":").pop()}>`, (floor, item) => shown.push(`${floor}/${item}`), (edit) => {
      const next = structuredClone(b);
      edit(next);
      b = next;
      changes++;
    });
  const text = (fs: ModuleField[]) => fs.map((f) => (f.kind === "heading" ? `# ${f.text}` : f.kind === "text" ? f.text : f.kind === "button" ? `${f.primary ? "[!] " : "[ ] "}${f.label}` : f.kind));
  const before = fields();
  assert.deepEqual(text(before), ["# Her Data", "Her data has readings for these items.", "[ ] <fuel_tank_diesel>: tanks.fuel.0", "[ ] Old Faithful: propulsion.port", "[!] Link Her Data", "Nothing in her data for these.", "[ ] <battery_bank_2>"]);
  // a row shows its item in the plan
  for (const f of before) if (f.kind === "button" && !f.primary) f.onTap();
  assert.deepEqual(shown, [`${b.floors[0].id}/tank`, `${b.floors[0].id}/main`, `${b.floors[0].id}/bank`]);
  assert.equal(changes, 0);
  // the button writes every link in one change of the plan
  const button = before.find((f) => f.kind === "button" && f.primary);
  assert.ok(button?.kind === "button");
  button.onTap();
  assert.equal(changes, 1);
  assert.deepEqual(b.floors[0].furniture.map((i) => i.binds ?? null), [{ level: "sensor.sk_tanks_fuel_0_current_level" }, { running: "binary_sensor.sk_propulsion_port_running" }, null]);
  // the choices stay shown on the plan that came of it, with what her data had nothing for
  const after = ["# Her Data", "Linked to her data.", "[ ] <fuel_tank_diesel>: tanks.fuel.0", "[ ] Old Faithful: propulsion.port", "Nothing in her data for these.", "[ ] <battery_bank_2>"];
  assert.deepEqual(text(fields()), after);
  assert.deepEqual(text(fields()), after);
  // until the plan changes again: then her data has nothing more to link, and nothing is shown
  b = structuredClone(b);
  assert.deepEqual(fields(), []);
  // a link taken away is offered again, in German where that is the language
  delete b.floors[0].furniture[1].binds;
  b = structuredClone(b);
  assert.deepEqual(text(fields("de-CH")), ["# Bootsdaten", "Die Bootsdaten haben Messwerte für diese Objekte.", "[ ] Old Faithful: propulsion.port", "[!] Bootsdaten verknüpfen", "Nichts in den Bootsdaten für diese.", "[ ] <battery_bank_2>"]);
  // and with no data at all a plan's panel has no such rows
  assert.deepEqual(linkFields(b, {}, "en", () => "", () => undefined, () => undefined), []);
});
