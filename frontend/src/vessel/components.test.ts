import assert from "node:assert/strict";
import { test } from "node:test";
import { componentMass, DENSITY, MARINE, MARINE_PACK, recordOf, RECORDS, tankCapacity } from "./components.ts";
import { defaultMass, itemMass, massFields } from "./mass.ts";

const item = (id: string, [w, d, h]: [number, number, number] = [1, 0.5, 0.2]) => ({ type: MARINE + id, w, d, h });

test("components: a plan's item is known by its type, and only the marine library's are", () => {
  assert.equal(MARINE, `pack:${MARINE_PACK}:`);
  assert.equal(recordOf(MARINE + "inboard_21kw"), RECORDS.inboard_21kw);
  assert.equal(recordOf("pack:someone.else:inboard_21kw"), null);
  assert.equal(recordOf("sofa"), null);
  assert.equal(recordOf(MARINE + "no_such_item"), null);
});

test("components: every record says what it is, and weighs by its maker's figure or as a tank by its box", () => {
  for (const [id, r] of Object.entries(RECORDS)) {
    if (r.kind === "tank") assert.ok(r.fluid && r.mass === undefined && r.path?.startsWith("tanks."), `${id} is a tank with a fluid and no fixed mass`);
    else assert.ok(r.fluid === undefined && typeof r.mass === "number" && r.mass > 0, `${id} has its maker's mass`);
    if (r.mount === "transom") assert.ok(r.kind === "engine" && r.clamp && r.clamp.every((v) => v >= 0 && v <= 1), `${id} says where its bracket seats`);
    else assert.equal(r.clamp, undefined, `${id} has no bracket`);
  }
  // where a boat's data reports them: the groups Signal K keeps
  assert.deepEqual([...new Set(Object.values(RECORDS).map((r) => r.path))].sort(), ["electrical.batteries", "navigation.anchor", "propulsion", "tanks.blackWater", "tanks.freshWater", "tanks.fuel", "tanks.wasteWater", undefined].sort());
});

test("components: a tank holds its box's volume and weighs its contents, a fuel tank its wall as well", () => {
  // the library's tank: 1.0 x 0.5 x 0.2 m = 100 litres
  assert.ok(Math.abs(tankCapacity(item("fuel_tank_diesel"))! - 0.1) < 1e-12);
  assert.equal(tankCapacity(item("inboard_21kw")), null);
  assert.equal(tankCapacity({ type: "sofa", w: 2, d: 1, h: 1 }), null);
  // diesel: 0.1 m³ at 830.6 kg/m³, and 1.6 m² of 2 mm aluminium at 2660 kg/m³
  assert.equal(componentMass(item("fuel_tank_diesel")), 91.6);
  assert.equal(componentMass(item("fuel_tank_petrol")), 83.1);
  assert.equal(componentMass(item("fresh_water_tank")), 99.9);
  assert.equal(componentMass(item("black_water_tank")), componentMass(item("grey_water_tank")));
  // resized, it holds and weighs what its new box does
  const big = item("fresh_water_tank", [2, 0.5, 0.2]);
  assert.ok(Math.abs(tankCapacity(big)! - 0.2) < 1e-12);
  assert.equal(componentMass(big), Math.round(0.2 * DENSITY.freshWater * 10) / 10);
});

test("components: a marine item's default mass is its own, whatever its box, and anything else keeps upstream's", () => {
  assert.equal(componentMass(item("inboard_21kw")), 137);
  assert.equal(defaultMass(item("inboard_21kw", [3, 3, 3])), 137);
  assert.equal(defaultMass(item("generator_7kw")), 263.5);
  // a gyro stabiliser weighs its maker's figure, and is given a boat in short tons: 5.5 of them are 4990 kg
  assert.equal(defaultMass(item("gyro_3000nms")), 249);
  assert.deepEqual([RECORDS.gyro_1000nms.kind, RECORDS.gyro_1000nms.mount, RECORDS.gyro_1000nms.boat], ["stabiliser", "bed", 4990]);
  assert.equal(defaultMass(item("battery_bank_4")), 4 * defaultMass(item("battery_agm_105ah")));
  assert.equal(componentMass({ type: "sofa", w: 2, d: 1, h: 1 }), null);
  assert.equal(defaultMass({ type: "sofa", w: 2, d: 1, h: 1 }), 60);
  assert.equal(defaultMass({ type: "pack:someone.else:crate", w: 1, d: 1, h: 1 }), 100);
  // an entered mass still wins
  assert.equal(itemMass({ ...item("inboard_21kw"), component: { mass: 150 } }), 150);
});

test("components: a tank's form shows its capacity on a vessel plan, with masses on or off", () => {
  const set = () => undefined;
  const vessel = { vessel: {}, settings: {} };
  const texts = (building: unknown, it: { type: string; w: number; d: number; h: number }, language = "en") => massFields(building, it, language, set).map((f) => (f.kind === "text" ? f.text : f.kind));
  assert.deepEqual(texts(vessel, item("fuel_tank_diesel")), ["Capacity 100 L"]);
  assert.deepEqual(texts(vessel, item("fuel_tank_diesel", [1.2, 0.6, 0.25]), "de"), ["Inhalt 180 L"]);
  assert.deepEqual(texts({ vessel: {}, settings: { mass: true } }, item("fuel_tank_diesel")), ["Capacity 100 L", "number"]);
  assert.deepEqual(texts(vessel, item("inboard_21kw")), []);
  assert.deepEqual(texts({ settings: { mass: true } }, item("fuel_tank_diesel")), [], "nothing on a building's plan");
});
