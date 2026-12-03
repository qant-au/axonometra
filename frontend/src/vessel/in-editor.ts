// Axonometra: what the editor shows of a vessel plan beyond its own drawing. The hull code stays in the vessel bundle
// (load-vessel.ts), fetched the first time a vessel plan asks for it; until it is there nothing is shown.

import { nothing, svg, type TemplateResult } from "lit";
import { loadVessel } from "../load-vessel.ts";
import type { Floor, Vec2 } from "../model.ts";
import { vesselOf } from "./spec.ts";

/** A level's depth in quarters from its top down: the top line is drawn strongest. */
const SHARES = [1, 0.75, 0.5, 0.25];

let linesFor = "";
let lines: Vec2[][][] = [];

/**
 * On a level with no rooms (the bilge), the inside of her plating in the plan: at the level's top, where the space is
 * widest, and fainter at each quarter of its depth below, so it shows where an item of a given breadth can stand.
 */
export function vesselLines(building: unknown, floor: Floor | undefined, toScreen: (p: Vec2) => Vec2, redraw: () => void): TemplateResult | typeof nothing {
  const spec = vesselOf(building);
  if (!spec || !floor || floor.rooms.length) return nothing;
  const key = JSON.stringify([spec.hull, spec.open, floor.elevation, floor.height]);
  if (key !== linesFor) {
    linesFor = key;
    lines = [];
    void loadVessel().then((m) => {
      if (linesFor !== key) return;
      lines = m.skinLines(spec, SHARES.map((t) => floor.elevation + t * floor.height));
      redraw();
    });
  }
  return svg`<g pointer-events="none" fill="none" stroke="#37e0ff">${lines.map((outlines, i) =>
    outlines.map((o) => svg`<polygon stroke-opacity=${i ? 0.25 : 0.7} points=${o.map((p) => toScreen(p).join(",")).join(" ")} />`),
  )}</g>`;
}
