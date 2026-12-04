import assert from "node:assert/strict";
import { test } from "node:test";
import type { Building, Furniture } from "../model.ts";
import { MODULE_API, type ModuleHost, type NeonModule } from "../modules.ts";
import { EXAMPLE_VESSELS } from "../plans/examples.ts";
import type { HassEntity } from "../types.ts";
import { MARINE, MARINE_PACK, RECORDS, slotsOf } from "../vessel/components.ts";
import { vesselBuilding } from "../vessel/plan.ts";
import { vesselStore, type SignalKDelta, type VesselStore } from "../vessel/state.ts";
import { memoryStore } from "./store.ts";
import { createHass } from "./hass.ts";
import { MARINE_LIBRARY, MARINE_MODULE } from "./marine.ts";
import { NOTIFICATIONS_ID, vesselSignals } from "./vessel-signals.ts";

// the module as the engine loads it: its code alone, from a URL
const module = ((await import(`data:text/javascript,${encodeURIComponent(MARINE_MODULE)}`)) as { default: NeonModule }).default;

const values = (rows: Record<string, unknown>, timestamp?: string): SignalKDelta => ({ updates: [{ timestamp, values: Object.entries(rows).map(([path, value]) => ({ path, value })) }] });
const meta = (rows: Record<string, Record<string, unknown>>): SignalKDelta => ({ updates: [{ meta: Object.entries(rows).map(([path, value]) => ({ path, value })) }] });
const lost = (path: string): SignalKDelta => ({ updates: [{ values: [{ path, value: null, state: { timedOut: true } }] }] });

/** A made-up boat's plan: a port engine, a generator, a fuel tank and a bank, each linked to her data, and a water tank that is not. */
function plan(): Building {
  const b = vesselBuilding(EXAMPLE_VESSELS["fishing-boat-6.5m"].spec);
  const item = (id: string, type: string, over: Partial<Furniture>) => b.floors[0].furniture.push({ id, type: MARINE + type, x: 2, z: 0, rotation: 0, w: 1, d: 0.5, h: 0.3, variant: null, entity: null, power: null, ...over } as Furniture);
  item("main", "inboard_59kw", { binds: { running: "binary_sensor.sk_propulsion_port_running" } });
  item("set", "generator_7kw", { binds: { running: "binary_sensor.sk_propulsion_generator1_running" } });
  item("fuel", "fuel_tank_diesel", { binds: { level: "sensor.sk_tanks_fuel_0_current_level" } });
  item("bank", "battery_bank_2", { binds: { charge: "sensor.sk_electrical_batteries_house_capacity_state_of_charge", charging: "sensor.sk_electrical_batteries_house_current" } });
  item("water", "fresh_water_tank", {});
  return b;
}

/** Her data as a made-up stream gives it: names, units and zones, then a reading of everything a card shows. */
function boat(): VesselStore {
  const store = vesselStore();
  store.apply(
    meta({
      "propulsion.port": { displayName: "Port engine" },
      "propulsion.port.revolutions": { units: "Hz" },
      "propulsion.port.coolantTemperature": { units: "K", zones: [{ lower: 368.15, state: "alarm" }] },
      "propulsion.port.oilPressure": { units: "Pa", zones: [{ upper: 100000, state: "warn" }] },
      "propulsion.port.engineLoad": { units: "ratio" },
      "propulsion.port.fuel.rate": { units: "m3/s" },
      "tanks.fuel.0": { displayName: "Fuel 1" },
      "tanks.fuel.0.currentLevel": { units: "ratio", zones: [{ upper: 0.2, state: "warn" }] },
      "tanks.fuel.0.currentVolume": { units: "m3" },
      "tanks.fuel.0.capacity": { units: "m3" },
      "electrical.batteries.house": { displayName: "House bank" },
      "electrical.batteries.house.capacity.stateOfCharge": { units: "ratio" },
      "electrical.batteries.house.voltage": { units: "V" },
      "electrical.batteries.house.current": { units: "A" },
    }),
  );
  store.apply(
    values({
      "propulsion.port.state": "started",
      "propulsion.port.revolutions": 20,
      "propulsion.port.transmission.gear": "Forward",
      "propulsion.port.coolantTemperature": 353.15,
      "propulsion.port.oilPressure": 350000,
      "propulsion.port.engineLoad": 0.46,
      "propulsion.port.fuel.rate": 1e-5,
      "propulsion.generator1.state": "stopped",
      "tanks.fuel.0.currentLevel": 0.62,
      "tanks.fuel.0.currentVolume": 0.248,
      "tanks.fuel.0.capacity": 0.4,
      "electrical.batteries.house.capacity.stateOfCharge": 0.8,
      "electrical.batteries.house.voltage": 25.6,
      "electrical.batteries.house.current": 12.5,
    }),
  );
  return store;
}

