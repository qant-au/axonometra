// Axonometra: the gear a boat of her hull and her engines would carry, fitted to her: a propeller for each inboard on
// a shaft where her bottom gives it a line, else on a leg; a rudder behind each shaft's propeller; a keel deeper than
// what turns under her, so that it takes the ground first; a depth transducer, her engines' intakes or a sea chest, a
// discharge, windows in a cabin's sides; and, when they are asked for, thrusters, stabiliser fins and a sonar. Every
// size is beside the published figure it is read from; where none was found the part is sized from her own geometry
// and its comment says so. What is fitted is then put to the gear check (gear-check.ts), and a fitting, a window, a
// thruster, a fin or a sonar it finds fault with is left off.

import { fittingGeometry, propellerDiscs, tunnelGeometry, windowGeometry, type FinSpec, type FittingSpec, type GearSpec, type LegSpec, type PodSpec, type ShaftSpec, type ThrusterSpec, type WindowSpec } from "../hull/gear.ts";
import { bottomPoint, sidePoint, type Vec3 } from "../hull/parts.ts";
import { aftAt, bodyRange, bottomAt, halfAt, sampleXs, sheerAt } from "../hull/sections.ts";
import type { HullBody } from "../hull/types.ts";
import type { Floor } from "../model.ts";
import { MARINE } from "./components.ts";
import { finSweep, gearCheck, halfBeam, RULES, tipGap } from "./gear-check.ts";
import { vesselShells, type Shell } from "./shell.ts";
import type { VesselSpec } from "./spec.ts";

