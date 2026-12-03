// Axonometra: the inside of a vessel's plating at a height, as lines for the editor's plan: what a level with no rooms
// (the bilge, plan.ts) shows of the hull it lies in.

import type { Vec2 } from "../model.ts";
import { bodyOutlineAt } from "../hull/sections.ts";
import { vesselShells } from "./shell.ts";
import type { VesselSpec } from "./spec.ts";

/** The inside of the plating at each height, in plan ([x, z]): one outline for each hull that is there at that height. */
export function skinLines(spec: VesselSpec, heights: readonly number[]): Vec2[][][] {
  const shells = vesselShells(spec);
  return heights.map((y) =>
    shells.flatMap(({ open, center }) => {
      const outline = bodyOutlineAt(open.inner, y);
      return outline ? [outline.map(([x, z]): Vec2 => [x, z + center])] : [];
    }),
  );
}