const host = (building: Building, states: Record<string, HassEntity>, language = "en") => ({ api: 1, hass: () => ({ states }), building: () => building, language: () => language }) as unknown as ModuleHost;
const of = (store: VesselStore, language = "en", building = plan()) => host(building, vesselSignals(store).states(), language);
/** A card as it is drawn: what is not set is not there. */
const cards = (h: ModuleHost) => Object.fromEntries(module.cards!(h).map((c) => [c.id, JSON.parse(JSON.stringify(c)) as Record<string, unknown>]));
const alerts = (h: ModuleHost) => module.alerts!(h).map((a) => `${a.kind} ${a.floorId ?? "-"} ${a.text}`);
const GREEN = "#3dff8a";
const AMBER = "#ffb547";
const RED = "#ff3b4f";
const PLAIN = "#8ff0ff";

test("module: its code stands alone, and is the engine's kind of module for the library's pack", async () => {
  assert.equal(module.api, MODULE_API);
  assert.equal(module.id, MARINE_PACK);
  assert.ok(!/\bimport\b/.test(MARINE_MODULE), "it imports nothing");
  // the host hands it over with the pack: the pack says it has a module only where the host has the code
  const served = (await createHass({ store: memoryStore(), packs: () => [MARINE_LIBRARY], modules: (pack) => (pack === MARINE_LIBRARY.id ? MARINE_MODULE : null) })).hass;
  const { packs } = await served.callWS<{ packs: { id: string; module?: unknown }[] }>({ type: "axonometra/packs/list" });
  assert.deepEqual(packs[0].module, { api: MODULE_API, kind: "readings", approved: true });
  assert.deepEqual(await served.callWS({ type: "axonometra/modules/code", pack_id: MARINE_PACK }), { code: MARINE_MODULE, release: 1, api: MODULE_API });
  await assert.rejects(served.callWS({ type: "axonometra/modules/code", pack_id: "some.other" }), { code: "not_found" });
  const plain = (await createHass({ store: memoryStore(), packs: () => [MARINE_LIBRARY] })).hass;
  assert.equal((await plain.callWS<{ packs: { module?: unknown; items: unknown[] }[] }>({ type: "axonometra/packs/list" })).packs[0].module, undefined);
  assert.equal((await plain.callWS<{ packs: { items: unknown[] }[] }>({ type: "axonometra/packs/list" })).packs[0].items.length, MARINE_LIBRARY.items.length);
  await assert.rejects(plain.callWS({ type: "axonometra/modules/code", pack_id: MARINE_PACK }), { code: "not_found" });
});

test("module: what it watches is named from her plan's links alone, before a signal has arrived", () => {
  const watched = module.watched!(host(plan(), {}));
  for (const id of [NOTIFICATIONS_ID, "binary_sensor.sk_propulsion_port_running", "sensor.sk_propulsion_port_revolutions", "sensor.sk_propulsion_port_transmission_gear", "sensor.sk_propulsion_port_coolant_temperature", "sensor.sk_propulsion_port_oil_pressure", "sensor.sk_propulsion_port_engine_load", "sensor.sk_propulsion_port_fuel_rate", "sensor.sk_propulsion_generator1_coolant_temperature", "sensor.sk_tanks_fuel_0_current_level", "sensor.sk_tanks_fuel_0_current_volume", "sensor.sk_tanks_fuel_0_capacity", "sensor.sk_electrical_batteries_house_capacity_state_of_charge", "sensor.sk_electrical_batteries_house_current", "sensor.sk_electrical_batteries_house_voltage"])
    assert.ok(watched.includes(id), id);
  assert.equal(new Set(watched).size, watched.length);
  // every name is one the host gives a path of hers
  const states = vesselSignals(boat()).states();
  for (const id of Object.keys(states)) if (!id.includes("_notifications") && !id.endsWith("_state")) assert.ok(watched.includes(id), `${id} is shown and not watched`);
  assert.deepEqual(module.watched!(host(vesselBuilding(EXAMPLE_VESSELS["fishing-boat-6.5m"].spec), {})), [NOTIFICATIONS_ID]);
  // every item of the library that takes a reading is one the module knows
  const b = vesselBuilding(EXAMPLE_VESSELS["fishing-boat-6.5m"].spec);
  for (const [id, r] of Object.entries(RECORDS)) if (slotsOf(r).length) b.floors[0].furniture.push({ id, type: MARINE + id, x: 0, z: 0, rotation: 0, w: 1, d: 1, h: 1, variant: null, entity: null, power: null, binds: { [slotsOf(r)[0]]: "sensor.any" } } as Furniture);
  assert.equal(module.cards!(host(b, {})).length, b.floors[0].furniture.length);
});