const INCH = 0.0254;
const rad = (degrees: number) => (degrees * Math.PI) / 180;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * What an inboard of each of the library's power classes (kW) turns and draws its water through. The propeller's
 * diameter and the least shaft are from Yanmar's and Vetus's "Selection table - Vetus equipment for Yanmar engines
 * 2025-2026" (3-blade propellers: the 3YM30AE's 16 in at 2.21:1 and the 4JH80CR's 19 in at 2:1; shafts of 30, 35, 35
 * and 45 mm, the 4LV-150's at 1.53:1 and the 8LV320's at 1.67:1). That table gives the two larger engines' propellers
 * "on request": theirs are Lancing Marine's Data Book VI, "Max. Prop. dia." at 1.5:1, 21 in for 150 HP and 23 in for
 * 280 HP, the row nearest under 320 hp. The intake is the skin fitting of the size of the engine's sea water hose
 * (the same table's strainer connection: 19, 25, 38 and 38 mm), by its head's diameter in TruDesign's product sheet
 * for domed skin fittings (rev J): 3/4 in 41 mm, 1 in 52 mm, 1 1/2 in 74 mm.
 */
const CLASSES: { kw: number; propeller: number; shaft: number; intake: number }[] = [
  { kw: 21, propeller: 16 * INCH, shaft: 0.03, intake: 0.041 },
  { kw: 59, propeller: 19 * INCH, shaft: 0.035, intake: 0.052 },
  { kw: 110, propeller: 21 * INCH, shaft: 0.035, intake: 0.074 },
  { kw: 235, propeller: 23 * INCH, shaft: 0.045, intake: 0.074 },
];

/**
 * How a propeller is fitted under her, in shares of its diameter: its tips 17 % from her bottom, a skeg 27 % ahead
 * of it and a rudder 10 % aft of it (FAO, "Fuel savings for small fishing vessels", 2012, p.33, "Minimum propeller
 * clearances"; FAO Fisheries Technical Paper 383, 1999, Table 3).
 */
const FIT = { tips: 0.17, skeg: 0.27, rudder: 0.1 };

/**
 * A shaft's line: at the gear's down angle with the engine level, and steeper where her bottom asks it, to the most
 * an engine is installed at (Yanmar's data sheets for the 4JH80, 4LV150 and 8LV320: "KMH4A [down angle: 8°]", "KMH50A
 * [down angle: 8°]"; Yanmar's installation text for its GM and HM engines, as a Hunter Marine owner's manual prints
 * it: "The most suitable installation angle is 8 degrees and the maximum installation angle is 15 degrees").
 */
const LINE = { from: 8, to: 15 };

/**
 * Where an engine's coupling and its crankshaft's line are, as shares of its height above its lowest point (Yanmar's
 * outline drawing B2-28995-0020, the 3YM30AE with its KM2P-1 gear, as drawn: the crankshaft's line 175 mm up and the
 * coupling 15 mm under it, of 545 mm overall). The larger engines' drawings with their gears were not found: they
 * take the same shares.
 */
const COUPLING = 160 / 545;
const CRANK = 175 / 545;

/**
 * A sterndrive's leg, from Volvo Penta's data sheets as drawn: from the crankshaft's line down to the propellers'
 * shaft, and from the transom aft to the propellers' end (m). To 162 kW the D3 with its DPS drive (47708934: 544 and
 * 813 mm, propeller "MAX Ø406 [16]"); above it the D6-400 with its DPH (47704772: 607 and 848 mm; its sheet gives no
 * propeller, and Mercury's Bravo Three brochure MM1029 has "dual contra-rotating propellers up to 16 inches").
 */
const LEGS = [
  { to: 162, drop: 0.544, aft: 0.813 },
  { to: Infinity, drop: 0.607, aft: 0.848 },
];
const LEG_PROPELLER = 16 * INCH;

/**
 * A pod, from Volvo Penta's data sheet for the IPS650 and IPS800 (47709257), the one pod whose depth its maker
 * draws: 450 mm from her bottom to the propellers' shaft and 800 mm long, with "Forward-facing, twin
 * counter-rotating propellers" (47711958). Its propellers' diameter is not given: a pod takes its engine's.
 */
const POD = { drop: 0.45, length: 0.8 };

/** A rudder's area, all her rudders together, as a share of her length by her draft (Türk Loydu, Chapter 1 Hull, 2017, Section 18 A.3: "1.75 · L · T / 100", a ships' rule; none for small craft was found). */
const RUDDER = 0.0175;

/**
 * A tunnel thruster's bore by her length (m): the smallest of Sleipner's DC thrusters whose "typical boat size" takes
 * her (Product Specifications DC Thruster Series, 2016, p.2: SE30 and SE40 to 10.5 m in 125 mm, SE60 to SE100 to
 * 17 m in 185 mm, SE120 to 18 m in 215 mm, SE130 to SE210 to 24 m in 250 mm).
 */
const TUNNELS: [to: number, bore: number][] = [[10.5, 0.125], [17, 0.185], [18, 0.215], [24, 0.25]];
/** A tunnel is at least two bores long (Vetus, BOW2512EI manual, 2024) and a quarter of a bore above her keel (Sleipner, Installation Guide 6825, 2025). */
const TUNNEL = { least: 2, keel: 0.25 };

/**
 * A stabiliser fin's area by her length (m, m²): the fins of the smallest of Naiad's models whose length takes her
 * (Application Guidelines, 2025: 162 for 9 to 13 m, 174-1 to 15 m, 252 to 23 m, 254 to 26 m). A fin is 2.06 times
 * as long as it is deep, as Sleipner's are (installation manual 7439, 2026, p.7: the V4-8 1342 by 652 mm), and turns
 * 45° either way (Sleipner, planning guide 7513, 2025: "Operational range: <90° outward movement, <45° inward").
 */
const FINS: [from: number, to: number, least: number, most: number][] = [[9, 13, 0.28, 0.42], [13, 15, 0.28, 0.56], [15, 23, 0.28, 0.7], [23, 26, 0.28, 0.84]];
const FIN = { slender: 1342 / 652, travel: 45 };

/**
 * A lowering sonar: Furuno's CH-500 (Operator's Manual OME-13540-F1, 2022: travel 250 mm, an 8 in tank; Installation
 * Manual IME-13540-K, 2023: the tank's bore "not more than ø190", tanks from 1 m long, "1/3 to 1/2 of the ship's
 * length from the bow"). The transducer is drawn 0.8 of its tank's bore.
 */
const SONAR = { diameter: 0.152, stroke: 0.25, trunk: 1, fromBow: 1 / 3 };

/**
 * A depth transducer: Airmar's B60 by its flange (data sheet rU, 2014: 84 mm), 0.45 m ahead of her keel where she has
 * one (owner's guide 17-364-01: "forward of the fin keel 300–600mm") and amidships on her centre line where she has
 * none ("Locate amidships near the centerline").
 */
const DEPTH = { diameter: 0.084, ahead: 0.45 };

/** A bilge discharge: a 1 in skin fitting, 0.35 m above her waterline, over which a fitting is asked no seacock (Eurofins Expert Services, Guidelines for Commercial Craft, 2021, 3.14.1), or as high as her side has. */
const DISCHARGE = { diameter: 0.052, up: 0.35 };

/** A sea chest's top is 0.1 m above her waterline (the same guidelines, 21.8.5: its overflow edge "at least 0.1 m above the fully loaded waterline"). */
const CHEST_UP = 0.1;
/** A monohull from this length takes her engines' water from a sea chest (m): this planner's own rule, no published length was found for it. */
const CHEST_FROM = 12;

/** A window in her hull is at most this across its smaller side (m; the same guidelines, Table 3.2: "Largest minimum dimension" 300 mm). */
const GLAZING = 0.3;

/** Shapes that are the drawing's own: a keel's length by hers and its thickness by its length, a pod's body and a leg under her bottom by their propeller. */
const OWN = { keel: 0.3, keelThick: 0.04, pod: 0.36, reach: 0.5 };

/** An inboard on her plan: the library's item it is (its power class is in its id), its middle along and across her, its foot's height and its box (m). */
export interface EngineAt {
  item: string;
  x: number;
  z: number;
  y: number;
  length: number;
  breadth: number;
  height: number;
}

export type Drive = "shaft" | "pod" | "leg";

/** What her owner asks beyond what she would carry anyway. */
export interface GearWants {
  /** How her inboards drive her; a shaft where none is asked. One that her hull has no place for is fitted as a leg. */
  drive?: Drive;
  thrusters?: "bow" | "both";
  fins?: 2 | 4;
  sonar?: boolean;
}

/** The inboards on a plan's levels, in the order they stand there. */
export function enginesOf(building: unknown): EngineAt[] {
  const floors = (building as { floors?: Floor[] } | null)?.floors ?? [];
  return floors.flatMap((f) =>
    f.furniture.filter((it) => it.type.startsWith(`${MARINE}inboard_`)).map((it) => ({ item: it.type.slice(MARINE.length), x: it.x, z: it.z, y: f.elevation + (it.mount_y ?? 0), length: it.w, breadth: it.d, height: it.h ?? 0 })),
  );
}

/** What a recipe's gear was asked for, read back from what it has. */
export function gearWants(gear: GearSpec | undefined): GearWants {
  const thrusters = gear?.thrusters?.length ?? 0;
  const fins = gear?.fins?.length ?? 0;
  return {
    ...(gear?.pods?.length ? { drive: "pod" as const } : gear?.legs?.length ? { drive: "leg" as const } : gear?.shafts?.length ? { drive: "shaft" as const } : {}),
    ...(thrusters ? { thrusters: thrusters > 1 ? ("both" as const) : ("bow" as const) } : {}),
    ...(fins ? { fins: fins > 2 ? (4 as const) : (2 as const) } : {}),
    ...(gear?.sonars?.length ? { sonar: true } : {}),
  };
}

const classOf = (item: string) => {
  const kw = Number(/_(\d+)kw$/.exec(item)?.[1]);
  return CLASSES.reduce((best, c) => (Math.abs(c.kw - kw) < Math.abs(best.kw - kw) ? c : best));
};

/** An engine on the hull it stands in. */
interface Placed extends EngineAt {
  hull: number;
  /** Across from that hull's centre line. */
  off: number;
  cls: (typeof CLASSES)[number];
}

/** Her inboards that turn a propeller, each on the hull it stands in: one standing ahead of another has no line astern for a propeller of its own. */
function drivers(shells: readonly Shell[], engines: EngineAt[]): Placed[] {
  const all: Placed[] = engines.map((e) => {
    const hull = shells.reduce((best, s, k) => (Math.abs(e.z - s.center) < Math.abs(e.z - shells[best].center) ? k : best), 0);
    return { ...e, hull, off: e.z - shells[hull].center, cls: classOf(e.item) };
  });
  return all.filter((e) => !all.some((o) => o.hull === e.hull && o.x < e.x - 1e-6 && Math.abs(o.off - e.off) < (o.breadth + e.breadth) / 2));
}

/** Where her bottom, this far off her centre line, is first under water coming from astern. */
function wetFrom(body: HullBody, off: number): number {
  const [aft, fore] = bodyRange(body);
  for (let k = 0; k <= 100; k++) {
    const x = aft + ((fore - aft) * k) / 100;
    if ((bottomPoint(body, x, off)?.point[1] ?? 0) < 0) return x;
  }
  return fore;
}

/** A hull's own draft: how far its bottom is under the waterline it is drawn to. */
const hullDraft = (body: HullBody) => -Math.min(...sampleXs(body).map((x) => bottomAt(body, x) ?? 0));

/**
 * A shaft from an engine's coupling aft and down to the first place its propeller is clear of her bottom and under
 * water, with room astern of it for its rudder: at the gear's down angle, then steeper by half degrees. Null where
 * her bottom gives no such line.
 */
function fitShaft(body: HullBody, e: Placed, rudderRoom: number): ShaftSpec | null {
  const diameter = e.cls.propeller;
  const from: Vec3 = [e.x - e.length / 2, e.y + COUPLING * e.height, e.off];
  const needs = Math.max(FIT.tips * diameter, RULES.tipsLeast);
  const least = wetFrom(body, e.off) + rudderRoom + (0.15 + FIT.rudder) * diameter;
  for (let angle = LINE.from; angle <= LINE.to; angle += 0.5) {
    const hub = (x: number): Vec3 => [x, from[1] - Math.tan(rad(angle)) * (from[0] - x), e.off];
    const clear = (x: number) => hub(x)[1] + diameter / 2 < 0 && tipGap(body, { group: "shafts", index: 0, hub: hub(x), angle, diameter }) >= needs;
    // going aft the line falls and her bottom rises
    let x = from[0];
    while (x > least && !clear(x)) x -= diameter / 4;
    if (x <= least) {
      if (!clear(least)) continue;
      x = least;
    } else {
      // between the last place it was not clear and this one
      let [near, far] = [x, x + diameter / 4];
      for (let i = 0; i < 8; i++) {
        const mid = (near + far) / 2;
        if (clear(mid)) near = mid;
        else far = mid;
      }
      x = near;
    }
    return { hub: hub(x).map(r3) as Vec3, angle, length: r3((from[0] - x) / Math.cos(rad(angle))), diameter: e.cls.shaft, propeller: { diameter: r3(diameter), blades: 3 }, ...(e.hull ? { hull: e.hull } : {}) };
  }
  return null;
}

/**
 * A leg for an engine: a sterndrive's on her transom, at her crankshaft's height, where she has a transom there (a
 * face no further from plumb than 45° over the leg's upper half) with its foot in the water; else a leg down through
 * her bottom at the engine's aft end, as a sailing boat's is, which no maker's drawing was read for: it is as deep as
 * its propeller's clearance from her bottom asks.
 */
function fitLeg(body: HullBody, e: Placed): LegSpec {
  const [aft, fore] = bodyRange(body);
  const on = e.hull ? { hull: e.hull } : {};
  const stern = LEGS.find((l) => e.cls.kw <= l.to)!;
  const crank = e.y + CRANK * e.height;
  const [face, above] = [aftAt(body, crank), aftAt(body, crank + stern.drop / 2)];
  if (face !== null && above !== null && Math.abs(face - above) < stern.drop / 2 && (bottomPoint(body, face + (fore - aft) / 100, e.off)?.point[1] ?? 0) < 0)
    return { at: [r3(face), r3(crank), r3(e.off)], drop: stern.drop, reach: r3(stern.aft - 0.45 * LEG_PROPELLER), propeller: { diameter: r3(LEG_PROPELLER), blades: 3 }, twin: true, ...on };
  const diameter = e.cls.propeller;
  const x = e.x - e.length / 2;
  const top = bottomPoint(body, x, e.off)?.point[1] ?? 0;
  const leg = (drop: number): LegSpec => ({ at: [r3(x), r3(top), r3(e.off)], drop: r3(drop), reach: r3(OWN.reach * diameter), propeller: { diameter: r3(diameter), blades: 3 }, ...on });
  let drop = (0.5 + FIT.tips) * diameter;
  const needs = Math.max(FIT.tips * diameter, RULES.tipsLeast);
  for (let i = 0; i < 40 && propellerDiscs(body, { legs: [{ ...leg(drop), hull: 0 }] }).some((d) => tipGap(body, d) < needs); i++) drop += diameter / 20;
  return leg(drop);
}

/** A pod under an engine's aft end, its propellers ahead of it. */
function fitPod(e: Placed): PodSpec {
  const diameter = e.cls.propeller;
  return { x: r3(e.x - e.length / 2 - POD.length), off: r3(e.off), drop: POD.drop, length: POD.length, diameter: r3(OWN.pod * diameter), propeller: { diameter: r3(diameter), blades: 3 }, twin: true, ahead: true, ...(e.hull ? { hull: e.hull } : {}) };
}

/** A tunnel's place: going from one end of her towards the other, the first where it is long enough, no longer than its bore allows, and clear above her keel; deeper where the first depth has none. */
function fitTunnel(body: HullBody, bore: number, from: number, to: number): ThrusterSpec | null {
  for (const depth of [1, 1.25, 1.5, 2]) {
    const y = -Math.max(depth, RULES.tunnelDepth) * bore;
    for (let k = 0; k <= 60; k++) {
      const x = from + ((to - from) * k) / 60;
      const [port, starboard] = [sidePoint(body, x, y, -1), sidePoint(body, x, y, 1)];
      if (!port || !starboard) continue;
      const length = starboard.point[2] - port.point[2];
      if (length < TUNNEL.least * bore || (bottomAt(body, x) ?? 0) > y - (0.5 + TUNNEL.keel) * bore) continue;
      if (length > RULES.tunnelLength * bore) break;
      return { x: r3(x), y: r3(y), diameter: bore };
    }
  }
  return null;
}

/**
 * The gear for a boat on this hull with these inboards. What is not asked for is what she would carry anyway; a part
 * of the kinds the gear check may leave off (fittings, sea chests, windows, thrusters, fins, sonars) is in the result
 * only where the check has nothing to say of it. Each inboard drives a propeller of its own, but one standing ahead
 * of another.
 */
export function proposeGear(spec: VesselSpec, engines: EngineAt[], wants: GearWants = {}): GearSpec {
  const shells = vesselShells(spec);
  const mono = shells.length === 1;
  const bare: VesselSpec = { ...spec, gear: undefined };
  const placed = drivers(shells, engines);
  const gear: GearSpec = {};
  const ranges = shells.map((s) => bodyRange(s.open.body));
  const lengths = ranges.map(([aft, fore]) => fore - aft);

  // ——— how she is driven ———
  const perHull = (k: number) => placed.filter((e) => e.hull === k).length;
  /** A rudder's mean chord where its span is its propeller's reach under her and no more. */
  const chord = (e: Placed) => (RUDDER * lengths[e.hull] * hullDraft(shells[e.hull].open.body)) / perHull(e.hull) / ((1 + FIT.tips) * e.cls.propeller);
  const shafts = wants.drive && wants.drive !== "shaft" ? [] : placed.map((e) => fitShaft(shells[e.hull].open.body, e, 1.1 * chord(e)));
  if (placed.length && shafts.length && shafts.every((s) => s)) {
    gear.shafts = shafts as ShaftSpec[];
    // a rudder behind each propeller, down to its lowest tip, unless a foil of her own already stands astern of it
    gear.rudders = placed.flatMap((e, i) => {
      const s = gear.shafts![i];
      const body = shells[e.hull].open.body;
      const own = (spec.foils ?? []).some((f) => f.root[0] < s.hub[0] && Math.abs(f.root[2] - e.z) < s.propeller.diameter);
      if (own) return [];
      const lead = s.hub[0] - (0.15 + FIT.rudder) * s.propeller.diameter;
      const foot = s.hub[1] - s.propeller.diameter / 2;
      const area = (RUDDER * lengths[e.hull] * hullDraft(body)) / perHull(e.hull);
      // its root on her bottom where that is highest over it: at its trailing edge
      let mean = chord(e);
      let top = 0;
      for (let i = 0; i < 4; i++) {
        top = bottomPoint(body, lead - 1.1 * mean, e.off)?.point[1] ?? bottomPoint(body, lead, e.off)?.point[1] ?? 0;
        mean = area / (top - foot);
      }
      return [{ root: [r3(lead), r3(top), r3(e.off)] as Vec3, rootChord: r3(1.1 * mean), tipChord: r3(0.9 * mean), span: r3(top - foot), ...(e.hull ? { hull: e.hull } : {}) }];
    });
  } else if (wants.drive === "pod") {
    // a hull whose bottom the pods' propellers are not clear of has no place for them
    const pods = placed.map(fitPod);
    const clear = shells.every(({ open }, k) => propellerDiscs(open.body, { pods }, k).every((d) => tipGap(open.body, d) >= Math.max(FIT.tips * d.diameter, RULES.tipsLeast)));
    if (clear && pods.every((p) => bottomPoint(shells[p.hull ?? 0].open.body, p.x, p.off))) gear.pods = pods;
  }
  if (placed.length && !gear.shafts && !gear.pods) gear.legs = placed.map((e) => fitLeg(shells[e.hull].open.body, e));

  // ——— a keel under each hull whose propellers reach below her, deeper than they are ———
  /** The deepest of a hull, her own keels and their bulbs, and the keels fitted here. */
  const deepest = (k: number) =>
    Math.min(-hullDraft(shells[k].open.body), ...(spec.foils ?? []).map((f) => f.root[1] - f.span), ...(spec.bulbs ?? []).map((b) => b.nose[1] - b.diameter / 2), ...(gear.keels ?? []).filter((f) => (f.hull ?? 0) === k).map((f) => f.root[1] - f.span));
  shells.forEach(({ open }, k) => {
    const body = open.body;
    const discs = propellerDiscs(body, gear, k).filter((d) => tipGap(body, d) < Infinity);
    if (!discs.length) return;
    const foot = Math.min(...discs.map((d) => d.hub[1] - (d.diameter / 2) * Math.cos(rad(d.angle)) - RULES.keel * d.diameter)) - 0.002;
    if (foot >= deepest(k)) return;
    const widest = Math.max(...discs.map((d) => d.diameter));
    const tail = Math.max(...discs.map((d) => d.hub[0])) + (0.15 + FIT.skeg) * widest;
    const length = OWN.keel * lengths[k];
    const top = bottomPoint(body, tail, 0)?.point[1] ?? -hullDraft(body);
    (gear.keels ??= []).push({ root: [r3(tail + length), r3(top), 0], rootChord: r3(length), tipChord: r3(length), span: Math.ceil((top - foot) * 1000) / 1000, thickness: OWN.keelThick, ...(k ? { hull: k } : {}) });
  });

  // ——— what goes through her skin ———
  const [aft, fore] = ranges[0];
  const length = lengths[0];
  const sonarAt = wants.sonar ? aft + (1 - SONAR.fromBow) * length : null;
  const heads = [...(mono ? (spec.foils ?? []).map((f) => f.root[0]) : []), ...(gear.keels ?? []).filter((k) => !k.hull).map((k) => k.root[0])];
  let depthAt = heads.length && Math.max(...heads) + DEPTH.ahead < aft + 0.9 * length ? Math.max(...heads) + DEPTH.ahead : aft + length / 2;
  // a sonar stands off the other sounders: the depth transducer goes aft of it by that much
  if (sonarAt !== null && Math.abs(depthAt - sonarAt) < RULES.sonarClear) depthAt = sonarAt - RULES.sonarClear;
  // near her centre line: off it by its own diameter at a time, to where its flange is not the deepest of her
  const depth = (off: number): FittingSpec => ({ kind: "transducer", where: { x: r3(depthAt), off: r3(off) }, diameter: DEPTH.diameter, name: "depth" });
  const lowest = (f: FittingSpec) => Math.min(...fittingGeometry(shells[0].open.body, f).flatMap((d) => d.geometry.rings.flatMap((ring) => ring.map((p) => p[1]))));
  const fittings: FittingSpec[] = [depth([0, 1, 2, 3, 4].map((n) => n * DEPTH.diameter).find((off) => lowest(depth(off)) > deepest(0)) ?? 0)];

  const chest = mono && length >= CHEST_FROM && placed.length > 0;
  if (chest) {
    // on her centre line, its own length ahead of her machinery, and big enough for a pipe to each engine
    const head = Math.max(...placed.map((e) => e.cls.intake));
    const [along, across] = [2 * head * (placed.length + 1), 3 * head];
    const x = Math.max(...placed.map((e) => e.x + e.length / 2)) + along;
    const corners = [-1, 1].flatMap((i) => [-1, 1].map((j) => bottomPoint(shells[0].open.body, x + (i * along) / 2, (j * across) / 2)?.point[1] ?? 0));
    gear.seaChests = [{ x: r3(x), off: 0, length: r3(along), width: r3(across), height: r3(CHEST_UP - Math.max(...corners)) }];
  } else
    for (const e of placed) {
      // beside its engine: outboard of one off her centre line, to starboard of one on it, or the other side where she has no bottom there
      const body = shells[e.hull].open.body;
      const side = e.off < -1e-6 ? -1 : 1;
      const off = [side, -side].map((s) => e.off + s * (e.breadth / 2 + 2 * e.cls.intake)).find((o) => (bottomPoint(body, e.x, o)?.point[1] ?? 0) < -e.cls.intake);
      if (off !== undefined) fittings.push({ kind: "intake", where: { x: r3(e.x), off: r3(off) }, diameter: e.cls.intake, name: "engine", ...(e.hull ? { hull: e.hull } : {}) });
    }

  shells.forEach(({ open }, k) => {
    // a bilge discharge in each hull's outer side, halfway from her stern to the aftmost of what takes water in
    const body = open.body;
    const takes = [...fittings.filter((f) => f.kind === "intake" && (f.hull ?? 0) === k).map((f) => f.where.x), ...(k ? [] : (gear.seaChests ?? []).map((c) => c.x - c.length / 2))];
    const x = ranges[k][0] + ((takes.length ? Math.min(...takes) : ranges[k][0] + lengths[k] / 4) - ranges[k][0]) / 2;
    const side = mono || k > 0 ? 1 : -1;
    const sheer = sheerAt(body, x) ?? 0;
    const y = DISCHARGE.up + DISCHARGE.diameter < sheer ? DISCHARGE.up : sheer / 2;
    fittings.push({ kind: "discharge", where: { x: r3(x), y: r3(y), side }, diameter: DISCHARGE.diameter, name: "bilge", ...(k ? { hull: k } : {}) });
  });
  gear.fittings = fittings;

  // ——— windows in a cabin's sides: round ones, forward of her machinery, midway between the least height over the water and her deck edge ———
  if (mono && spec.open.sole < 0) {
    const body = shells[0].open.body;
    const from = (placed.length ? Math.max(...placed.map((e) => e.x + e.length / 2)) : aft + length / 4) + GLAZING;
    const xs = Array.from({ length: Math.max(0, Math.floor((fore - length / 10 - from) / (4 * GLAZING)) + 1) }, (_, i) => from + i * 4 * GLAZING);
    const room = Math.min(...xs.map((x) => sheerAt(body, x) ?? 0)) - RULES.windowWater;
    const width = Math.min(GLAZING, room / 2);
    if (xs.length && width >= GLAZING / 3) {
      const windows = xs.flatMap((x) => ([-1, 1] as const).map((side): WindowSpec => ({ x: r3(x), y: r3(RULES.windowWater + room / 2), side, width: r3(width), height: r3(width), round: true })));
      gear.windows = windows.filter((w) => windowGeometry(body, w));
    }
  }

  // ——— what is asked for ———
  if (mono && wants.thrusters) {
    const body = shells[0].open.body;
    const bore = TUNNELS.find(([to]) => length <= to)?.[1];
    const bow = bore ? fitTunnel(body, bore, fore, aft + length / 2) : null;
    // the stern's is a model smaller only by its maker's choice of thrust: the bore is the bow's
    const stern = bore && wants.thrusters === "both" ? fitTunnel(body, bore, wetFrom(body, 0), aft + length / 4) : null;
    gear.thrusters = [bow, stern].filter((t): t is ThrusterSpec => !!t && !!tunnelGeometry(body, t));
  }
  if (mono && sonarAt !== null) gear.sonars = [{ x: r3(sonarAt), off: 0, diameter: SONAR.diameter, stroke: SONAR.stroke, trunk: SONAR.trunk }];

  if (mono && wants.fins) {
    // in pairs out from her bottom, square to it there: one pair just aft of amidships, two at the ends of her middle quarter
    const body = shells[0].open.body;
    const row = FINS.find(([from, to]) => length >= from && length <= to);
    const [beam, keel] = [halfBeam(shells), deepest(0)];
    /** A pair as far out from her centre line as it stays inside her beam and above her keel line through its travel. */
    const pair = (lead: number, area: number): FinSpec[] | null => {
      const span = Math.sqrt(area / FIN.slender);
      const mean = FIN.slender * span;
      const mid = lead - mean / 2;
      const half = halfAt(body, mid, 0, 1) ?? halfAt(body, mid, -hullDraft(body) / 2, 1);
      for (let share = 0.9; half !== null && share > 0.25; share -= 0.05) {
        const at = bottomPoint(body, mid, share * half);
        if (!at) continue;
        const fin = (side: -1 | 1): FinSpec => ({ root: [r3(lead), r3(at.point[1]), r3(side * share * half)], rootChord: r3(1.15 * mean), tipChord: r3(0.85 * mean), span: r3(span), direction: r3((side * Math.atan2(at.normal[2], -at.normal[1]) * 180) / Math.PI), travel: FIN.travel });
        const swept = finSweep(fin(1));
        if (Math.max(...swept.map((p) => Math.abs(p[2]))) <= beam && Math.min(...swept.map((p) => p[1])) >= keel) return [fin(-1), fin(1)];
      }
      return null;
    };
    const leads = (mean: number) => (wants.fins === 4 ? [aft + 0.625 * length, aft + 0.375 * length + mean] : [aft + length / 2]);
    // the largest of the model's fins that has such a place
    for (let step = 0; row && step <= 4 && !gear.fins; step++) {
      const area = row[3] - ((row[3] - row[2]) * step) / 4;
      const fins = leads(Math.sqrt(area * FIN.slender)).map((lead) => pair(lead, area));
      if (fins.every((p) => p)) gear.fins = fins.flat() as FinSpec[];
    }
  }

  // ——— what the check finds fault with is left off, the last of them first ———
  const OPTIONAL = ["sonars", "fins", "thrusters", "windows", "seaChests", "fittings"] as const;
  for (let i = 0; i < 24; i++) {
    const found = gearCheck({ ...bare, gear }).flatMap((f) => [f, ...(f.problem === "clash" && f.other ? [{ ...f.other }] : [])]);
    const drop = OPTIONAL.flatMap((group) => found.filter((f) => f.group === group).map((f) => ({ group, index: f.index }))).sort((a, b) => b.index - a.index)[0];
    if (!drop) break;
    (gear[drop.group] as unknown[]).splice(drop.index, 1);
  }
  for (const group of Object.keys(gear) as (keyof GearSpec)[]) if (!gear[group]?.length) delete gear[group];
  return gear;
}

/** A propeller of her gear, the power of the inboard that turns it (kW), and the diameter that power asks (m); null where no inboard of hers turns it. */
export interface PropellerRow {
  diameter: number;
  kw: number | null;
  asks: number | null;
}

/**
 * Each of her propellers against what its engine's power asks: her shafts, pods and legs in the order of the inboards
 * that turn them. A shaft's, a pod's and a single leg's is its power class's (CLASSES); a leg with two propellers is a
 * sterndrive, whose maker gives the largest it takes.
 */
export function propellerReport(spec: VesselSpec, engines: EngineAt[]): PropellerRow[] {
  const placed = drivers(vesselShells(spec), engines);
  const gear = spec.gear ?? {};
  const drives = [...(gear.shafts ?? []), ...(gear.pods ?? []), ...(gear.legs ?? [])].map((d) => ({ diameter: d.propeller.diameter, stern: "at" in d && !!d.twin }));
  return drives.map(({ diameter, stern }, i) => {
    const e = placed[i];
    return { diameter, kw: e ? Number(/_(\d+)kw$/.exec(e.item)?.[1]) : null, asks: e ? r3(stern ? LEG_PROPELLER : e.cls.propeller) : null };
  });
}
