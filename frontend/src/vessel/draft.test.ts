import assert from "node:assert/strict";
import { test } from "node:test";
import { MARINE_LIBRARY } from "../host/marine.ts";
import { bottomPoint } from "../hull/parts.ts";
import { EXAMPLE_VESSELS } from "../plans/examples.ts";
import { vesselDefaults, vesselPlan } from "../wizard/flow.ts";
import { HULL_TYPES } from "../wizard/hulls.ts";
import { OUTBOARD_TILT, RECORDS, SLOT } from "./components.ts";
import { outboardUnder, vesselDraft, vesselLowered } from "./draft.ts";
import { vesselShells } from "./shell.ts";
import type { VesselSpec } from "./spec.ts";

const spec = EXAMPLE_VESSELS["fishing-boat-6.5m"].spec;
const near = (a: number, b: number, eps: number, what: string) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} against ${b}`);

test("draft: her deepest point below her drawn waterline, and the part that reaches it", () => {
  const bare = vesselDraft(spec);
  near(bare.up, 0.36, 1e-9, "the plate boat's hull");
  assert.deepEqual([bare.deepest, bare.down, bare.now, bare.reaches, bare.stated, bare.agrees], ["skin", bare.up, bare.up, "skin", null, true]);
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
    // as it is now: her recipe has it so far down, and once it is under her hull it is what she draws to
    near(d.now, Math.max(0.36, deployed * 0.3 - skin), 1e-9, "now");
    assert.equal(d.reaches, deployed * 0.3 - skin > 0.36 ? "sonar" : "skin");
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

test("draft: an outboard reaches under its seat as the library draws it, at every share of its tilt", () => {
  for (const kw of ["37", "85", "147", "221"]) {
    const item = MARINE_LIBRARY.items.find((i) => i.id === `outboard_${kw}kw`)!;
    const { clamp, transom, size } = RECORDS[item.id];
    const [length, , height] = size!;
    const [face, seat] = clamp!;
    for (let up = 0; up <= 1.0001; up += 0.05) {
      const a = (up * OUTBOARD_TILT * Math.PI) / 180;
      // every drawn part's side, by its four corners: one that tilts is turned about the seat, its leg aft and up
      let lowest = -Infinity;
      for (const p of item.parts)
        for (const x of [p.x - p.w / 2, p.x + p.w / 2])
          for (const y of [p.y, p.y + p.h]) {
            const [aft, below] = [(face - 0.5 - x) * length, (seat - y) * height];
            lowest = Math.max(lowest, p.bind?.slot === SLOT.tilt ? below * Math.cos(a) - aft * Math.sin(a) : below);
          }
      near(outboardUnder(length, height, clamp!, seat - transom! / height, up), lowest, 1e-9, `${kw} kW at ${up.toFixed(2)}`);
    }
    // down, it reaches to the foot of its box
    near(outboardUnder(length, height, clamp!, seat - transom! / height, 0), seat * height, 1e-12, `${kw} kW down`);
  }
});

test("draft: the outboards on her plan count, down to their skegs and tilted clear of her hull's draft", () => {
  const plan = vesselPlan(vesselDefaults("fishing-boat-6.5m"));
  const boat = plan.vessel as VesselSpec;
  const boards = plan.floors.flatMap((f) => f.furniture.filter((i) => i.type.includes("outboard")).map((i) => ({ id: i.id, foot: f.elevation + (i.mount_y ?? 0) })));
  assert.equal(boards.length, 2);
  // her recipe alone knows nothing of them
  assert.deepEqual([vesselDraft(boat).down, vesselDraft(boat).reaches], [0.36, "skin"]);
  const d = vesselDraft(boat, plan);
  near(d.down, -boards[0].foot, 1e-9, "down, to the foot of an outboard's box");
  assert.ok(d.down > 0.7, "which is well under her hull");
  assert.deepEqual([d.up, d.deepest, d.now, d.reaches, d.agrees], [0.36, "skin", d.down, "outboard", true]);
  // her plan's switch tilts them all the way up, and a state given says how she is now: half way, between the two
  const up = { ...plan, settings: { ...plan.settings, outboards_up: true } };
  assert.deepEqual([vesselDraft(boat, up).now, vesselDraft(boat, up).reaches, vesselDraft(boat, up).down], [0.36, "skin", d.down]);
  const half = vesselDraft(boat, plan, { sonars: [], outboards: Object.fromEntries(boards.map((b) => [b.id, { up: 0.5, read: true }])) });
  assert.ok(half.now > 0.36 && half.now < d.down && half.reaches === "outboard", JSON.stringify(half));
  // one of the two still down holds her draft there
  near(vesselDraft(boat, plan, { sonars: [], outboards: { [boards[0].id]: { up: 1, read: true }, [boards[1].id]: { up: 0, read: false } } }).now, d.down, 1e-12, "one down");
});

test("lowered: one state for what lowers or tilts, an outboard's from its reading and else from her plan's switch", () => {
  const plan = vesselPlan(vesselDefaults("fishing-boat-6.5m"));
  const boat = plan.vessel as VesselSpec;
  const ids = plan.floors.flatMap((f) => f.furniture.filter((i) => i.type.includes("outboard")).map((i) => i.id));
  const down = Object.fromEntries(ids.map((id) => [id, { up: 0, read: false }]));
  assert.deepEqual(vesselLowered(plan, boat, {}), { sonars: [], outboards: down });
  const up = { ...plan, settings: { ...plan.settings, outboards_up: true } };
  assert.deepEqual(vesselLowered(up, boat, {}).outboards, Object.fromEntries(ids.map((id) => [id, { up: 1, read: false }])));
  // the first one's tilt is linked: its reading is the ratio her data sends, and while it is lost her plan says
  const linked = { ...up, floors: plan.floors.map((f) => ({ ...f, furniture: f.furniture.map((i) => (i.id === ids[0] ? { ...i, binds: { tilt: "sensor.sk_trim" } } : i)) })) };
  const trim = (share: number) => ({ "sensor.sk_trim": { state: String(share * 100), attributes: { signalk_value: share } } });
  assert.deepEqual(vesselLowered(linked, boat, trim(0.4)).outboards, { [ids[0]]: { up: 0.4, read: true }, [ids[1]]: { up: 1, read: false } });
  assert.deepEqual(vesselLowered(linked, boat, { "sensor.sk_trim": { state: "unavailable", attributes: {} } }).outboards[ids[0]], { up: 1, read: false });
  assert.deepEqual(vesselLowered(linked, boat, {}).outboards[ids[0]], { up: 1, read: false });
  // a sonar is as far down as her recipe has it, and no further than all the way
  const sonar = { x: 3.7, off: 0, diameter: 0.15, stroke: 0.3, trunk: 0.4 };
  assert.deepEqual(vesselLowered(plan, { ...boat, gear: { sonars: [sonar, { ...sonar, deployed: 0.5 }, { ...sonar, deployed: 3 }] } }, {}).sonars, [0, 0.5, 1]);
  // a building has nothing that does
  assert.deepEqual(vesselLowered({ floors: [] }, boat, {}), { sonars: [], outboards: {} });
});
