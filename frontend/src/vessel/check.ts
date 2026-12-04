// Axonometra: whether what a vessel carries stands inside her. An item's box is held against the inside of her plating
// where the box is, at its own heights and whichever way it is turned; no box drawn round the hull stands in for her.
// With it the height that beds a box on her bottom, and whether two boxes take some of the same space.

import { hydrostatics, type Hydrostatics } from "../hull/hydrostatics.ts";
import { openBodies } from "../hull/open.ts";
import { bottomOn } from "../hull/parts.ts";
import { bodyRange, halfAt, sectionAt, sheerAt } from "../hull/sections.ts";
import type { Section } from "../hull/types.ts";
import type { Floor, Furniture } from "../model.ts";
import { recordOf, type ComponentRecord } from "./components.ts";
import type { Mount } from "../hull/open.ts";
import { outboardRoom, vesselMounts, vesselShells, type Shell } from "./shell.ts";
import type { VesselSpec } from "./spec.ts";

/**
 * An item's box in the hull's frame (m): its middle in plan, its length and breadth before it is turned, its turn
 * about the vertical (degrees, as the plan keeps it), its base above the waterline and its height.
 */
export interface Box {
  x: number;
  z: number;
  w: number;
  d: number;
  rotation: number;
  y: number;
  h: number;
}

/** Two boxes that only touch do not clash, and a box that only touches the plating is inside it. */
const EPS = 1e-6;

/** The box's own axes in the plan: along its length, and along its breadth. */
function axes(b: Box): [[number, number], [number, number]] {
  const a = (b.rotation * Math.PI) / 180;
  return [[Math.cos(a), Math.sin(a)], [-Math.sin(a), Math.cos(a)]];
}

/** The box's footprint in the plan as nine points: its corners, the middles of its sides and its own middle. */
export function footprint(b: Box): [number, number][] {
  const [[lx, lz], [bx, bz]] = axes(b);
  const out: [number, number][] = [];
  for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) out.push([b.x + (u * b.w * lx + v * b.d * bx) / 2, b.z + (u * b.w * lz + v * b.d * bz) / 2]);
  return out;
}

/** The hull a box stands in: the one whose centre line its middle is nearest (a catamaran has two). */
export function shellOf(shells: readonly Shell[], b: Box): Shell {
  return shells.reduce((best, s) => (Math.abs(b.z - s.center) < Math.abs(b.z - best.center) ? s : best));
}

/**
 * Whether a box is inside the hull's plating: every point of its footprint, at its base and at its top, within her
 * length, above the inside of her bottom and within the inside of her side. Above the sheer there is no plating; the
 * box is held to her breadth at the sheer there.
 */
export function insideHull(shell: Shell, b: Box): boolean {
  const inner = shell.open.inner;
  const [aft, fore] = bodyRange(inner);
  return footprint(b).every(([x, z]) => {
    if (x < aft - EPS || x > fore + EPS) return false;
    const off = z - shell.center;
    const sheer = sheerAt(inner, x) ?? 0;
    return [b.y, b.y + b.h].every((y) => {
      const half = halfAt(inner, x, Math.min(y, sheer), off >= 0 ? 1 : -1);
      return half !== null && Math.abs(off) <= half + EPS;
    });
  });
}

/**
 * The sections taken of a placer's hulls, by where along her: it tries thousands of places over the same stations,
 * and taking a section is most of the work of bedding a box. Kept for as long as the placer's own shells are.
 */
const SECTIONS = new WeakMap<Shell, Map<number, Section | null>>();

/**
 * The height that beds a box on her bottom: the lowest its base can be with every point of its footprint on or above
 * the inside of the plating. Null where she is never as wide as the box, or the box reaches past her ends.
 */
export function bedHeight(shell: Shell, b: Box): number | null {
  let bed = -Infinity;
  const kept = SECTIONS.get(shell);
  for (const [x, z] of footprint(b)) {
    let s = kept?.get(x);
    if (s === undefined) {
      s = sectionAt(shell.open.inner, x);
      kept?.set(x, s);
    }
    const p = s && bottomOn(shell.open.inner, s, z - shell.center);
    if (!p) return null;
    bed = Math.max(bed, p.point[1]);
  }
  return bed;
}

/** Whether two boxes take some of the same space: their heights overlap, and so do their footprints in the plan. */
export function clash(a: Box, b: Box): boolean {
  if (a.y + a.h <= b.y + EPS || b.y + b.h <= a.y + EPS) return false;
  const corners = (box: Box) => footprint(box).filter((_, i) => i % 2 === 0 && i !== 4);
  const [ca, cb] = [corners(a), corners(b)];
  // two rectangles are apart when, measured along a side of either, all of one lies beyond all of the other
  for (const [ux, uz] of [...axes(a), ...axes(b)]) {
    const along = (ps: [number, number][]) => ps.map(([x, z]) => x * ux + z * uz);
    const [pa, pb] = [along(ca), along(cb)];
    if (Math.max(...pa) <= Math.min(...pb) + EPS || Math.max(...pb) <= Math.min(...pa) + EPS) return false;
  }
  return true;
}

