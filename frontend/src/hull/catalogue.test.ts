import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOGUE } from "./catalogue.ts";
import { SHIPD_EXAMPLES } from "./examples.ts";
import { gearParts, type GearSpec } from "./gear.ts";
import { CRUISER_SHAFTS, CRUISER_STERNDRIVES, CRUISER_VEES, LAUNCH_JETS, LAUNCH_PODS, SLOOP_SAILDRIVE, TRAWLER_GEAR } from "./gear-examples.ts";
import { hydrostatics } from "./hydrostatics.ts";
import { meshVolume, bodyMesh } from "./mesh.ts";
import { drains } from "./open.ts";
import { float } from "./stability.ts";

test("catalogue: every hull builds, floats, and its mesh holds its volume", () => {
  const names = new Set<string>();
  for (const e of CATALOGUE) {
    assert.ok(!names.has(e.name), `${e.name} twice`);
    names.add(e.name);
    assert.ok(e.group && e.note, `${e.name}: a group and a note`);
    const c = e.build();
    const h = hydrostatics(c.hull, c.waterline ?? 0);
    assert.ok(h.displacement > 0 && Number.isFinite(h.vcb), `${e.name}: floats`);
    // submerged hulls are all under the water, the rest have a waterplane
    if ((c.waterline ?? 0) > 0) assert.equal(h.waterplane, 0, `${e.name}: submerged`);
    else assert.ok(h.waterplane > 0, `${e.name}: a waterplane`);
    const full = hydrostatics(c.hull, 1e4).volume;
    const mesh = c.hull.bodies.reduce((s, b) => s + meshVolume(bodyMesh(b)), 0);
    assert.ok(Math.abs(mesh - full) < 0.02 * full, `${e.name}: mesh ${mesh} against ${full}`);
  }
  // every Ship-D example is in it, grouped
  for (const x of SHIPD_EXAMPLES) assert.notEqual(CATALOGUE.find((e) => e.name === x.name)?.group, "Other", x.name);
});

test("catalogue: every open boat floats as fitted and drains herself at rest", () => {
  const open = CATALOGUE.map((e) => ({ name: e.name, c: e.build() })).filter((x) => x.c.shell);
  assert.ok(open.length >= 3);
  for (const { name, c } of open) {
    assert.ok(c.load && c.mounts?.length, `${name}: a load and mounts`);
    const d = drains(c.shell!, float(c.hull, c.load!, 0).attitude);
    assert.ok(d.ok, `${name}: ${JSON.stringify(d)}`);
  }
});

test("catalogue: a hull with gear draws every part of its recipe on her skin", () => {
  // the sailing yacht has her keel, its bulb and her rudder besides
  const geared: [string, GearSpec, others?: number][] = [
    ["planing-cruiser-12m-shafts", CRUISER_SHAFTS],
    ["planing-cruiser-12m-v-drives", CRUISER_VEES],
    ["planing-cruiser-12m-sterndrives", CRUISER_STERNDRIVES],
    ["police-launch-11m-pods", LAUNCH_PODS],
    ["police-launch-11m-jets", LAUNCH_JETS],
    ["sailing-yacht-10m-saildrive", SLOOP_SAILDRIVE, 3],
    ["trawler-14m-gear", TRAWLER_GEAR],
  ];
  for (const [name, gear, others = 0] of geared) {
    const c = CATALOGUE.find((e) => e.name === name)!.build();
    const drawn = gearParts(c.hull.bodies[0], gear);
    // a part she has no skin for where it is put draws nothing: none of these is such a part
    for (const [group, parts] of Object.entries(gear) as [string, unknown[]][]) {
      parts.forEach((_, index) => assert.ok(drawn.some((d) => d.group === group && d.index === index), `${name}: ${group} ${index}`));
    }
    assert.equal(c.parts!.length, drawn.length + others, name);
  }
});