test("module: a card over each linked item, with her data's name for it and its readings as a boat's gauges show them", () => {
  const h = of(boat());
  const floorId = plan().floors[0].id;
  assert.deepEqual(cards(h), {
    "sk-main": {
      id: "sk-main",
      anchor: { floorId, furnitureId: "main" },
      icon: "⚙",
      title: "Port engine",
      live: "Running",
      liveColor: GREEN,
      main: { text: "1,200 rpm", sub: "Forward" },
      cells: [
        { label: "Coolant", value: "80 °C" },
        { label: "Oil Pressure", value: "350 kPa" },
        { label: "Load", value: "46 %" },
        { label: "Fuel Rate", value: "36.0 L/h" },
      ],
    },
    // her data has a state for the generator and nothing else: no figure, no cells
    "sk-set": { id: "sk-set", anchor: { floorId, furnitureId: "set" }, icon: "⚡", title: "propulsion.generator1", live: "Stopped", liveColor: PLAIN, cells: [] },
    "sk-fuel": { id: "sk-fuel", anchor: { floorId, furnitureId: "fuel" }, icon: "🛢", title: "Fuel 1", main: { text: "62 %", sub: "248 L of 400 L" } },
    "sk-bank": {
      id: "sk-bank",
      anchor: { floorId, furnitureId: "bank" },
      icon: "🔋",
      title: "House bank",
      live: "Charging",
      liveColor: GREEN,
      main: { text: "80 %" },
      cells: [
        { label: "Voltage", value: "25.6 V" },
        { label: "Current", value: "12.5 A" },
      ],
    },
  });
  // the engine that runs has a band of light round it, and nothing else has
  assert.deepEqual(module.scene!(h), [{ kind: "glow", furnitureId: "main", color: [0.24, 1, 0.54], level: 1, band: true }]);
  assert.deepEqual(alerts(h), []);
  // an item's own name comes first
  const named = plan();
  named.floors[0].furniture[0].name = "Old Faithful";
  assert.equal(cards(of(boat(), "en", named))["sk-main"].title, "Old Faithful");
  // in German, with its numbers written the German way
  const de = cards(of(boat(), "de"));
  assert.deepEqual([de["sk-main"].live, (de["sk-main"].main as { text: string }).text, (de["sk-main"].cells as { label: string }[]).map((r) => r.label), de["sk-fuel"].main, de["sk-bank"].live], ["Läuft", "1.200 U/min", ["Kühlwasser", "Öldruck", "Last", "Verbrauch"], { text: "62 %", sub: "248 L von 400 L" }, "Lädt"]);
  // a language the browser does not know still has its figures
  assert.equal((cards(of(boat(), "not a language"))["sk-main"].main as { text: string }).text, "1200 rpm");
});

