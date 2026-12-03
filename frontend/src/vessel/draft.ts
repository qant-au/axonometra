// Axonometra: a vessel's draft as she is drawn: her deepest point below the waterline her hull is drawn to, with her
// sonar up and with it down, and the part that reaches it. A draft her owner stated is kept in her recipe
// (spec.stated) and set against the drawing here: one that disagrees is said, never taken quietly. Where she floats
// with her load is another matter (load.ts).

import { vesselMeshes } from "./meshes.ts";
import type { VesselSpec } from "./spec.ts";

export interface Draft {
  /** Her deepest point below her drawn waterline with every sonar up (m), and the drawn part that reaches it ("skin" is her hull). */
  up: number;
  deepest: string;
  /** The same with every sonar lowered. */
  down: number;
  /** The draft her owner stated, when one was; and whether the drawing, sonar up, is that to the millimetre. */
  stated: number | null;
  agrees: boolean;
}

function deepest(spec: VesselSpec): { depth: number; part: string } {
  let best = { depth: -Infinity, part: "" };
  for (const m of vesselMeshes(spec)) for (let i = 1; i < m.positions.length; i += 3) if (-m.positions[i] > best.depth) best = { depth: -m.positions[i], part: m.name };
  return best;
}

export function vesselDraft(spec: VesselSpec): Draft {
  const sonars = spec.gear?.sonars ?? [];
  const lowered = (deployed: number) => deepest(sonars.length ? { ...spec, gear: { ...spec.gear, sonars: sonars.map((s) => ({ ...s, deployed })) } } : spec);
  const up = lowered(0);
  const stated = spec.stated?.draft ?? null;
  return { up: up.depth, deepest: up.part, down: sonars.length ? lowered(1).depth : up.depth, stated, agrees: stated === null || Math.abs(stated - up.depth) < 5e-4 };
}
