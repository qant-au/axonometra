// Axonometra: what an item under the sole stands on. A tank lies in two saddles across it and an engine on two
// bearers along it, each a plate of the hull's own thickness from the item's base down to the inside of her plating,
// cut to her bottom where it stands. They are drawn from where the item is, so they follow it as it is moved, turned,
// resized or lifted; the placement check (check.ts) counts the space under an item as taken by them.

import { bottomPoint } from "../hull/parts.ts";
import type { Floor } from "../model.ts";
import { boxOf, shellOf, type Box } from "./check.ts";
import { recordOf, type ComponentRecord } from "./components.ts";
import type { Shell } from "./shell.ts";

/** Where the two plates stand, as shares of the item from its middle: saddles along its length, bearers across its breadth. */
const SADDLES = [-0.3, 0.3];
const BEARERS = [-0.4, 0.4];
/** How many pieces a plate's lower edge is cut in to follow her bottom. */
const CUTS = 8;

export interface Plate {
  positions: number[];
  indices: number[];
}

/** One plate: `t` thick about the line from `a` to `b` in the plan, from the height `top` down to her bottom under it. */
function plate(shell: Shell, a: [number, number], b: [number, number], t: number, top: number): Plate | null {
  const run = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (run < 1e-9) return null;
  // across the plate, in the plan
  const [nx, nz] = [(-(b[1] - a[1]) / run) * (t / 2), ((b[0] - a[0]) / run) * (t / 2)];
  const positions: number[] = [];
  let deepest = top;
  for (let i = 0; i <= CUTS; i++) {
    const [x, z] = [a[0] + ((b[0] - a[0]) * i) / CUTS, a[1] + ((b[1] - a[1]) * i) / CUTS];
    // outside her plating, and where her bottom is above the item's base, there is nothing to stand on
    const low = Math.min(top, bottomPoint(shell.open.inner, x, z - shell.center)?.point[1] ?? top);
    deepest = Math.min(deepest, low);
    for (const side of [-1, 1]) for (const y of [top, low]) positions.push(x + side * nx, y, z + side * nz);
  }
  if (top - deepest < 1e-6) return null;
  // four corners a station (side·2 + lower): the two faces, the upper and lower edges, and the two ends
  const indices: number[] = [];
  const quad = (p: number, q: number, r: number, s: number) => indices.push(p, q, r, p, r, s);
  for (let i = 0; i < CUTS; i++) {
    const [u, v] = [4 * i, 4 * i + 4];
    quad(u, u + 1, v + 1, v);
    quad(u + 2, v + 2, v + 3, u + 3);
    quad(u, v, v + 2, u + 2);
    quad(u + 1, u + 3, v + 3, v + 1);
  }
  quad(0, 2, 3, 1);
  quad(4 * CUTS, 4 * CUTS + 1, 4 * CUTS + 3, 4 * CUTS + 2);
  return { positions, indices };
}

/** The two plates under one box: saddles across it, or for an engine on its bed bearers along it. */
export function bearersOf(shell: Shell, box: Box, record: ComponentRecord): Plate[] {
  if (record.mount === "transom" || record.mount === "stem" || box.y >= shell.open.sole.y - 1e-6) return [];
  const a = (box.rotation * Math.PI) / 180;
  const at = (u: number, v: number): [number, number] => [box.x + u * box.w * Math.cos(a) - v * box.d * Math.sin(a), box.z + u * box.w * Math.sin(a) + v * box.d * Math.cos(a)];
  const t = shell.open.spec.plating;
  const lines = record.mount === "bed" ? BEARERS.map((v) => [at(-0.5, v), at(0.5, v)]) : SADDLES.map((u) => [at(u, -0.5), at(u, 0.5)]);
  return lines.flatMap(([from, to]) => plate(shell, from, to, t, box.y) ?? []);
}

/** The plates under every marine item of a plan that stands under the sole. */
export function bearerMeshes(building: unknown, shells: readonly Shell[]): Plate[] {
  const out: Plate[] = [];
  for (const floor of (building as { floors?: Floor[] } | null)?.floors ?? [])
    for (const item of floor.furniture) {
      const record = recordOf(item.type);
      if (!record) continue;
      const box = boxOf(floor, item);
      out.push(...bearersOf(shellOf(shells, box), box, record));
    }
  return out;
}