test("module: a reading that is not there says so, and is never a figure", () => {
  // linked, and nothing has arrived: each card is there and says what it has
  const none = cards(host(plan(), {}));
  assert.deepEqual([none["sk-main"].title, none["sk-main"].live, none["sk-main"].main, none["sk-main"].cells], ["binary_sensor.sk_propulsion_port_running", "No data", undefined, []]);
  assert.deepEqual(none["sk-fuel"].main, { text: "No data" });
  assert.deepEqual([none["sk-bank"].live, none["sk-bank"].main, none["sk-bank"].cells], [undefined, { text: "No data" }, []]);
  assert.deepEqual(module.scene!(host(plan(), {})), []);
  // readings the server has timed out: the cells stay, each saying so
  const store = boat();
  for (const path of ["propulsion.port.state", "propulsion.port.revolutions", "propulsion.port.coolantTemperature", "tanks.fuel.0.currentLevel", "electrical.batteries.house.capacity.stateOfCharge", "electrical.batteries.house.current"]) store.apply(lost(path));
  const gone = cards(of(store, "de"));
  assert.deepEqual([gone["sk-main"].live, gone["sk-main"].liveColor, gone["sk-main"].main], ["Keine Daten", PLAIN, { text: "Keine Daten", sub: "Forward" }]);
  assert.deepEqual((gone["sk-main"].cells as { value: string }[]).map((r) => r.value), ["Keine Daten", "350 kPa", "46 %", "36,0 L/h"]);
  assert.deepEqual(gone["sk-fuel"].main, { text: "Keine Daten", sub: "248 L von 400 L" });
  assert.deepEqual([gone["sk-bank"].live, gone["sk-bank"].main, (gone["sk-bank"].cells as { value: string }[]).map((r) => r.value)], [undefined, { text: "Keine Daten" }, ["25,6 V", "Keine Daten"]]);
  assert.deepEqual(module.scene!(of(store)), []);
  // an engine her data calls unusable is a fault, and a bank that gives is discharging
  const odd = boat();
  odd.apply(values({ "propulsion.port.state": "unusable", "electrical.batteries.house.current": -30 }));
  const c = cards(of(odd));
  assert.deepEqual([c["sk-main"].live, c["sk-main"].liveColor, c["sk-bank"].live, c["sk-bank"].liveColor, (c["sk-bank"].cells as { value: string }[])[1].value], ["Fault", RED, "Discharging", PLAIN, "-30.0 A"]);
  assert.deepEqual(module.scene!(of(odd)), []);
});

test("module: a signal that is none of her data's is shown as it says itself", () => {
  const b = plan();
  // a tank's own entity is its level where it has no link, as its contents in 3D have it
  Object.assign(b.floors[0].furniture[4], { entity: "sensor.dipstick" });
  Object.assign(b.floors[0].furniture[1], { binds: { running: "binary_sensor.genset" } });
  const states = { "sensor.dipstick": { entity_id: "sensor.dipstick", state: "41", attributes: { unit_of_measurement: "%", friendly_name: "Dipstick" } }, "binary_sensor.genset": { entity_id: "binary_sensor.genset", state: "on", attributes: {} } };
  const c = cards(host(b, states));
  assert.deepEqual(c["sk-water"], { id: "sk-water", anchor: { floorId: b.floors[0].id, furnitureId: "water" }, icon: "🛢", title: "sensor.dipstick", main: { text: "41 %" } });
  assert.deepEqual([c["sk-set"].title, c["sk-set"].live, c["sk-set"].cells], ["binary_sensor.genset", "Running", []]);
  // and nothing beside it is looked for under a name of hers
  assert.ok(!module.watched!(host(b, states)).some((id) => id.includes("dipstick_") || id.includes("genset_")));
  // a link a shareable export has cleared is no link
  Object.assign(b.floors[0].furniture[2], { binds: { level: null } });
  assert.ok(!("sk-fuel" in cards(host(b, states))));
});

test("module: a reading in an alarm zone is in that zone's colour", () => {
  const store = boat();
  store.apply(values({ "propulsion.port.coolantTemperature": 372.15, "propulsion.port.oilPressure": 90000, "tanks.fuel.0.currentLevel": 0.12 }));
  const c = cards(of(store));
  assert.deepEqual((c["sk-main"].cells as object[]).slice(0, 2), [
    { label: "Coolant", value: "99 °C", color: RED },
    { label: "Oil Pressure", value: "90 kPa", color: AMBER },
  ]);
  assert.deepEqual(c["sk-fuel"].main, { text: "12 %", color: AMBER, sub: "248 L of 400 L" });
});

