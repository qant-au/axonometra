import assert from "node:assert/strict";
import { test } from "node:test";
import type { Furniture } from "../model.ts";
import { EXAMPLE_VESSELS } from "../plans/examples.ts";
import { FLUID_COLOR, MARINE, RECORDS } from "./components.ts";
import { shareOf, vesselLive } from "./live.ts";
import { vesselScene } from "./meshes.ts";
import { vesselBuilding } from "./plan.ts";

const spec = EXAMPLE_VESSELS["fishing-boat-6.5m"].spec;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

/** A made-up plan: a tank, a battery turned a quarter and an outboard on her lower level, and a sideboard. */
function plan(more: Record<string, Partial<Furniture>> = {}) {
  const b = vesselBuilding(spec);
  const item = (id: string, type: string, w: number, d: number, h: number, over: Partial<Furniture> = {}) =>
    b.floors[0].furniture.push({ id, type, x: 2, z: 0, rotation: 0, w, d, h, variant: null, entity: null, power: null, mount_y: 0.1, ...over, ...more[id] } as Furniture);
  item("tank", MARINE + "fresh_water_tank", 1, 0.5, 0.2);
  item("bank", MARINE + "battery_bank_2", 0.328, 0.342, 0.236, { x: 3, z: 0.4, rotation: 90 });
  item("motor", MARINE + "outboard_85kw", 0.828, 0.534, 1.624, { x: 0 });
  item("side", "sideboard", 1, 0.4, 0.8);
  return b;
}

test("live: a tank's whole box fills up its height in its fluid's colour, from the signal its level is linked to", () => {
  const b = plan();
  const y = b.floors[0].elevation + 0.1;
  const none = vesselLive(b);
  assert.deepEqual(none.fills[0], { box: { x: 2, z: 0, w: 1, d: 0.5, rotation: 0, y, h: 0.2 }, along: "h", color: FLUID_COLOR.freshWater, link: null });
  assert.equal(vesselLive(plan({ tank: { binds: { level: "sensor.sk_tanks_fresh_water_0_current_level" } } })).fills[0].link, "sensor.sk_tanks_fresh_water_0_current_level");
  // it has one slot, so the item's own entity is its level where that is a sensor, as the engine reads its status light
  assert.equal(vesselLive(plan({ tank: { entity: "sensor.water" } })).fills[0].link, "sensor.water");
  assert.equal(vesselLive(plan({ tank: { entity: "switch.pump" } })).fills[0].link, null);
  assert.equal(vesselLive(plan({ tank: { entity: "sensor.water", binds: { level: "sensor.other" } } })).fills[0].link, "sensor.other");
});

test("live: a battery's gauge is a bar along one long side, just over its box, and reads its state of charge only", () => {
  const b = plan({ bank: { binds: { charge: "sensor.sk_electrical_batteries_house_capacity_state_of_charge", charging: "sensor.sk_electrical_batteries_house_current" } } });
  const [, gauge] = vesselLive(b).fills;
  const top = b.floors[0].elevation + 0.1 + 0.236;
  assert.equal(gauge.along, "w");
  assert.equal(gauge.link, "sensor.sk_electrical_batteries_house_capacity_state_of_charge");
  // turned a quarter with the bank, its length runs down the plan, and its side of the bank is across it
  assert.deepEqual({ ...gauge.box, x: r4(gauge.box.x), z: r4(gauge.box.z), y: r4(gauge.box.y) }, { x: r4(3 - (0.342 - 0.03) / 2), z: 0.4, w: 0.328, d: 0.03, rotation: 90, y: r4(top + 0.005), h: 0.012 });
  // the bank's own entity is not its charge: it has two slots
  assert.equal(vesselLive(plan({ bank: { entity: "sensor.house" } })).fills[1].link, null);
});

test("live: an outboard tilts about where its bracket seats, and nothing else of a plan is drawn from a reading", () => {
  const { fills, tilts } = vesselLive(plan());
  assert.equal(fills.length, 2);
  const [along, up] = RECORDS.outboard_85kw.clamp!;
  assert.deepEqual(tilts, { motor: [(along - 0.5) * 0.828, (up - 0.5) * 1.624] });
  // the seat is inside her box
  assert.ok(Math.abs(tilts.motor[0]) < 0.414 && Math.abs(tilts.motor[1]) < 0.812);
  assert.deepEqual(vesselLive(vesselBuilding(spec)), { fills: [], tilts: {} });
  assert.deepEqual(vesselLive(null), { fills: [], tilts: {} });
  assert.deepEqual(vesselScene(plan(), spec).live, vesselLive(plan()));
});

test("live: a reading is a share, and no reading is none", () => {
  const st = (state: string, attributes: Record<string, unknown> = {}) => ({ state, attributes });
  // a boat's own signal: the ratio it was sent as, whatever its state is shown in
  assert.equal(shareOf(st("62", { unit_of_measurement: "%", signalk_value: 0.62 })), 0.62);
  assert.equal(shareOf(st("1.2", { signalk_value: 1.2 })), 1);
  assert.equal(shareOf(st("-0.1", { signalk_value: -0.1 })), 0);
  // any other: a percentage, or a number up to 1
  assert.equal(shareOf(st("62", { unit_of_measurement: "%" })), 0.62);
  assert.equal(shareOf(st("0.5", { unit_of_measurement: "%" })), 0.005);
  assert.equal(shareOf(st("62")), 0.62);
  assert.equal(shareOf(st("0.4")), 0.4);
  assert.equal(shareOf(st("0")), 0);
  assert.equal(shareOf(st("250")), 1);
  // lost, or not a number: none, which is not the same as empty
  for (const lost of ["unavailable", "unknown", "", " ", "on"]) assert.equal(shareOf(st(lost)), null, `"${lost}"`);
  assert.equal(shareOf(st("unavailable", { signalk_stale: true })), null);
  assert.equal(shareOf(undefined), null);
});
