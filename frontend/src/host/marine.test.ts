import assert from "node:assert/strict";
import { test } from "node:test";
import { KINDS } from "../library-index.ts";
import { isPackHeater, isPackSensor, isRobotVacuum, packMotion, packType } from "../packs.ts";
import { MARINE_PACK, RECORDS } from "../vessel/components.ts";
import { MARINE_LIBRARY } from "./marine.ts";

const { items } = MARINE_LIBRARY;
const ROLES = ["body", "fabric", "cushion", "wood", "white", "front", "metal", "dark", "glass", "plant", "pot", "accent"];

test("marine: the pack is plain furniture data, with nothing a shop would have to sign", () => {
  assert.equal(MARINE_LIBRARY.id, MARINE_PACK);
  assert.match(MARINE_LIBRARY.id, /^[a-z0-9][a-z0-9_.-]{0,39}$/);
  assert.ok(!MARINE_LIBRARY.id.startsWith("mastershort."));
  assert.equal(MARINE_LIBRARY.features, undefined);
  assert.equal(MARINE_LIBRARY.module, undefined);
  assert.ok((MARINE_LIBRARY.description ?? "").length <= 400);
  assert.ok(items.length > 40 && items.length <= 200, `${items.length} items`);
});

test("marine: every item has a record and every record an item", () => {
  assert.deepEqual(items.map((it) => it.id).sort(), Object.keys(RECORDS).sort());
  assert.equal(new Set(items.map((it) => it.id)).size, items.length, "no id twice");
});

test("marine: every item is within what the pack format takes, so the pack stays importable", () => {
  const within = (v: number | undefined, lo: number, hi: number) => v === undefined || (v >= lo && v <= hi);
  for (const it of items) {
    assert.match(it.id, /^[a-z0-9][a-z0-9_.-]{0,39}$/);
    assert.deepEqual(Object.keys(it.name).sort(), ["de", "en"], `${it.id} is named in English and German`);
    for (const text of [...Object.values(it.name), ...Object.values(it.variant ?? {})]) assert.ok(text.length >= 1 && text.length <= 80);
    assert.ok(it.size.length === 3 && it.size.every((m) => m >= 0.01 && m <= 10), `${it.id} size ${it.size}`);
    assert.ok(it.parts.length >= 1 && it.parts.length <= 60, `${it.id} has ${it.parts.length} parts`);
    assert.ok((KINDS as readonly string[]).includes(it.group ?? ""), `${it.id} is in a library section (${it.group})`);
    assert.deepEqual(it.room, [], `${it.id} is offered everywhere`);
    assert.ok((it.tags ?? []).length <= 12 && (it.tags ?? []).every((t) => t.length >= 1 && t.length <= 30));
    // it stands on its level at its own height: nothing of upstream's mounting, lamps, surfaces or stairs
    for (const key of ["mount", "wall_y", "surface", "vehicle", "hole", "light", "electric", "slots"] as const) assert.equal(it[key], undefined, `${it.id} sets no ${key}`);
    for (const [i, p] of it.parts.entries()) {
      const at = `${it.id} part ${i}`;
      assert.ok(within(p.x, -0.5, 0.5) && within(p.z, -0.5, 0.5) && within(p.tx, -0.5, 0.5) && within(p.tz, -0.5, 0.5), `${at} centre`);
      assert.ok(within(p.w, 0.001, 1) && within(p.d, 0.001, 1) && within(p.h, 0.001, 1) && within(p.tw, 0.001, 1) && within(p.td, 0.001, 1), `${at} extent`);
      assert.ok(within(p.y, 0, 1), `${at} level`);
      assert.ok(p.color.match(/^#[0-9a-f]{6}$/i) || ROLES.includes(p.color), `${at} colour ${p.color}`);
      assert.ok(p.top === undefined || p.top.match(/^#[0-9a-f]{6}$/i) || ROLES.includes(p.top), `${at} top colour`);
      assert.ok(p.fix === undefined || /^[wdh]{1,3}$/.test(p.fix), `${at} fix`);
      assert.equal(p.bind, undefined, `${at} is still`);
    }
  }
});

test("marine: an item's drawing stays inside its box, which is what the placement check measures", () => {
  const EPS = 1e-9;
  for (const it of items)
    for (const [i, p] of it.parts.entries()) {
      const at = `${it.id} part ${i}`;
      // a part that keeps its size when the item is resized is measured against the box as it comes from the library
      assert.ok(p.y + p.h <= 1 + EPS, `${at} ends at ${p.y + p.h} of the height`);
      // a cylinder is as wide as the smaller of its two measures in metres, not in shares
      const [w, d] = p.shape === "cyl" && (p.axis ?? "y") === "y" ? (() => {
        const dia = Math.min(p.w * it.size[0], p.d * it.size[1]);
        return [dia / it.size[0], dia / it.size[1]];
      })() : [p.w, p.d];
      for (const [c, e, name] of [[p.x, w, "length"], [p.z, d, "breadth"], [p.tx ?? p.x, p.tw ?? w, "length at its top"], [p.tz ?? p.z, p.td ?? d, "breadth at its top"]] as const)
        assert.ok(Math.abs(c) + e / 2 <= 0.5 + EPS, `${at} reaches ${Math.abs(c) + e / 2} of the ${name}`);
    }
});

test("marine: variants of one thing share a family and name their chip, and no item is one upstream knows by its id", () => {
  const families = new Map<string, typeof items>();
  for (const it of items) families.set(it.family ?? "", [...(families.get(it.family ?? "") ?? []), it]);
  assert.ok(!families.has(""), "every item has a family");
  assert.ok(!families.has("sensor"), "upstream reads the family \"sensor\" as a sensor model");
  for (const [name, of] of families) {
    if (of.length === 1) continue;
    assert.equal(new Set(of.map((it) => it.variant?.en)).size, of.length, `${name}: each variant has its own chip`);
    assert.ok(of.every((it) => it.variant?.en && it.variant.de), `${name}: chips in both languages`);
    assert.equal(new Set(of.map((it) => it.name.en)).size, 1, `${name}: one name`);
  }
  for (const it of items) {
    const type = packType(MARINE_PACK, it.id);
    assert.ok(!packMotion(type) && !isPackSensor(type) && !isRobotVacuum(type) && !isPackHeater(type), `${it.id} is plain furniture`);
  }
});
