// Axonometra: whether a vessel's gear is where it can be. Each part of her recipe's gear is measured where it is drawn,
// against her hull and against the other parts: a propeller's tips against her bottom and her keel line, a fin
// against her beam and her draft through the whole of its travel, a fitting against her waterline, a window against
// her waterline and her deck edge, a thruster's tunnel against her waterline and its own bore, and every part against
// every other for room. The distances a rule asks for are in RULES below, each beside where it is published; a rule
// with no published figure asks only that the parts do not touch.

import { gearParts, propellerDiscs, type Disc, type FinSpec, type GearPart, type GearSpec } from "../hull/gear.ts";
import { bottomPoint, foilGeometry, sidePoint, type Vec3 } from "../hull/parts.ts";
import { sheerAt } from "../hull/sections.ts";
import type { HullBody } from "../hull/types.ts";
import { vesselDraft } from "./draft.ts";
import { vesselShells, type Shell } from "./shell.ts";
import type { VesselSpec } from "./spec.ts";

/** The least distances the rules ask for; a zero asks only that the two do not touch. */
export const RULES = {
  /**
   * A propeller's tips from her bottom: a tenth of its diameter and never under 50 mm, the least any of the makers
   * read gives (Steyr Motors, Installation Manual Marine SE, edition 1.1, 2021, 7.15.8: "at least 2 in (50 mm) resp.
   * 10 % of the propeller diameter"; Beta Marine, Propeller Guidance: "10% (or greater)"; FAO Fisheries Technical
   * Paper 383, 1999, Table 3: "should never be less than 50 mm on any vessel"). The same table and Michigan Wheel
   * ask 15 to 17 % of a new installation, which is what a propeller is fitted at (gear-fit.ts).
   */
  tips: 0.1,
  tipsLeast: 0.05,
  /** A propeller's or a pod's lowest point above her keel line, as a share of the propeller's diameter (FAO Technical Paper 383, Table 3: "Minimum clearance between tip and keel 4%"). */
  keel: 0.04,
  /**
   * A thruster tunnel's centre below her waterline, in bores (Sleipner, Installation Guide 6825 revision 21, 2025:
   * "minimum of 1 x the tunnel diameter below the waterline"; Vetus BOW2512EI manual, 2024: half a bore of water over
   * its top), and the longest a tunnel should be (the same guide: "Tunnels should avoid being longer than 4 x the
   * tunnel diameter"; Vetus: "between 2 x D and 4 x D").
   */
  tunnelDepth: 1,
  tunnelLength: 4,
  /** A sonar from the transducers of her other sounders (m; Furuno, CH-500/CH-600 Installation Manual IME-13540-K, 2023, p.1-11: "at least 2.5 meters away"). */
  sonarClear: 2.5,
  /**
   * A window's foot above her waterline (m): the least of the four design categories' heights, as her recipe keeps no
   * category (Eurofins Expert Services, Guidelines for Commercial Craft, Version 2021, Table 3.2: 500, 400, 300 and
   * 200 mm in categories A to D; the figures of ISO 12216 itself are not free to read). No published distance from
   * her deck edge was found: a window only has to be below it.
   */
  windowWater: 0.2,
  windowDeck: 0,
};

/**
 * What is wrong with a part: it is put where she has no skin for it ("nowhere"); a propeller's tips are too near her
 * bottom ("tips"); a propeller, a pod or a leg under her reaches below her keel line ("keel"); a fin reaches past her
 * beam or below her keel line somewhere in its travel ("beam", "draft"); two parts take some of the same space
 * ("clash"); an intake is not under water or a discharge not above it ("dry", "wet"); a discharge is forward of an
 * intake or a sea chest ("forward"); a window is too near her waterline or her deck edge ("water", "deck"); a
 * thruster's tunnel is too near her waterline or too long for its bore ("shallow", "long"); a sonar is too near
 * another sounder's transducer ("near").
 */
export type GearProblem = "nowhere" | "tips" | "keel" | "beam" | "draft" | "clash" | "dry" | "wet" | "forward" | "water" | "deck" | "shallow" | "long" | "near";

