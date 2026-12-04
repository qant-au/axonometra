// Axonometra: a vessel's hull as meshes for the planner's 3D view, in plan coordinates (x along the plan, y up from the
// waterline, z down the plan), which are the hull's own: the hull's x runs from the stern forward, its z to starboard.

import { gearParts, type GearKind, type GearSpec } from "../hull/gear.ts";
import { bodyMesh, ringsMesh, tubeGeometry } from "../hull/mesh.ts";
import { bulbGeometry, foilGeometry, type Vec3 } from "../hull/parts.ts";
import { ribTube } from "../hull/tube.ts";
import { bearerMeshes } from "./bearers.ts";
import { ownRudder } from "./gear-check.ts";
import { vesselLive, type VesselLive } from "./live.ts";
import { vesselFloat, vesselLie, type VesselFloat } from "./load.ts";
import { motionOf, vesselMotions, type Motion } from "./pose.ts";
import { across, vesselShells } from "./shell.ts";
import { uprightOn, type VesselSpec } from "./spec.ts";

export interface VesselMesh {
  name: string;
  positions: number[];
  indices: number[];
  /** sRGB, 0xRRGGBB. */
  color: number;
  /** Drawn see-through, so the decks inside show (the outside of the hull). */
  see?: boolean;
  /** A piece of her gear: the recipe's part it is of, by the list it is in and its place there. */
  part?: { group: keyof GearSpec; index: number };
  /** How it moves with her data, by the motion's name in the scene (pose.ts); without one it stays where it is drawn. */
  motion?: string;
}

const OUTSIDE = 0x9fb3c8;
const PLATE = 0xa7b0bd;
const TUBE = 0x5f6b7a;
const COMPONENT = 0xe0873a;
/** Propellers, fittings and seacocks in their bronze, shafts, a V-drive's unit, a jet's nozzle and a sonar in their steel, glass dark; the rest of her gear is plate like her hull. */
const BRONZE = 0xb08a4a;
const STEEL = 0xc8ccd2;
const GEAR: Partial<Record<GearKind, number>> = { propeller: BRONZE, fitting: BRONZE, seacock: BRONZE, shaft: STEEL, gearbox: STEEL, nozzle: STEEL, sonar: STEEL, window: 0x2c3e50 };

/**
 * The plates of each of her hulls: the outside of the skin see-through, the inside and every other plate solid. Not
 * the sole: the plan draws its decks itself (plan.ts), and two surfaces at one height flicker. With them what sits
 * on the hull without being its shape: a RIB's tube, a keel, its bulb and a rudder, and her gear under the water.
 * With `raised` her sonars are drawn up whatever her recipe has them at: what lowers them then is their motion (pose.ts).
 */
export function vesselMeshes(spec: VesselSpec, raised = false): VesselMesh[] {
  const gear = raised && spec.gear?.sonars ? { ...spec.gear, sonars: spec.gear.sonars.map((s) => ({ ...s, deployed: 0 })) } : spec.gear;
  const shells = vesselShells(spec);
  const out: VesselMesh[] = [];
  shells.forEach(({ open, center }, k) => {
    for (const p of open.pieces) if (p.name !== "sole") out.push({ name: p.name, ...across(p.mesh, center), color: p.name === "skin" ? OUTSIDE : PLATE, ...(p.name === "skin" ? { see: true } : {}) });
    out.push({ name: "inside", ...across(bodyMesh(open.inner, 32, open.deck, false), center), color: PLATE });
    for (const g of gear ? gearParts(open.body, gear, k) : []) {
      const motion = motionOf(g);
      out.push({ name: g.kind, ...across(ringsMesh(g.geometry), center), color: GEAR[g.kind] ?? PLATE, part: { group: g.group, index: g.index }, ...(motion ? { motion } : {}) });
    }
  });
  if (spec.tube) out.push({ name: "tube", ...ringsMesh(tubeGeometry(ribTube(shells[0].open.body, spec.tube))), color: TUBE });
  const rudder = ownRudder(spec);
  (spec.foils ?? []).forEach((f, i) => out.push({ name: "foil", ...ringsMesh(foilGeometry(f)), color: PLATE, ...(f === rudder ? { motion: `foils.${i}` } : {}) }));
  for (const b of spec.bulbs ?? []) out.push({ name: "bulb", ...ringsMesh(bulbGeometry(b)), color: PLATE });
  return out;
}

/** A box from its middle and its size (along, up, across). */
function box(c: Vec3, size: [number, number, number]): { positions: number[]; indices: number[] } {
  const [l, h, w] = size.map((v) => v / 2);
  const positions: number[] = [];
  for (const dx of [-l, l]) for (const dy of [-h, h]) for (const dz of [-w, w]) positions.push(c[0] + dx, c[1] + dy, c[2] + dz);
  // corners numbered x·4 + y·2 + z: two triangles per face
  const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  return { positions, indices: faces.flatMap(([a, b, c2, d]) => [a, b, c2, a, c2, d]) };
}

export interface VesselScene {
  meshes: VesselMesh[];
  /** The water as the boat floats with her load: a point on it and its up direction, in the hull's frame. */
  water: { point: Vec3; up: Vec3 } | null;
  /** How she floats with her load, and whether her plan draws her upright however she lies: what how she lies now is worked out from (load.ts). */
  float: VesselFloat;
  upright: boolean;
  /** What is drawn from her items' readings (live.ts). */
  live: VesselLive;
  /** How the pieces of her gear that move do so, by the name a mesh gives (pose.ts). */
  motions: Record<string, Motion>;
}

/**
 * A vessel plan in 3D: the hull's plates, what the items under her sole stand on, the recipe's components as boxes,
 * the water where her load puts it, and what of her items is drawn from a reading.
 */
export function vesselScene(building: unknown, spec: VesselSpec): VesselScene {
  const meshes = vesselMeshes(spec, true);
  for (const b of bearerMeshes(building, vesselShells(spec))) meshes.push({ name: "bearer", ...b, color: PLATE });
  const f = vesselFloat(building, spec);
  for (const p of f.placed) meshes.push({ name: p.name, ...box(p.at, p.size), color: COMPONENT });
  const upright = uprightOn(building);
  return { meshes, water: vesselLie(f, null, upright).water, float: f, upright, live: vesselLive(building), motions: vesselMotions(spec) };
}
