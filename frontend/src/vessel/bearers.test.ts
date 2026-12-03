import assert from "node:assert/strict";
import { test } from "node:test";
import { bottomPoint } from "../hull/parts.ts";
import type { Furniture } from "../model.ts";
import { EXAMPLE_VESSELS } from "../plans/examples.ts";
import { bearerMeshes, bearersOf, type Plate } from "./bearers.ts";
import { bedHeight, type Box } from "./check.ts";
import { MARINE, RECORDS } from "./components.ts";
import { vesselScene } from "./meshes.ts";
import { vesselBuilding } from "./plan.ts";
import { vesselShells } from "./shell.ts";

const spec = EXAMPLE_VESSELS["fishing-boat-6.5m"].spec;
const shells = vesselShells(spec);
const [shell] = shells;
const t = spec.open.plating;
const tank = (over: Partial<Box> = {}): Box => {
  const b = { x: 2, z: 0, w: 1, d: 0.5, rotation: 0, y: 0, h: 0.2, ...over };
  return "y" in over ? b : { ...b, y: bedHeight(shell, b)! };
};
/** A plate's corners as [x, y, z]. */
const corners = (p: Plate) => Array.from({ length: p.positions.length / 3 }, (_, i) => p.positions.slice(3 * i, 3 * i + 3));
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const range = (vs: number[]) => [Math.min(...vs), Math.max(...vs)].map(r4);

test("bearers: a tank under the sole lies in two saddles across it, cut to her bottom", () => {
  const b = tank();
  const saddles = bearersOf(shell, b, RECORDS.fuel_tank_diesel);
  assert.equal(saddles.length, 2);
  for (const [i, s] of saddles.entries()) {
    const c = corners(s);
    // a plate of her own plating, 0.3 of the tank's length either side of its middle, right across it
    assert.deepEqual(range(c.map((p) => p[0])), [2 + (i ? 0.3 : -0.3) - t / 2, 2 + (i ? 0.3 : -0.3) + t / 2].map(r4));
    assert.deepEqual(range(c.map((p) => p[2])), [-0.25, 0.25]);
    // from the tank's base down to the inside of her plating, and nowhere through it
    assert.equal(Math.max(...c.map((p) => p[1])), b.y);
    for (const [x, y, z] of c) assert.ok(y >= bottomPoint(shell.open.inner, x, z)!.point[1] - 0.002, `on her bottom at ${x}, ${z}`);
    assert.ok(Math.min(...c.map((p) => p[1])) < b.y - 0.03, "deepest over her keel");
    assert.ok(s.indices.every((k) => k < c.length) && s.indices.length % 3 === 0);
  }
  // lifted, it stands on taller ones
  const lifted = bearersOf(shell, { ...b, y: b.y + 0.1 }, RECORDS.fuel_tank_diesel);
  assert.equal(Math.max(...corners(lifted[0]).map((p) => p[1])), b.y + 0.1);
  assert.deepEqual(range(corners(lifted[0]).map((p) => p[1]))[0], range(corners(saddles[0]).map((p) => p[1]))[0]);
});

test("bearers: an engine on its bed stands on two bearers along it, and they turn with it", () => {
  const b = tank({ w: 0.715, d: 0.485, h: 0.545 });
  const bearers = bearersOf(shell, b, RECORDS.inboard_21kw);
  assert.equal(bearers.length, 2);
  assert.deepEqual(range(corners(bearers[0]).map((p) => p[0])), [2 - 0.3575, 2 + 0.3575]);
  assert.deepEqual(range(corners(bearers[1]).map((p) => p[2])), [0.4 * 0.485 - t / 2, 0.4 * 0.485 + t / 2].map(r4));
  // a quarter turn: its length lies across the boat, and so do its bearers
  const turned = { ...b, rotation: 90 };
  const across = bearersOf(shell, { ...turned, y: bedHeight(shell, turned)! }, RECORDS.inboard_21kw);
  assert.deepEqual(range(corners(across[0]).map((p) => p[2])), [-0.3575, 0.3575]);
});

test("bearers: nothing stands on plates on the sole, on a transom mount, over the stem or flat on her plating", () => {
  const { sole } = shell.open;
  assert.deepEqual(bearersOf(shell, tank({ y: sole.y }), RECORDS.fuel_tank_diesel), []);
  assert.deepEqual(bearersOf(shell, tank({ y: sole.y + 0.3 }), RECORDS.battery_agm_105ah), []);
  assert.deepEqual(bearersOf(shell, tank({ x: -0.4, y: -0.6, h: 1.8 }), RECORDS.outboard_147kw), []);
  assert.deepEqual(bearersOf(shell, tank({ y: -0.2 }), RECORDS.anchor_10kg), []);
  // outside her plating there is no bottom to stand on
  assert.deepEqual(bearersOf(shell, tank({ z: 4, y: -0.2 }), RECORDS.fuel_tank_diesel), []);
});

test("bearers: a plan's marine items under the sole get theirs in the 3D scene, with masses off", () => {
  const b = vesselBuilding(spec);
  const at = tank();
  const item = (id: string, type: string, on: number, more: Partial<Furniture> = {}) =>
    b.floors[on].furniture.push({ id, type, x: at.x, z: at.z, rotation: 0, w: at.w, d: at.d, h: at.h, variant: null, mount_y: Math.round((at.y - b.floors[on].elevation) * 1000) / 1000, ...more } as Furniture);
  assert.deepEqual(bearerMeshes(b, shells), []);
  assert.equal(vesselScene(b, spec).meshes.filter((m) => m.name === "bearer").length, 0);
  item("t", MARINE + "fuel_tank_diesel", 0);
  item("s", "sideboard", 0, { x: 3.5 });
  item("d", MARINE + "battery_agm_105ah", 1, { mount_y: 0 });
  assert.equal(bearerMeshes(b, shells).length, 2, "the tank's two saddles; upstream's furniture and what stands on the sole have none");
  const scene = vesselScene(b, spec);
  assert.equal(scene.meshes.filter((m) => m.name === "bearer").length, 2);
  assert.equal((b.settings as { mass?: boolean }).mass, undefined);
});
