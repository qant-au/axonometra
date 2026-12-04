// Axonometra: a vessel's draft as she is drawn: her deepest point below the waterline her hull is drawn to, and the
// part that reaches it. Some of her lowers or tilts: a sonar through her bottom, and the outboards on her plan. That
// is one state (vesselLowered): where each is now. An outboard's is its trim reading where it has one, and her plan's
// switch where it has none; a sonar's is her plan's, for no path of her data reports it. Her draft is said with
// everything up, with everything down, and as that state has her now. A draft her owner stated is kept in her recipe
// (spec.stated) and set against the drawing with everything up: one that disagrees is said, never taken quietly.
// Where she floats with her load is another matter (load.ts).

import type { Floor } from "../model.ts";
import type { HassEntity } from "../types.ts";
import { boxOf } from "./check.ts";
import { OUTBOARD_TILT, SLOT, recordOf } from "./components.ts";
import { shareOf } from "./live.ts";
import { vesselMeshes } from "./meshes.ts";
import { tiltedOn, type VesselSpec } from "./spec.ts";

/** What of her lowers or tilts, and where each is now. */
export interface Lowered {
  /** How far each sonar of her recipe is lowered, in its list's order: 0 up, 1 all the way down. */
  sonars: number[];
  /** Each outboard on her plan, by its item's id: how far it is tilted up (0 down, 1 all the way up), and whether its reading says so or her plan's switch. */
  outboards: Record<string, { up: number; read: boolean }>;
}

export interface Draft {
  /** Her deepest point below her drawn waterline with everything up (m): every sonar raised and every outboard tilted. And the drawn part that reaches it ("skin" is her hull). */
  up: number;
  deepest: string;
  /** The same with everything down. */
  down: number;
  /** The same as she is now (vesselLowered), and the part that reaches it. */
  now: number;
  reaches: string;
  /** The draft her owner stated, when one was; and whether the drawing, with everything up, is that to the millimetre. */
  stated: number | null;
  agrees: boolean;
}

/**
 * How far under its bracket's seat an outboard reaches (m) at a share of its whole tilt, as the library draws it
 * (host/marine.ts) from its box's length and height and three shares of them: the transom's face along it, and up it
 * the seat and the plate over its propeller. Tilting swings its leg aft and up about the seat and brings its cowl's
 * forward edge down; its bracket stays. So it is the lowest of four: its skeg's forward foot, its gear case's nose,
 * its cowl's forward edge and its bracket's foot.
 */
export function outboardUnder(length: number, height: number, [face, seat]: [number, number], plate: number, up: number): number {
  const a = (Math.max(0, Math.min(1, up)) * OUTBOARD_TILT * Math.PI) / 180;
  // a point this far aft of the transom's face and under the seat, in shares of the box: how far under the seat it is, tilted
  const under = (aft: number, below: number) => below * height * Math.cos(a) - aft * length * Math.sin(a);
  return Math.max(under(0.19, seat), under(0.05, seat - 0.35 * plate), under(face - 1, 0), 0.16 * height);
}

/** An outboard on her plan, for what is measured of it: its tilt's link, its seat's height in the hull's frame, and how far under it the outboard reaches at a share of its tilt (m). */
interface Hung {
  id: string;
  link: string | null;
  seat: number;
  under: (up: number) => number;
}

function hung(building: unknown): Hung[] {
  const out: Hung[] = [];
  for (const floor of (building as { floors?: Floor[] } | null)?.floors ?? [])
    for (const item of floor.furniture) {
      const record = recordOf(item.type);
      if (!record?.clamp) continue;
      const { y, w, h } = boxOf(floor, item);
      const [clamp, plate] = [record.clamp, record.clamp[1] - (record.transom ?? 0) / (record.size?.[2] ?? 1)];
      out.push({ id: item.id, link: item.binds?.[SLOT.tilt] ?? null, seat: y + clamp[1] * h, under: (up) => outboardUnder(w, h, clamp, plate, up) });
    }
  return out;
}

/**
 * Where what lowers or tilts of her is now. An outboard's tilt is its reading (Signal K: `propulsion.<id>.drive.trimState`,
 * a ratio, "1 is 100% up") where its tilt is linked and has one; else it is as her plan's switch has every such
 * outboard, down or all the way up. A sonar is as far down as her recipe has it.
 */
export function vesselLowered(building: unknown, spec: VesselSpec, states: Record<string, Pick<HassEntity, "state" | "attributes"> | undefined>): Lowered {
  const up = tiltedOn(building) ? 1 : 0;
  const outboards: Lowered["outboards"] = {};
  for (const o of hung(building)) {
    const read = o.link ? shareOf(states[o.link]) : null;
    outboards[o.id] = { up: read ?? up, read: read !== null };
  }
  return { sonars: (spec.gear?.sonars ?? []).map((s) => Math.min(1, Math.max(0, s.deployed ?? 0))), outboards };
}

/** How deep a recipe is drawn, as it stands, and the part that reaches there: what the gear check measures her keel line by, with nothing of her plan. */
export function deepest(spec: VesselSpec): { depth: number; part: string } {
  let best = { depth: -Infinity, part: "" };
  for (const m of vesselMeshes(spec)) for (let i = 1; i < m.positions.length; i += 3) if (-m.positions[i] > best.depth) best = { depth: -m.positions[i], part: m.name };
  return best;
}

/**
 * Her draft. With her plan, the outboards on it count; without one she is her recipe alone. `lowered` is how she is
 * now; without it she is as her plan has her, with no reading.
 */
export function vesselDraft(spec: VesselSpec, building?: unknown, lowered?: Lowered): Draft {
  const sonars = spec.gear?.sonars ?? [];
  const outboards = hung(building);
  const state = lowered ?? vesselLowered(building, spec, {});
  // her hull and her gear with her sonars so far down, measured once for each way they are asked; then her outboards so far up
  const drawn = new Map<string, { depth: number; part: string }>();
  const at = (sonar: (i: number) => number, tilt: (id: string) => number) => {
    const down = sonars.map((s, i) => ({ ...s, deployed: sonar(i) }));
    const key = down.map((s) => s.deployed).join();
    let best = drawn.get(key);
    if (!best) drawn.set(key, (best = deepest(sonars.length ? { ...spec, gear: { ...spec.gear, sonars: down } } : spec)));
    for (const o of outboards) {
      const depth = o.under(tilt(o.id)) - o.seat;
      if (depth > best.depth) best = { depth, part: "outboard" };
    }
    return best;
  };
  const up = at(() => 0, () => 1);
  const now = at((i) => state.sonars[i] ?? 0, (id) => state.outboards[id]?.up ?? 0);
  const stated = spec.stated?.draft ?? null;
  return { up: up.depth, deepest: up.part, down: at(() => 1, () => 0).depth, now: now.depth, reaches: now.part, stated, agrees: stated === null || Math.abs(stated - up.depth) < 5e-4 };
}