// ——— the check of a plan ———

/** What is wrong with an item where it stands. */
export type Problem =
  /** It stands through her plating, or past her ends. */
  | "hull"
  /** It stands under the sole and comes up through its plate. */
  | "sole"
  /** An outboard outside the hull that hangs on no mount. */
  | "mount"
  /** It takes some of the space of another item, or of what that one stands on. */
  | "clash"
  /** A gyro stabiliser: her gyros together are given lighter boats than she is, and she has no fins. */
  | "small";

/** What clears a finding: the place, turn and height to give the item. */
export type Fix = Partial<Pick<Furniture, "x" | "z" | "rotation" | "mount_y">>;

export interface Finding {
  /** The floor the item is on, and the item. */
  floor: string;
  item: string;
  problem: Problem;
  /** A clash: the item it clashes with. */
  other?: string;
  /** Where something clears it. */
  fix?: Fix;
  /** Too small: the boat weight her gyros are given together, and what she displaces (t). */
  rated?: number;
  displaced?: number;
}

interface Placed {
  floor: Floor;
  item: Furniture;
  record: ComponentRecord;
  box: Box;
  shell: Shell;
}

const mm = (v: number) => Math.round(v * 1000) / 1000;
/** How near its mount an outboard's bracket has to be to hang on it (m). */
const ON_MOUNT = 0.005;

let floatsFor = "";
let floats: Hydrostatics | null = null;

/** Her hull afloat at her drawn waterline: what she displaces and where, measured once for as long as her hull stays as it is. */
export function designFloat(spec: VesselSpec, shells = vesselShells(spec)): Hydrostatics {
  const key = JSON.stringify([spec.hull, spec.open]);
  if (key !== floatsFor || !floats) [floatsFor, floats] = [key, hydrostatics({ bodies: shells.flatMap(({ open, center }) => openBodies(open).bodies.map((b) => ({ ...b, center: b.center + center }))) })];
  return floats;
}

/**
 * Where an outboard hangs on a mount, facing forward: its bracket's seat at the mount, so far along its box from its
 * aft end and so far up it. For an item of this length and height on a floor at this height.
 */
export function onMount(mount: Mount, record: ComponentRecord, w: number, h: number, elevation: number): { x: number; z: number; rotation: number; mount_y: number } {
  const [along, up] = record.clamp ?? [1, 0.5];
  return { x: mm(mount.at[0] - (along - 0.5) * w), z: mm(mount.at[2]), rotation: 0, mount_y: mm(mount.at[1] - up * h - elevation) };
}

/** A plan's item as a box in the hull: it stands on its floor, or at its own height above it. */
export function boxOf(floor: Pick<Floor, "elevation">, item: Pick<Furniture, "x" | "z" | "w" | "d" | "h" | "rotation" | "mount_y">): Box {
  return { x: item.x, z: item.z, w: item.w, d: item.d, rotation: item.rotation, y: floor.elevation + (item.mount_y ?? 0), h: item.h };
}

/** Whether a box that stands under the sole comes up through its plate (an engine on its bed may: its box covers it). */
function throughSole(p: Placed, b: Box): boolean {
  const { sole, spec } = p.shell.open;
  if (p.record.mount === "bed" || b.y >= sole.y - EPS || b.y + b.h <= sole.y - spec.plating + EPS) return false;
  const xs = footprint(b).map(([x]) => x);
  return Math.max(...xs) > sole.from && Math.min(...xs) < sole.to;
}

/** Whether a box is inside the plating as its item has to be: all of it, or of an anchor on its roller its middle. */
function held(p: Placed, b: Box): boolean {
  return insideHull(p.shell, p.record.mount === "stem" ? { ...b, w: 0, d: 0 } : b);
}

/** Whether an item stands as its box is: inside her plating as it has to be, and not up through her sole. */
const stands = (p: Placed, b: Box) => held(p, b) && !throughSole(p, b);

/** A box with what it stands on: under the sole, the bearers from its base down to her bottom. */
function withBearers(p: Placed): Box {
  const bed = p.box.y < p.shell.open.sole.y ? bedHeight(p.shell, p.box) : null;
  return bed !== null && bed < p.box.y ? { ...p.box, y: bed, h: p.box.h + p.box.y - bed } : p.box;
}

/**
 * What is wrong with where the marine library's items stand in a vessel plan (nothing else on the plan is looked at):
 * each against the inside of her plating and against the sole over it, an outboard outside the hull against her
 * mounts, and each against the others with what they stand on. A finding carries what clears it where something does:
 * the height that beds the item on her bottom, or the mount an outboard hangs on.
 */