/** A part of her recipe's gear: the list it is in, and where in that list. */
export interface GearRef {
  group: keyof GearSpec;
  index: number;
}

export interface GearFinding extends GearRef {
  problem: GearProblem;
  /** The part it clashes with, the intake or sea chest a discharge is forward of, or the transducer a sonar is near. */
  other?: GearRef;
  /** Where the problem is a distance: what it measures and the least it may be (m). */
  measured?: number;
  needs?: number;
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const EPS = 1e-6;

/** Points round a propeller's tip circle, which stands across its axis. */
function tipCircle(d: Disc, points = 24): Vec3[] {
  const r = d.diameter / 2;
  const [c, s] = [Math.cos(rad(d.angle)), Math.sin(rad(d.angle))];
  return Array.from({ length: points }, (_, k) => {
    const a = (2 * Math.PI * k) / points;
    return [d.hub[0] - r * Math.cos(a) * s, d.hub[1] + r * Math.cos(a) * c, d.hub[2] + r * Math.sin(a)];
  });
}

/**
 * The least distance from a propeller's tips to her bottom (m), measured in her sections; negative where a tip is
 * inside her. Infinite where none of the disc is under her (a sterndrive's, aft of her transom).
 */
export function tipGap(body: HullBody, d: Disc): number {
  let least = Infinity;
  for (const [x, y, z] of tipCircle(d)) {
    const over = bottomPoint(body, x, z - body.center);
    if (over && over.point[1] <= y) return over.point[1] - y;
    // her bottom is nearest somewhere within the disc's own breadth of the tip
    for (let k = -8; k <= 8; k++) {
      const off = z + (k * d.diameter) / 16;
      const p = bottomPoint(body, x, off - body.center);
      if (p) least = Math.min(least, Math.hypot(p.point[1] - y, off - z));
    }
  }
  return least;
}

/** Every point of a fin through its travel: as it lies, turned all the way either way, and halfway. */
export function finSweep(fin: FinSpec): Vec3[] {
  const travel = Math.abs(fin.travel ?? 0);
  return [-travel, -travel / 2, 0, travel / 2, travel].flatMap((turn) => foilGeometry({ ...fin, incidence: (fin.incidence ?? 0) + turn }).rings.flat());
}

/** Her beam's half: the widest her skin is either side of her centre line (m). */
export function halfBeam(shells: readonly Shell[]): number {
  return Math.max(...shells.flatMap(({ open, center }) => open.pieces.filter((p) => p.name === "skin").flatMap((p) => p.mesh.positions.filter((_, i) => i % 3 === 2).map((z) => Math.abs(z + center)))));
}

type Box = [min: Vec3, max: Vec3];

/** The boxes a drawn piece takes up: one between each pair of its rings, a long piece of two rings in steps along it. */
function slabs(part: GearPart, center: number): Box[] {
  const out: Box[] = [];
  const rings = part.geometry.rings;
  const steps = rings.length === 2 ? 6 : 1;
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < steps; k++) {
      const box: Box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
      for (const t of [k / steps, (k + 1) / steps]) {
        rings[i].forEach((a, j) => {
          const b = rings[i + 1][j];
          for (let n = 0; n < 3; n++) {
            const v = a[n] + (b[n] - a[n]) * t + (n === 2 ? center : 0);
            box[0][n] = Math.min(box[0][n], v);
            box[1][n] = Math.max(box[1][n], v);
          }
        });
      }
      out.push(box);
    }
  }
  return out;
}

const overlap = (a: Box, b: Box) => [0, 1, 2].every((n) => a[0][n] < b[1][n] - EPS && b[0][n] < a[1][n] - EPS);