test("module: each of the simulator's faults, as a made-up delta of what it does to her stream", () => {
  const floorId = plan().floors[0].id;
  const note = (state: string, message: string) => ({ state, method: ["visual", "sound"], message });

  // engineOverheat: the coolant temperature enters its alarm zone, with a notification on that path
  const hot = boat();
  hot.apply(values({ "propulsion.port.coolantTemperature": 378.15, "notifications.propulsion.port.coolantTemperature": note("alarm", "Port engine coolant temperature high") }));
  assert.deepEqual(alerts(of(hot)), [`sk_alarm ${floorId} Port engine coolant temperature high`]);
  assert.deepEqual([(cards(of(hot))["sk-main"].cells as object[])[0], cards(of(hot))["sk-main"].hint], [{ label: "Coolant", value: "105 °C", color: RED }, { text: "Port engine coolant temperature high", color: RED }]);
  assert.deepEqual(module.alerts!(of(hot))[0], { kind: "sk_alarm", entity: "sensor.sk_notifications_propulsion_port_coolant_temperature_state", text: "Port engine coolant temperature high", color: [1, 0.23, 0.31], floorId, roomId: null });

  // alternatorFailure: a notification on the engine's alternator voltage, a warning. The engine draws it in amber
  const flat = boat();
  flat.apply(values({ "notifications.propulsion.port.alternatorVoltage": note("warn", "Port engine alternator not charging") }));
  assert.deepEqual(alerts(of(flat)), [`alarm_pending ${floorId} Port engine alternator not charging`]);
  assert.deepEqual(cards(of(flat))["sk-main"].hint, { text: "Port engine alternator not charging", color: AMBER });
  assert.deepEqual(module.alerts!(of(flat))[0].color, [1, 0.71, 0.28]);
  // both at once: the more severe one is the card's, and comes first
  flat.apply(values({ "notifications.propulsion.port.coolantTemperature": note("alarm", "Port engine coolant temperature high") }));
  assert.deepEqual(alerts(of(flat)), [`sk_alarm ${floorId} Port engine coolant temperature high`, `alarm_pending ${floorId} Port engine alternator not charging`]);
  assert.deepEqual(cards(of(flat))["sk-main"].hint, { text: "Port engine coolant temperature high", color: RED });
  // cleared: Signal K keeps a notification with the state "normal", and it is gone from the view
  flat.apply(values({ "notifications.propulsion.port.coolantTemperature": note("normal", "Port engine coolant temperature high"), "notifications.propulsion.port.alternatorVoltage": note("normal", "Port engine alternator not charging") }));
  assert.deepEqual([alerts(of(flat)), cards(of(flat))["sk-main"].hint], [[], undefined]);

  // inverterFailure, bilgeFlooding, depthSounderSilent, gnssLost: each a notification on a path that is no item's,
  // so a banner and no card's. personOverboard: an emergency, which comes first
  const more = boat();
  more.apply(
    values({
      "notifications.electrical.inverters.inverter.inverterMode": note("alarm", "Inverter fault"),
      "notifications.electrical.switches.bilgePump.state": note("warn", "Bilge pump running continuously"),
      "notifications.environment.depth.belowTransducer": note("alarm", "Depth sounder lost"),
      "notifications.navigation.position": note("alert", ""),
      "notifications.mob.0b6f1b1e": note("emergency", "Person overboard"),
    }),
  );
  assert.deepEqual(alerts(of(more)), ["sk_alarm - Person overboard", "sk_alarm - Inverter fault", "sk_alarm - Depth sounder lost", "alarm_pending - Bilge pump running continuously", "alarm_pending - navigation.position"]);
  assert.ok(Object.values(cards(of(more))).every((c) => c.hint === undefined));
  // a notification on a path that only begins like an item's thing is not that item's
  const near = boat();
  near.apply(values({ "notifications.propulsion.portWing.oilPressure": note("alarm", "Wing engine oil pressure low"), "notifications.tanks.fuel.0": note("warn", "Fuel 1 low") }));
  assert.deepEqual(alerts(of(near)), ["sk_alarm - Wing engine oil pressure low", `alarm_pending ${floorId} Fuel 1 low`]);
  assert.deepEqual([cards(of(near))["sk-main"].hint, cards(of(near))["sk-fuel"].hint], [undefined, { text: "Fuel 1 low", color: AMBER }]);

  // staleSensor: the value keeps arriving with an old timestamp and no timedOut state. Her path gives no timeout,
  // so age alone marks nothing and the reading is shown; with a timeout it is lost once it is older than that
  const old = boat();
  old.apply(values({ "electrical.batteries.house.voltage": 25.1 }, "2020-01-01T00:00:00Z"));
  old.apply(values({ "propulsion.port.revolutions": 20.5 }, "2020-01-01T01:00:00Z"));
  assert.deepEqual((cards(of(old))["sk-bank"].cells as object[])[0], { label: "Voltage", value: "25.1 V" });
  old.apply(meta({ "electrical.batteries.house.voltage": { units: "V", timeout: 30 } }));
  old.apply(values({ "propulsion.port.revolutions": 20.6 }, "2020-01-01T01:00:01Z"));
  assert.deepEqual((cards(of(old))["sk-bank"].cells as object[])[0], { label: "Voltage", value: "No data" });

  // windInstrumentFrozen and autopilotFailure change nothing an item shows. fuelGaugeStuck, batteryCellFailure,
  // chargerFailure and generatorNoStart put nothing into her stream, so there is nothing to show of them
});