export function vesselCheck(building: unknown, spec: VesselSpec): Finding[] {
  const shells = vesselShells(spec);
  const placed: Placed[] = [];
  for (const floor of (building as { floors?: Floor[] } | null)?.floors ?? [])
    for (const item of floor.furniture) {
      const record = recordOf(item.type);
      if (!record) continue;
      const box = boxOf(floor, item);
      placed.push({ floor, item, record, box, shell: shellOf(shells, box) });
    }
  const out: Finding[] = [];
  const say = (p: Placed, problem: Problem, more: Partial<Finding> = {}) => out.push({ floor: p.floor.id, item: p.item.id, problem, ...more });

  // an outboard outside the hull hangs on a mount: as many mounts as the transom takes, shared out from port to starboard
  const hung = placed.filter((p) => p.record.mount === "transom" && !insideHull(p.shell, p.box)).sort((a, b) => a.box.z - b.box.z);
  const mounts = vesselMounts({ ...spec, outboards: Math.min(hung.length, outboardRoom(spec)) }, shells).sort((a, b) => a.at[2] - b.at[2]);
  hung.forEach((p, i) => {
    const mount = mounts[i];
    if (!mount) return say(p, "mount");
    const fix = onMount(mount, p.record, p.box.w, p.box.h, p.floor.elevation);
    const off = Math.max(Math.abs(p.item.x - fix.x), Math.abs(p.item.z - fix.z), Math.abs((p.item.mount_y ?? 0) - fix.mount_y));
    if (off > ON_MOUNT || p.item.rotation % 360 !== 0) say(p, "mount", { fix });
  });

  for (const p of placed) {
    if (hung.includes(p) || stands(p, p.box)) continue;
    // bedded on her bottom it may stand, as long as that leaves it on its own level
    const bed = bedHeight(p.shell, p.box);
    const lift = bed === null ? null : Math.ceil((bed - p.floor.elevation) * 1000 - 1e-6) / 1000;
    const fix = lift !== null && lift >= 0 && stands(p, { ...p.box, y: p.floor.elevation + lift }) ? { fix: { mount_y: lift } } : {};
    say(p, held(p, p.box) ? "sole" : "hull", fix);
  }

  // outboards on their mounts are as far apart as the mounts are, and are not held against each other
  const reach = placed.map(withBearers);
  for (let i = 1; i < placed.length; i++)
    for (let j = 0; j < i; j++) {
      if (hung.includes(placed[i]) && hung.includes(placed[j])) continue;
      if (clash(reach[i], reach[j])) say(placed[i], "clash", { other: placed[j].item.id });
    }

  // her gyros alone, with no fins beside them: together they are given boats no lighter than she is. A maker gives
  // each model its boat; that several add up is this check's own reading
  const gyros = placed.filter((p) => p.record.boat !== undefined);
  if (gyros.length && !spec.gear?.fins?.length) {
    const tonnes = (kg: number) => Math.round(kg / 100) / 10;
    const [rated, displaced] = [tonnes(gyros.reduce((sum, p) => sum + p.record.boat!, 0)), tonnes(designFloat(spec, shells).displacement * 1000)];
    if (rated < displaced) say(gyros[0], "small", { rated, displaced });
  }
  return out;
}

/**
 * Where one more item would stand in a vessel plan, by this check's own rules. `lift` is the height above its floor at
 * which an item stands where it is put: inside her plating, on the right side of her sole and clear of everything on
 * her plan with what each stands on; on its floor, else bedded on her bottom. Null where it does not stand so. An item
 * that is given its place is `add`ed, and the next is held against it too. An outboard on a mount is not placed here.
 */
export function placer(building: unknown, spec: VesselSpec): { lift(floor: Floor, item: Furniture): number | null; add(floor: Floor, item: Furniture): void } {
  // her shells as this placer's own, so that the sections kept of them go when it does
  const shells = vesselShells(spec).map((shell): Shell => ({ ...shell }));
  for (const shell of shells) SECTIONS.set(shell, new Map());
  const reach: Box[] = [];
  const at = (floor: Floor, item: Furniture): Placed | null => {
    const record = recordOf(item.type);
    if (!record) return null;
    const box = boxOf(floor, item);
    return { floor, item, record, box, shell: shellOf(shells, box) };
  };
  const add = (floor: Floor, item: Furniture) => {
    const p = at(floor, item);
    if (p) reach.push(withBearers(p));
  };
  for (const floor of (building as { floors?: Floor[] } | null)?.floors ?? []) for (const item of floor.furniture) add(floor, item);
  return {
    lift(floor, item) {
      const p = at(floor, item);
      if (!p) return null;
      let lift = item.mount_y ?? 0;
      if (!stands(p, p.box)) {
        const bed = bedHeight(p.shell, p.box);
        if (bed === null) return null;
        lift = Math.ceil((bed - floor.elevation) * 1000 - 1e-6) / 1000;
        if (lift < 0 || !stands(p, { ...p.box, y: floor.elevation + lift })) return null;
      }
      const stood = withBearers({ ...p, box: { ...p.box, y: floor.elevation + lift } });
      return reach.some((other) => clash(stood, other)) ? null : lift;
    },
    add,
  };
}