/** The gear's problems, in the recipe's order; none for a vessel with no gear. */
export function gearCheck(spec: VesselSpec): GearFinding[] {
  const gear = spec.gear;
  if (!gear) return [];
  const out: GearFinding[] = [];
  const shells = vesselShells(spec);
  // her keel line: the deepest of her hulls, her keels and their bulbs, without the rest of her gear
  const keel = -vesselDraft({ ...spec, gear: gear.keels ? { keels: gear.keels } : undefined, stated: undefined }).up;
  const beam = halfBeam(shells);
  const hullOf = (part: { hull?: number }) => shells[part.hull ?? 0] ?? shells[0];
  const drawn = shells.flatMap(({ open, center }, hull) => gearParts(open.body, gear, hull).map((part) => ({ part, center, hull })));
  // a sonar takes the room of its whole travel
  const swept = shells.flatMap(({ open, center }, hull) =>
    gearParts(open.body, { sonars: (gear.sonars ?? []).map((s) => ({ ...s, deployed: 1 })) }, hull).map((part) => ({ part, center, hull })),
  );

  // a part she has no skin for draws nothing
  const nowhere = (group: keyof GearSpec, index: number) => !drawn.some((d) => d.part.group === group && d.part.index === index);
  for (const group of ["pods", "thrusters", "fittings", "sonars", "seaChests"] as const)
    (gear[group] ?? []).forEach((_, index) => {
      if (nowhere(group, index)) out.push({ group, index, problem: "nowhere" });
    });

  shells.forEach(({ open }, hull) => {
    for (const d of propellerDiscs(open.body, gear, hull)) {
      const gap = tipGap(open.body, d);
      const needs = Math.max(RULES.tips * d.diameter, RULES.tipsLeast);
      if (gap < needs - EPS) out.push({ group: d.group, index: d.index, problem: "tips", measured: gap, needs });
    }
  });
  // a sterndrive's leg aft of her transom is below her bottom by its nature, as an outboard's is, and tilts up; a
  // shaft's propeller, a pod and a leg under her bottom are not
  for (const group of ["shafts", "pods", "legs"] as const)
    (gear[group] ?? []).forEach((part, index) => {
      // its propellers by the discs they sweep, however their blades stand; the rest of it as it is drawn
      const body = hullOf(part).open.body;
      const discs = propellerDiscs(body, { [group]: [{ ...part, hull: 0 }] });
      if (group === "legs" && discs.every((d) => tipGap(body, d) === Infinity)) return;
      const ys = [
        ...drawn.filter((d) => d.part.group === group && d.part.index === index && d.part.kind !== "propeller").flatMap((d) => d.part.geometry.rings.flatMap((ring) => ring.map((p) => p[1]))),
        ...discs.flatMap((d) => tipCircle(d).map((p) => p[1])),
      ];
      if (!ys.length) return;
      const above = Math.min(...ys) - keel;
      const needs = RULES.keel * part.propeller.diameter;
      if (above < needs - EPS) out.push({ group, index, problem: "keel", measured: above, needs });
    });

  (gear.fins ?? []).forEach((fin, index) => {
    const { center } = hullOf(fin);
    const points = finSweep(fin);
    const reach = Math.max(...points.map((p) => Math.abs(p[2] + center)));
    if (reach > beam + EPS) out.push({ group: "fins", index, problem: "beam", measured: reach, needs: beam });
    const foot = Math.min(...points.map((p) => p[1]));
    if (foot < keel - EPS) out.push({ group: "fins", index, problem: "draft", measured: -foot, needs: -keel });
  });

  // every part against every other, each named once, the later against the earlier; a keel is her deadwood, which a shaft runs through
  const boxes = [...drawn, ...swept].filter((d) => d.part.group !== "keels").map((d) => ({ ...d, boxes: slabs(d.part, d.center) }));
  const same = (a: GearRef, b: GearRef) => a.group === b.group && a.index === b.index;
  const assemblies = boxes.filter((b, i) => boxes.findIndex((o) => same(o.part, b.part)) === i).map((b) => ({ group: b.part.group, index: b.part.index }));
  assemblies.forEach((a, i) => {
    const mine = boxes.filter((b) => same(b.part, a)).flatMap((b) => b.boxes);
    for (const other of assemblies.slice(0, i)) {
      const theirs = boxes.filter((b) => same(b.part, other)).flatMap((b) => b.boxes);
      if (mine.some((m) => theirs.some((t) => overlap(m, t)))) {
        out.push({ group: a.group, index: a.index, problem: "clash", other });
        break;
      }
    }
  });

  // intakes under water, discharges above it and aft of every intake and sea chest on their hull
  const fittings = (gear.fittings ?? []).map((f, index) => {
    const body = hullOf(f).open.body;
    const at = "off" in f.where ? bottomPoint(body, f.where.x, f.where.off) : sidePoint(body, f.where.x, f.where.y, f.where.side);
    return { f, index, y: at?.point[1] ?? null, x: f.where.x, z: (at?.point[2] ?? 0) + hullOf(f).center, hull: f.hull ?? 0 };
  });
  for (const { f, index, y, x, hull } of fittings) {
    if (y === null) continue;
    if (f.kind === "intake" && y + f.diameter / 2 > -EPS) out.push({ group: "fittings", index, problem: "dry", measured: -y, needs: f.diameter / 2 });
    if (f.kind !== "discharge") continue;
    if (y - f.diameter / 2 < EPS) out.push({ group: "fittings", index, problem: "wet", measured: y, needs: f.diameter / 2 });
    const takes: (GearRef & { x: number })[] = [
      ...fittings.filter((o) => o.f.kind === "intake" && o.hull === hull).map((o) => ({ group: "fittings" as const, index: o.index, x: o.x })),
      ...(gear.seaChests ?? []).map((c, i) => ({ group: "seaChests" as const, index: i, x: c.x - c.length / 2, hull: c.hull ?? 0 })).filter((c) => c.hull === hull),
    ];
    const aftmost = takes.reduce<(GearRef & { x: number }) | null>((best, t) => (!best || t.x < best.x ? t : best), null);
    if (aftmost && x > aftmost.x - EPS) out.push({ group: "fittings", index, problem: "forward", other: { group: aftmost.group, index: aftmost.index } });
  }

  (gear.thrusters ?? []).forEach((t, index) => {
    if (nowhere("thrusters", index)) return;
    const body = hullOf(t).open.body;
    if (-t.y < RULES.tunnelDepth * t.diameter - EPS) out.push({ group: "thrusters", index, problem: "shallow", measured: -t.y, needs: RULES.tunnelDepth * t.diameter });
    const length = sidePoint(body, t.x, t.y, 1)!.point[2] - sidePoint(body, t.x, t.y, -1)!.point[2];
    if (length > RULES.tunnelLength * t.diameter + EPS) out.push({ group: "thrusters", index, problem: "long", measured: length, needs: RULES.tunnelLength * t.diameter });
  });

  (gear.sonars ?? []).forEach((s, index) => {
    const at = [s.x, s.off + hullOf(s).center];
    const near = fittings.find((o) => o.f.kind === "transducer" && o.y !== null && Math.hypot(o.x - at[0], o.z - at[1]) < RULES.sonarClear - EPS);
    if (near) out.push({ group: "sonars", index, problem: "near", other: { group: "fittings", index: near.index }, measured: Math.hypot(near.x - at[0], near.z - at[1]), needs: RULES.sonarClear });
  });

  (gear.windows ?? []).forEach((w, index) => {
    const body = hullOf(w).open.body;
    const half = w.round ? w.width / 2 : w.height / 2;
    const foot = w.y - half;
    const low = foot < RULES.windowWater - EPS;
    if (low) out.push({ group: "windows", index, problem: "water", measured: foot, needs: RULES.windowWater });
    // her deck edge is lowest over the window at one of its ends or its middle
    const sheer = Math.min(...[-1, 0, 1].map((k) => sheerAt(body, w.x + (k * w.width) / 2) ?? -Infinity));
    const under = sheer - (w.y + half);
    const high = Number.isFinite(sheer) && under < RULES.windowDeck + EPS;
    if (high) out.push({ group: "windows", index, problem: "deck", measured: under, needs: RULES.windowDeck });
    if (!low && !high && nowhere("windows", index)) out.push({ group: "windows", index, problem: "nowhere" });
  });
  return out;
}
