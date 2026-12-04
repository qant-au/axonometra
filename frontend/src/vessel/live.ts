// Axonometra: what the 3D view draws of a vessel plan's marine items from their readings, where a pack's own live
// parts cannot (viewer/vessel.ts draws it). A pack's part is solid, so what is in a tank could not be seen in one, and
// a part that fills draws a lost reading as empty: a tank is an open frame in the library, glazed and filled here while
// its level is read, and a battery's state of charge is a bar over it. A part that opens turns about its item's upright
// or its length, and an outboard tilts across hers: where its bracket seats is given here, for the view to turn it about.
// What is in a tank lies level with the sea as she heels and trims: its box cut by a level plane (liquidIn).

import { slotEntity } from "../live-parts.ts";
import type { Vec3 } from "../hull/parts.ts";
import type { Floor } from "../model.ts";
import type { HassEntity } from "../types.ts";
import { boxOf, type Box } from "./check.ts";
import { FLUID_COLOR, SLOT, recordOf } from "./components.ts";

/** A box that fills with a reading's share, and is not drawn while there is no reading. */
export interface LiveFill {
  /** The box, in the hull's frame. */
  box: Box;
  /** A tank fills up its height; a gauge along its length, from its aft end. */
  along: "h" | "w";
  /** What fills it (sRGB, 0xRRGGBB). */
  color: number;
  /** The signal it reads, or null while none is linked. */
  link: string | null;
}

export interface VesselLive {
  fills: LiveFill[];
  /** By an outboard's id: where its bracket seats, along it and up it from the middle of its box (m). */
  tilts: Record<string, [number, number]>;
}

/**
 * A battery's gauge (m): a bar this broad and this thick along one long side of its box, this far clear of its top.
 * A drawing's measures and nothing's size. Its colour is the green of the engine's status lights (viewer3d.ts).
 */
const GAUGE = { broad: 0.03, thick: 0.012, clear: 0.005 };
const CHARGE = 0x3dff8a;

/** What of a plan's marine items is drawn from a reading: every tank's box, a gauge over every battery, and each outboard's seat. */
export function vesselLive(building: unknown): VesselLive {
  const fills: LiveFill[] = [];
  const tilts: Record<string, [number, number]> = {};
  for (const floor of (building as { floors?: Floor[] } | null)?.floors ?? [])
    for (const item of floor.furniture) {
      const record = recordOf(item.type);
      if (!record) continue;
      const box = boxOf(floor, item);
      // a tank has one slot, so its own entity is its level where no slot is linked, as the engine has it (live-parts.ts)
      if (record.kind === "tank") fills.push({ box, along: "h", color: FLUID_COLOR[record.fluid!], link: slotEntity(item.binds, SLOT.level, 1, item.entity ?? null, ["sensor"]) });
      else if (record.kind === "battery") {
        const a = (item.rotation * Math.PI) / 180;
        const side = (item.d - GAUGE.broad) / 2;
        fills.push({ box: { ...box, x: box.x - side * Math.sin(a), z: box.z + side * Math.cos(a), d: GAUGE.broad, y: box.y + box.h + GAUGE.clear, h: GAUGE.thick }, along: "w", color: CHARGE, link: item.binds?.[SLOT.charge] ?? null });
      } else if (record.clamp) tilts[item.id] = [(record.clamp[0] - 0.5) * item.w, (record.clamp[1] - 0.5) * item.h];
    }
  return { fills, tilts };
}

/**
 * A reading as a share from 0 to 1, or null when there is none. A signal from a boat's own data carries the ratio it
 * was sent as (host/vessel-signals.ts); any other is read as the engine reads a level: a percentage, or a number up to 1.
 */
export function shareOf(st: Pick<HassEntity, "state" | "attributes"> | undefined): number | null {
  if (!st) return null;
  const sent = st.attributes?.signalk_value;
  const n = typeof sent === "number" ? sent : st.state.trim() === "" ? NaN : Number(st.state);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(1, typeof sent !== "number" && (st.attributes?.unit_of_measurement === "%" || n > 1) ? n / 100 : n));
}

