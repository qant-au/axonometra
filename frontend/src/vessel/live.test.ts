import assert from "node:assert/strict";
import { test } from "node:test";
import { axes } from "../hull/stability.ts";
import type { Furniture } from "../model.ts";
import { EXAMPLE_VESSELS } from "../plans/examples.ts";
import { FLUID_COLOR, MARINE, RECORDS } from "./components.ts";
import { liquidIn, shareOf, vesselLive, type Solid } from "./live.ts";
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

test("live: what is in a tank is its box cut level with the sea, at the height that holds its share", () => {
  const box = { x: 2, z: 0.3, w: 1.2, d: 0.6, rotation: 0, y: -0.2, h: 0.4 };
  const whole = box.w * box.d * box.h;
  const points = (s: Solid) => Array.from({ length: s.positions.length / 3 }, (_, k) => s.positions.slice(3 * k, 3 * k + 3));
  // the volume its faces close in, which is right only with every face wound to look outward
  const volume = (s: Solid) => {
    const p = points(s);
    let six = 0;
    for (let i = 0; i < s.indices.length; i += 3) {
      const [a, b, c] = [p[s.indices[i]], p[s.indices[i + 1]], p[s.indices[i + 2]]];
      six += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
    return six / 6;
  };
  const near = (a: number, b: number, what: string, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} against ${b}`);
  /** How high the liquid stands up one wall of the box: at this place along one of its own axes. */
  const reach = (s: Solid, axis: 0 | 2, at: number) => Math.max(...points(s).filter((p) => Math.abs(p[axis] - at) < 1e-9).map((p) => p[1]));

  // she lies level: the box from its bottom up to its share of its height, in the box's own frame
  const flat = liquidIn(box, 0.25, [0, 1, 0])!;
  const ys = points(flat).map((p) => p[1]);
  near(Math.min(...ys), 0, "from its bottom");
  near(Math.max(...ys), 0.1, "to a quarter of its height");
  near(volume(flat), 0.25 * whole, "a quarter of the box");
  assert.deepEqual([Math.min(...points(flat).map((p) => p[0])), Math.max(...points(flat).map((p) => p[0])), Math.min(...points(flat).map((p) => p[2])), Math.max(...points(flat).map((p) => p[2]))], [-0.6, 0.6, -0.3, 0.3]);

  // heeled and trimmed: the same volume, inside the box, and its top one level plane
  for (const [heel, trim] of [[0.35, 0], [-0.35, 0.1], [0, -0.2], [1, 0.3]])
    for (const share of [0.02, 0.3, 0.5, 0.97]) {
      const { up } = axes(heel, trim);
      const s = liquidIn(box, share, up)!;
      const what = `heel ${heel}, trim ${trim}, ${share}`;
      near(volume(s), share * whole, what, 1e-9);
      for (const p of points(s)) assert.ok(Math.abs(p[0]) <= 0.6 + 1e-9 && p[1] >= -1e-9 && p[1] <= 0.4 + 1e-9 && Math.abs(p[2]) <= 0.3 + 1e-9, `${what}: inside its box`);
      const heights = points(s).map((p) => p[0] * up[0] + p[1] * up[1] + p[2] * up[2]);
      assert.ok(heights.filter((h) => Math.abs(h - Math.max(...heights)) < 1e-9).length >= 3, `${what}: its top is level`);
    }
  // she lists to starboard: what is in the tank stands higher up its starboard wall than up its port one
  const listed = liquidIn(box, 0.5, axes(0.2, 0).up)!;
  assert.ok(reach(listed, 2, 0.3) > 0.2 + 0.05 && reach(listed, 2, -0.3) < 0.2 - 0.05);
  near(reach(listed, 2, 0.3) - reach(listed, 2, -0.3), 0.6 * Math.tan(0.2), "by her list across its breadth");
  // down by the bow: higher up its forward wall
  const bowDown = liquidIn(box, 0.5, axes(0, 0.1).up)!;
  near(reach(bowDown, 0, 0.6) - reach(bowDown, 0, -0.6), 1.2 * Math.tan(0.1), "by her trim along its length");
  // a tank turned a quarter lies with its length across her: her list is then along it
  const turned = liquidIn({ ...box, rotation: 90 }, 0.5, axes(0.2, 0).up)!;
  near(reach(turned, 0, 0.6) - reach(turned, 0, -0.6), 1.2 * Math.tan(0.2), "a turned tank");
  near(reach(turned, 2, 0.3), reach(turned, 2, -0.3), "and level across it");

  // nothing in it is nothing drawn; full is the whole box, whatever she does
  assert.deepEqual([liquidIn(box, 0, [0, 1, 0]), liquidIn(box, Number.NaN, [0, 1, 0])], [null, null]);
  for (const share of [1, 1.2]) {
    const full = liquidIn(box, share, axes(0.3, 0.1).up)!;
    assert.deepEqual([full.positions.length, full.indices.length], [72, 36]);
    near(volume(full), whole, "the whole box");
  }
});
