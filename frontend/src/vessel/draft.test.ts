import assert from "node:assert/strict";
import { test } from "node:test";
import { bottomPoint } from "../hull/parts.ts";
import { EXAMPLE_VESSELS } from "../plans/examples.ts";
import { vesselDefaults, vesselPlan } from "../wizard/flow.ts";
import { HULL_TYPES } from "../wizard/hulls.ts";
import { vesselDraft } from "./draft.ts";
import { vesselShells } from "./shell.ts";
import type { VesselSpec } from "./spec.ts";

const spec = EXAMPLE_VESSELS["fishing-boat-6.5m"].spec;
const near = (a: number, b: number, eps: number, what: string) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} against ${b}`);

test("draft: her deepest point below her drawn waterline, and the part that reaches it", () => {
  const bare = vesselDraft(spec);
  near(bare.up, 0.36, 1e-9, "the plate boat's hull");
  assert.deepEqual([bare.deepest, bare.down, bare.stated, bare.agrees], ["skin", bare.up, null, true]);
  // a rudder hung under her reaches deeper than her hull
  const rudder = { root: [0.25, -0.36, 0] as [number, number, number], rootChord: 0.28, tipChord: 0.2, span: 0.42 };
  const hung = vesselDraft({ ...spec, gear: { rudders: [rudder] } });
  near(hung.up, 0.78, 1e-9, "to the rudder's foot");
  assert.equal(hung.deepest, "rudder");
  // every hull type the wizard makes draws to the draft it was given, before her gear is on her: a sloop's is her keel's bulb
  for (const h of HULL_TYPES) {
    const d = vesselDraft({ ...vesselPlan(vesselDefaults(h.id)).vessel, gear: undefined });
    near(d.up, h.measures.draft, 1e-4, h.id);
    assert.equal(d.deepest, h.id === "fin-keel-sloop" ? "bulb" : "skin", h.id);
  }
});

test("draft: with her sonar up it is inside her; lowered, she draws its stroke more where it stands", () => {
  const sonar = { x: 3.7, off: 0, diameter: 0.15, stroke: 0.3, trunk: 0.4 };
  const skin = bottomPoint(vesselShells(spec)[0].open.body, 3.7, 0)!.point[1];
  for (const deployed of [0, 0.5, 1]) {
    const d = vesselDraft({ ...spec, gear: { sonars: [{ ...sonar, deployed }] } });
    near(d.up, 0.36, 1e-9, "up, whatever it is at now");
    near(d.down, 0.3 - skin, 1e-9, "down");
    assert.equal(d.deepest, "skin");
  }
  assert.ok(0.3 - skin > 0.36, "which here is deeper than her hull");
  // a short one forward, where her bottom has risen, lowers into water she already draws
  const short = vesselDraft({ ...spec, gear: { sonars: [{ ...sonar, x: 5, stroke: 0.1 }] } });
  assert.equal(short.down, short.up);
});

test("draft: a stated draft that is not the drawing's is said, to the millimetre", () => {
  const stated = (draft: number, more: Partial<VesselSpec> = {}) => vesselDraft({ ...spec, stated: { draft }, ...more });
  assert.deepEqual([stated(0.36).stated, stated(0.36).agrees], [0.36, true]);
  assert.equal(stated(0.3604).agrees, true, "within the millimetre");
  assert.equal(stated(0.361).agrees, false);
  assert.equal(stated(0.3).agrees, false, "she is drawn deeper than was said");
  const rudder = { root: [0.25, -0.36, 0] as [number, number, number], rootChord: 0.28, tipChord: 0.2, span: 0.42 };
  const hung = stated(0.36, { gear: { rudders: [rudder] } });
  assert.deepEqual([hung.agrees, hung.deepest], [false, "rudder"], "her gear reaches below what was said");
  // lowering the sonar is no disagreement: the stated draft is with it up
  assert.equal(stated(0.36, { gear: { sonars: [{ x: 3.7, off: 0, diameter: 0.15, stroke: 0.3, trunk: 0.4, deployed: 1 }] } }).agrees, true);
  assert.equal(vesselDraft({ ...spec, stated: {} }).stated, null);
});