/** A solid's faces as triangles. */
export interface Solid {
  positions: number[];
  indices: number[];
}

/** A box's corners are numbered x·4 + y·2 + z, and each face is wound to look outward. */
const FACES = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];

/**
 * What is in a tank as she lies: the tank's box cut by a level plane, at the height that leaves this share of the box
 * under it. `up` is the water's up in the hull's frame. The answer is in the box's own frame: from the middle of its
 * bottom, x along its length, y up it and z across it. Null with nothing in it.
 */
export function liquidIn(box: Box, share: number, up: Vec3): Solid | null {
  if (!(share > 0)) return null;
  const a = (box.rotation * Math.PI) / 180;
  // the level's up in the box's own frame
  const n: Vec3 = [up[0] * Math.cos(a) + up[2] * Math.sin(a), up[1], up[2] * Math.cos(a) - up[0] * Math.sin(a)];
  const corners: Vec3[] = [];
  for (const x of [-box.w / 2, box.w / 2]) for (const y of [0, box.h]) for (const z of [-box.d / 2, box.d / 2]) corners.push([x, y, z]);
  const heights = corners.map((p) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2]);
  // the faces of the box's part under the level at this height, the level's own face among them
  const under = (level: number): Vec3[][] => {
    const faces: Vec3[][] = [];
    const rim: Vec3[] = [];
    for (const f of FACES) {
      const face: Vec3[] = [];
      for (let i = 0; i < 4; i++) {
        const [p, q] = [corners[f[i]], corners[f[(i + 1) % 4]]];
        const [hp, hq] = [heights[f[i]] - level, heights[f[(i + 1) % 4]] - level];
        if (hp <= 0) face.push(p);
        if (hp <= 0 === hq <= 0) continue;
        const t = hp / (hp - hq);
        const cut: Vec3 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
        face.push(cut);
        rim.push(cut);
      }
      if (face.length > 2) faces.push(face);
    }
    if (rim.length < 3) return faces;
    // the cuts in order round their middle, counter-clockwise seen from above the level: its face looks up
    const mid = [0, 1, 2].map((k) => rim.reduce((sum, p) => sum + p[k], 0) / rim.length);
    const u: Vec3 = Math.abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [0, -n[2], n[1]];
    const v: Vec3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const angle = (p: Vec3) => Math.atan2((p[0] - mid[0]) * v[0] + (p[1] - mid[1]) * v[1] + (p[2] - mid[2]) * v[2], (p[0] - mid[0]) * u[0] + (p[1] - mid[1]) * u[1] + (p[2] - mid[2]) * u[2]);
    const round = rim.map((p) => ({ p, at: angle(p) })).sort((a, b) => a.at - b.at);
    // each cut is on an edge two faces share, so it was found twice
    faces.push(round.filter((r, i) => !i || r.at - round[i - 1].at > 1e-9).map((r) => r.p));
    return faces;
  };
  const volume = (faces: Vec3[][]) => {
    let six = 0;
    for (const f of faces) for (let i = 1; i < f.length - 1; i++) six += f[0][0] * (f[i][1] * f[i + 1][2] - f[i][2] * f[i + 1][1]) + f[0][1] * (f[i][2] * f[i + 1][0] - f[i][0] * f[i + 1][2]) + f[0][2] * (f[i][0] * f[i + 1][1] - f[i][1] * f[i + 1][0]);
    return six / 6;
  };
  let [low, high] = [Math.min(...heights), Math.max(...heights)];
  if (share < 1) {
    const holds = share * box.w * box.h * box.d;
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2;
      if (volume(under(mid)) < holds) low = mid;
      else high = mid;
    }
  }
  const out: Solid = { positions: [], indices: [] };
  for (const f of under(high)) {
    const first = out.positions.length / 3;
    for (const p of f) out.positions.push(...p);
    for (let i = 1; i < f.length - 1; i++) out.indices.push(first, first + i, first + i + 1);
  }
  return out;
}
