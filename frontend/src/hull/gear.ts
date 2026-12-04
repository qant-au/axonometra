// What is fixed to a hull, as geometry made from a recipe: keels, propellers on their shafts (a V-drive's with its
// unit), pods, sterndrive legs, saildrives, waterjets, rudders, thruster tunnels, stabiliser fins, the fittings through
// her skin, a sonar, sea chests and the windows in her sides.
// Each is a plain drawing of the kind of thing it is, at the size its recipe gives: only those sizes are measured from
// it (a propeller's diameter, a shaft's line, a tunnel's bore), never a blade's shape. Places are in the frame of the
// hull the part is on (m): x from the stern forward, y up from the waterline, z to starboard of that hull's centre line.

import { tubeGeometry } from "./mesh.ts";
import { bottomPoint, bulbGeometry, foilGeometry, retractableTip, sidePoint, throughHull, throughHullGeometry, type FoilSpec, type PartGeometry, type ThroughHullKind, type Vec3 } from "./parts.ts";
import { bodyRange } from "./sections.ts";
import type { HullBody } from "./types.ts";

/** A part of a multihull is on one of her hulls, counted from port (0, and a monohull's only one). */
export interface OnHull {
  hull?: number;
}

export interface PropellerSpec {
  /** Its diameter (m) and how many blades it has. */
  diameter: number;
  blades: number;
  /**
   * Which way it turns going ahead, seen from astern: clockwise, right-handed, unless it is "left". Of two on one
   * axis the forward one is left-handed and the after one right-handed, whatever is given here (PAIR below).
   */
  hand?: "left";
}

/** What turns a drive: the item of her plan that is its engine, by its id. */
export interface Driven {
  engine?: string;
}

/** A propeller on its shaft, with the strut that carries the shaft ahead of it. */
export interface ShaftSpec extends OnHull, Driven {
  /** The middle of the propeller's hub. */
  hub: Vec3;
  /** How steeply the shaft climbs going forward (degrees), and its length from the hub to the gearbox (m). */
  angle: number;
  length: number;
  /** The shaft's diameter (m). */
  diameter: number;
  propeller: PropellerSpec;
  /**
   * A V-drive: the shaft's upper end is the output of a unit that stands ahead of its engine, the engine over the
   * shaft with its output forward. The unit's input, on the engine's line, is this far above its output, and the unit
   * this long (m).
   */
  vee?: { drop: number; length: number };
}

/** A pod drive under the bottom: a leg down to a pod, and its propellers on the pod's axis. */
export interface PodSpec extends OnHull, Driven {
  /** Where its leg comes through the bottom: along her, and across from the centre line. */
  x: number;
  off: number;
  /** From the bottom down to the propellers' axis, and the pod's length and diameter (m). */
  drop: number;
  length: number;
  diameter: number;
  propeller: PropellerSpec;
  /** Two propellers on the one axis, turning opposite ways. */
  twin?: boolean;
  /** The propellers are ahead of the pod and pull, where otherwise they are aft of it and push. */
  ahead?: boolean;
}

/** A sterndrive's leg on the transom. */
export interface LegSpec extends OnHull, Driven {
  /** The middle of its mounting on the transom's outside face. */
  at: Vec3;
  /** From there down to the propellers' axis, and aft to the propeller (m). */
  drop: number;
  reach: number;
  propeller: PropellerSpec;
  twin?: boolean;
}

/** A saildrive: a leg fixed straight down through her bottom under its engine, its propeller aft of the leg's foot. */
export interface SaildriveSpec extends OnHull, Driven {
  /** Where its leg comes through the bottom: along her, and across from the centre line. */
  x: number;
  off: number;
  /** From the bottom there down to the propeller's axis (m). */
  drop: number;
  propeller: PropellerSpec;
}

/**
 * A waterjet: an intake block on her bottom inside her, the pump on its mainshaft's line, and outside her transom the
 * nozzle that steers her and the bucket that reverses her. It has no propeller and she needs no rudder for it.
 */
export interface JetSpec extends OnHull, Driven {
  /** Where its mainshaft's line comes through her transom's outside face. */
  at: Vec3;
  /** Inside her, forward from there: to its coupling, and to the forward end of its intake block (m). */
  coupling: number;
  intake: number;
  /** The intake block's width (m). */
  width: number;
  /** Outside her: how far it reaches aft of the transom, and its height there (m). */
  aft: number;
  height: number;
  /** Its impeller's diameter (m). */
  impeller: number;
}

/** A keel or a skeg added under a hull: a foil, deeper than what turns behind it so that it takes the ground first. */
export type KeelSpec = FoilSpec & OnHull;

/** A rudder is a foil under the hull; its incidence is its helm, and its stock stands this share of its chord aft of its leading edge. */
export type RudderSpec = FoilSpec & OnHull & { stock?: number };

/** A thruster's tunnel through the hull from side to side. */
export interface ThrusterSpec extends OnHull {
  /** The tunnel's axis: where along her and at what height; and its bore (m). */
  x: number;
  y: number;
  diameter: number;
}

/** A stabiliser's fin is a foil out from her bilge; its incidence is the angle it is turned to, its travel the most it turns either way (degrees). */
export type FinSpec = FoilSpec & OnHull & { travel?: number };

/** Where something goes through her skin: on the bottom, `off` across from the centre line, or on a side at a height. */
export type Where = { x: number; off: number } | { x: number; y: number; side: -1 | 1 };

/** A fitting through the skin: an intake or a discharge, which has its seacock inside, or a transducer. */
export interface FittingSpec extends OnHull {
  kind: ThroughHullKind;
  where: Where;
  /** The fitting's outside diameter (m). */
  diameter: number;
  /** What it serves, when that is known: "engine", "heads", "depth". */
  name?: string;
}

/** A sonar that lowers through the bottom: its transducer, and the trunk inside her that it is drawn up into. */
export interface SonarSpec extends OnHull {
  x: number;
  off: number;
  /** The transducer's diameter, how far it lowers, and the height of its trunk inside her (m). */
  diameter: number;
  stroke: number;
  trunk: number;
  /** How far it is lowered now: 0 up, 1 all the way down. */
  deployed?: number;
}

/** A sea chest: a box standing on her bottom inside, open to the sea, that her intakes draw from. */
export interface SeaChestSpec extends OnHull {
  /** Its middle: along her, and across from the centre line. */
  x: number;
  off: number;
  /** Along her, across her, and up from the highest of the bottom under it (m). */
  length: number;
  width: number;
  height: number;
}

/** A window in her side; a porthole is a round one, its width its diameter. */
export interface WindowSpec extends OnHull {
  /** Its middle, along her and up, and the side it is in. */
  x: number;
  y: number;
  side: -1 | 1;
  /** Along her and up (m). */
  width: number;
  height: number;
  round?: boolean;
}

export interface GearSpec {
  keels?: KeelSpec[];
  shafts?: ShaftSpec[];
  pods?: PodSpec[];
  legs?: LegSpec[];
  saildrives?: SaildriveSpec[];
  jets?: JetSpec[];
  rudders?: RudderSpec[];
  thrusters?: ThrusterSpec[];
  fins?: FinSpec[];
  fittings?: FittingSpec[];
  sonars?: SonarSpec[];
  seaChests?: SeaChestSpec[];
  windows?: WindowSpec[];
}

/** What a drawn part is, for its colour and for what is measured against it. */
export type GearKind = "keel" | "propeller" | "shaft" | "strut" | "gearbox" | "pod" | "leg" | "saildrive" | "jet" | "nozzle" | "bucket" | "rudder" | "thruster" | "fin" | "fitting" | "seacock" | "sonar" | "seachest" | "window";

/** One drawn piece of a part: a shaft is its tube, its propeller's boss and blades, and its strut. */
export interface Drawn {
  kind: GearKind;
  geometry: PartGeometry;
  /** A piece of a propeller: which of its part's propellers it is of, counted in the order of their hubs. */
  propeller?: number;
  /** A piece that lowers out of her: a sonar's transducer. */
  lowers?: true;
}

/** A drawn piece and the recipe's part it belongs to: the list it is in, and where in that list. */
export interface GearPart extends Drawn {
  group: keyof GearSpec;
  index: number;
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** A part turned in her fore-and-aft plane about a point, bow up (degrees). */
function pitched(g: PartGeometry, about: Vec3, degrees: number): PartGeometry {
  const [c, s] = [Math.cos(rad(degrees)), Math.sin(rad(degrees))];
  const turn = ([x, y, z]: Vec3): Vec3 => [about[0] + (x - about[0]) * c - (y - about[1]) * s, about[1] + (x - about[0]) * s + (y - about[1]) * c, z];
  return { rings: g.rings.map((ring) => ring.map(turn)) };
}

/** A box between two corners, its faces square to her length. */
function block([x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3): PartGeometry {
  const face = (x: number): Vec3[] => [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]];
  return { rings: [face(x0), face(x1)] };
}

/** A propeller's boss as a share of its diameter, across and along, and how its blades are set: the drawing's own. */
const BOSS = 0.18;
const BOSS_LENGTH = 0.3;
const BLADE_SET = 65;

/**
 * A propeller on a level axis along her length, its hub's middle at `hub`: the boss, tapering aft, and its blades
 * round it, each a thin foil reaching out to the diameter and set across the axis. A blade's forward edge leads as it
 * turns: to starboard at the top of a right-handed propeller, to port at the top of a left-handed one, which is the
 * other's mirror image.
 */
export function propellerGeometry(hub: Vec3, p: PropellerSpec): PartGeometry[] {
  const length = BOSS_LENGTH * p.diameter;
  const boss = bulbGeometry({ nose: [hub[0] + length / 2, hub[1], hub[2]], length, diameter: BOSS * p.diameter, noseShare: 0.2, tailShare: 0.6 }, 8, 12);
  const r0 = 0.4 * BOSS * p.diameter;
  const [rootChord, tipChord] = [0.12 * p.diameter, 0.2 * p.diameter];
  // set across the axis, a blade's tip reaches furthest at its trailing edge: that point is on the diameter
  const reach = Math.sqrt((p.diameter / 2) ** 2 - (0.75 * tipChord * Math.sin(rad(BLADE_SET))) ** 2);
  const blades = Array.from({ length: p.blades }, (_, k) => {
    const direction = (360 * k) / p.blades;
    const a = rad(direction);
    // the blade turns about its quarter chord, which stands on the hub's middle
    const root: Vec3 = [hub[0] + rootChord / 4, hub[1] - Math.cos(a) * r0, hub[2] + Math.sin(a) * r0];
    return foilGeometry({ root, rootChord, tipChord, span: reach - r0, direction, thickness: 0.07, incidence: p.hand === "left" ? BLADE_SET : -BLADE_SET, sweep: Math.atan2((rootChord - tipChord) / 4, reach - r0) * (180 / Math.PI) }, 4, 12);
  });
  return [boss, ...blades];
}

/**
 * The propellers on one axis. Two there turn opposite ways, the forward one left-handed and the after one right-handed
 * (MerCruiser, installation manual 90-861180990, 1999: "Bravo Three - Front propeller on drive unit is always LH
 * Rotation and rear propeller is always RH Rotation"). Each one's hand, in the order of their hubs.
 */
export function hands(hubs: Vec3[], p: PropellerSpec): ("left" | "right")[] {
  const fore = Math.max(...hubs.map((hub) => hub[0]));
  return hubs.map((hub) => (hubs.length < 2 ? (p.hand ?? "right") : hub[0] === fore ? "left" : "right"));
}

function propellers(hubs: Vec3[], p: PropellerSpec): Drawn[] {
  const { hand: _, ...plain } = p;
  const hand = hands(hubs, p);
  return hubs.flatMap((hub, k) => propellerGeometry(hub, hand[k] === "left" ? { ...plain, hand: "left" } : plain).map((geometry): Drawn => ({ kind: "propeller", geometry, propeller: k })));
}

/** The point on a shaft's line a distance forward of its propeller's hub. */
export function shaftPoint(s: ShaftSpec, forward: number): Vec3 {
  return [s.hub[0] + forward * Math.cos(rad(s.angle)), s.hub[1] + forward * Math.sin(rad(s.angle)), s.hub[2]];
}

/**
 * A shaft's parts: the shaft from the hub to the gearbox, the propeller turned to the shaft's line, and the strut
 * from the bottom down to the shaft just ahead of the propeller, where the shaft is out of the hull there.
 */
export function shaftGeometry(body: HullBody, s: ShaftSpec): Drawn[] {
  const r = s.diameter / 2;
  const out: Drawn[] = [{ kind: "shaft", geometry: tubeGeometry({ path: [shaftPoint(s, -BOSS_LENGTH * s.propeller.diameter * 0.4), shaftPoint(s, s.length)], radius: [r, r] }, 12) }];
  for (const g of propellerGeometry(s.hub, s.propeller)) out.push({ kind: "propeller", geometry: pitched(g, s.hub, s.angle), propeller: 0 });
  // the strut's bearing is a boss length ahead of the hub
  const bearing = shaftPoint(s, BOSS_LENGTH * s.propeller.diameter);
  const above = bottomPoint(body, bearing[0], bearing[2] - body.center);
  const span = above ? above.point[1] - bearing[1] : 0;
  if (span > s.diameter) {
    const chord = 4 * s.diameter;
    out.push({ kind: "strut", geometry: foilGeometry({ root: [bearing[0] + chord / 2, above!.point[1], bearing[2]], rootChord: chord, tipChord: chord, span, thickness: 0.15 }, 2, 12) });
  }
  if (s.vee) {
    // the unit's case, from half its drop under its output to half its drop over its input: the drawing's own
    const [x, y, z] = shaftPoint(s, s.length);
    const { drop, length } = s.vee;
    out.push({ kind: "gearbox", geometry: block([x, y - drop / 2, z - 0.6 * drop], [x + length, y + 1.5 * drop, z + 0.6 * drop]) });
  }
  return out;
}

/** The middles of a pod's propellers' hubs, on its end and a boss apart where there are two; none where she has no bottom for it. */
export function podHubs(body: HullBody, p: PodSpec): Vec3[] {
  const top = bottomPoint(body, p.x, p.off);
  if (!top) return [];
  const step = BOSS_LENGTH * p.propeller.diameter;
  const end = p.ahead ? 1 : -1;
  return Array.from({ length: p.twin ? 2 : 1 }, (_, k): Vec3 => [p.x + end * (p.length / 2 + (k + 0.5) * step), top.point[1] - p.drop, top.point[2]]);
}

/** A pod's parts: its leg from the bottom down, the pod on the propellers' axis, and its propellers. */
export function podGeometry(body: HullBody, p: PodSpec): Drawn[] {
  const top = bottomPoint(body, p.x, p.off);
  if (!top) return [];
  const [, y, z] = top.point;
  const chord = 0.6 * p.length;
  return [
    { kind: "pod", geometry: foilGeometry({ root: [p.x + chord / 2, y, z], rootChord: chord, tipChord: 0.8 * chord, span: p.drop, thickness: 0.2 }, 2, 12) },
    { kind: "pod", geometry: bulbGeometry({ nose: [p.x + p.length / 2, y - p.drop, z], length: p.length, diameter: p.diameter }, 12, 12) },
    ...propellers(podHubs(body, p), p.propeller),
  ];
}

/** The middles of a sterndrive's propellers' hubs: its reach aft of the transom, a boss apart where there are two. */
export function legHubs(l: LegSpec): Vec3[] {
  const step = BOSS_LENGTH * l.propeller.diameter;
  return Array.from({ length: l.twin ? 2 : 1 }, (_, k): Vec3 => [l.at[0] - l.reach - k * step, l.at[1] - l.drop, l.at[2]]);
}

/** A sterndrive leg's parts: its housing down from the transom, the gear case on the propellers' axis, and its propellers aft. */
export function legGeometry(l: LegSpec): Drawn[] {
  const [x, y, z] = l.at;
  return [
    { kind: "leg", geometry: foilGeometry({ root: [x, y + 0.15 * l.drop, z], rootChord: 0.6 * l.reach, tipChord: 0.45 * l.reach, span: 1.15 * l.drop, thickness: 0.3 }, 2, 12) },
    { kind: "leg", geometry: bulbGeometry({ nose: [x, y - l.drop, z], length: l.reach, diameter: BOSS * l.propeller.diameter * 1.2 }, 8, 12) },
    ...propellers(legHubs(l), l.propeller),
  ];
}

/** A saildrive's leg and its gear case along her, as shares of its propeller's diameter: the drawing's own, as no maker gives them. */
const SAIL = { chord: 0.45, gear: 0.75 };

/** The middle of a saildrive's propeller's hub, aft of its leg's foot; null where she has no bottom for the leg. */
export function saildriveHub(body: HullBody, s: SaildriveSpec): Vec3 | null {
  const top = bottomPoint(body, s.x, s.off);
  return top && [s.x - (SAIL.gear - 0.3) * s.propeller.diameter, top.point[1] - s.drop, top.point[2]];
}

/** A saildrive's parts: its leg from the bottom down, the gear case on the propeller's axis, and its propeller. */
export function saildriveGeometry(body: HullBody, s: SaildriveSpec): Drawn[] {
  const hub = saildriveHub(body, s);
  if (!hub) return [];
  const d = s.propeller.diameter;
  const [, y, z] = hub;
  return [
    { kind: "saildrive", geometry: foilGeometry({ root: [s.x + (SAIL.chord / 2) * d, y + s.drop, z], rootChord: SAIL.chord * d, tipChord: 0.8 * SAIL.chord * d, span: s.drop, thickness: 0.2 }, 2, 12) },
    { kind: "saildrive", geometry: bulbGeometry({ nose: [s.x + 0.3 * d, y, z], length: SAIL.gear * d, diameter: BOSS * d * 1.2 }, 8, 12) },
    ...propellers([hub], s.propeller),
  ];
}

/** How a waterjet is drawn round its mainshaft's line, as shares of its impeller's diameter, and where its nozzle begins along its reach aft: the drawing's own. */
const JET = { pump: 0.6, mouth: 0.5, end: 0.35, nozzle: 0.65 };

/** The corners of a waterjet's intake block on her bottom, from her transom forward; null where she has no bottom under one of them. */
function jetFoot(body: HullBody, j: JetSpec): Vec3[] | null {
  const from = Math.max(j.at[0], bodyRange(body)[0]) + 1e-6;
  const off = j.at[2] - body.center;
  const foot = ([[0, -1], [1, -1], [1, 1], [0, 1]] as const).map(([i, k]) => bottomPoint(body, i ? j.at[0] + j.intake : from, off + (k * j.width) / 2)?.point);
  return foot.every((p) => p) ? (foot as Vec3[]) : null;
}

/**
 * How steeply her bottom rises across a waterjet's intake (degrees): from the inner edge of the block to its outer
 * edge, or from her centre line out for a jet on it, at the middle of the block's length. Null where she has no
 * bottom there.
 */
export function jetDeadrise(body: HullBody, j: JetSpec): number | null {
  const off = Math.abs(j.at[2] - body.center);
  const [inner, outer] = [Math.max(0, off - j.width / 2), off + j.width / 2];
  const [low, high] = [inner, outer].map((o) => bottomPoint(body, j.at[0] + j.intake / 2, o)?.point[1]);
  return low === undefined || high === undefined ? null : (Math.atan2(high - low, outer - inner) * 180) / Math.PI;
}

/** Where a waterjet's nozzle turns to steer her: on its mainshaft's line, where the nozzle begins aft of its housing. */
export function jetTurn(j: JetSpec): Vec3 {
  return [j.at[0] - JET.nozzle * j.aft, j.at[1], j.at[2]];
}

/**
 * A waterjet's parts: the intake block standing on her bottom up to the mainshaft's line, the pump on that line from
 * its coupling to her transom, and outside her the housing, the nozzle and the reverse bucket raised over it. None
 * where she has no bottom for the intake.
 */
export function jetGeometry(body: HullBody, j: JetSpec): Drawn[] {
  const foot = jetFoot(body, j);
  if (!foot) return [];
  const [x, y, z] = j.at;
  const d = j.impeller;
  const top = Math.max(y, ...foot.map((p) => p[1] + 0.01));
  const turn = jetTurn(j)[0];
  return [
    { kind: "jet", geometry: { rings: [foot, foot.map(([px, , pz]): Vec3 => [px, top, pz])] } },
    { kind: "jet", geometry: tubeGeometry({ path: [[x, y, z], [x + j.coupling, y, z]], radius: [JET.pump * d, JET.pump * d] }, 12) },
    { kind: "jet", geometry: tubeGeometry({ path: [[turn, y, z], [x, y, z]], radius: [JET.mouth * d, j.height / 2] }, 12) },
    { kind: "nozzle", geometry: tubeGeometry({ path: [[x - j.aft, y, z], [turn, y, z]], radius: [JET.end * d, JET.mouth * d] }, 12) },
    { kind: "bucket", geometry: block([x - j.aft, y + JET.mouth * d, z - JET.mouth * d], [turn, y + j.height / 2, z + JET.mouth * d]) },
  ];
}

/** A thruster's tunnel from skin to skin at its axis; null where the hull has no side at that height there. */
export function tunnelGeometry(body: HullBody, t: ThrusterSpec): PartGeometry | null {
  const port = sidePoint(body, t.x, t.y, -1);
  const starboard = sidePoint(body, t.x, t.y, 1);
  if (!port || !starboard || starboard.point[2] - port.point[2] < t.diameter) return null;
  return tubeGeometry({ path: [port.point, starboard.point], radius: [t.diameter / 2, t.diameter / 2] }, 16);
}

/** An upright cylinder between two heights. */
function upright(x: number, z: number, from: number, to: number, r: number, points = 12): PartGeometry {
  const ring = (y: number) => Array.from({ length: points }, (_, k): Vec3 => [x + Math.cos((2 * Math.PI * k) / points) * r, y, z + Math.sin((2 * Math.PI * k) / points) * r]);
  return { rings: [ring(from), ring(to)] };
}

/** How far a fitting's flange and a window's frame stand out of the skin, and a seacock's body against its fitting: the drawing's own. */
const PROUD = 0.006;
const SEACOCK = { across: 1.5, long: 2.5 };

/**
 * A fitting's parts: its flange on the skin, and inside her the body of an intake's or a discharge's seacock,
 * standing on the fitting along the skin's normal. None where she has no skin there.
 */
export function fittingGeometry(body: HullBody, f: FittingSpec): Drawn[] {
  const t = throughHull(body, f.kind, f.where, f.diameter, PROUD);
  if (!t) return [];
  const out: Drawn[] = [{ kind: "fitting", geometry: throughHullGeometry(t, 12) }];
  if (f.kind === "intake" || f.kind === "discharge") {
    const inward = t.at.normal.map((v) => -v) as Vec3;
    out.push({ kind: "seacock", geometry: throughHullGeometry({ ...t, at: { point: t.at.point, normal: inward }, diameter: SEACOCK.across * f.diameter, proud: SEACOCK.long * f.diameter }, 12) });
  }
  return out;
}

/** How far below her skin a sonar's transducer is now (m). */
export function sonarDrop(s: SonarSpec): number {
  return Math.min(1, Math.max(0, s.deployed ?? 0)) * s.stroke;
}

/**
 * A sonar's parts: its trunk standing on the bottom inside her, and the transducer's column, as long as the trunk,
 * drawn up into it or lowered out of it by its stroke.
 */
export function sonarGeometry(body: HullBody, s: SonarSpec): Drawn[] {
  const fitting = throughHull(body, "transducer", { x: s.x, off: s.off }, s.diameter, 0);
  if (!fitting) return [];
  const [x, y, z] = fitting.at.point;
  const tip = retractableTip({ fitting, stroke: s.stroke, deployed: s.deployed ?? 0 })[1];
  return [
    { kind: "sonar", geometry: upright(x, z, y, y + s.trunk, 0.625 * s.diameter) },
    { kind: "sonar", geometry: upright(x, z, tip, tip + s.trunk, s.diameter / 2), lowers: true },
  ];
}

/** A sea chest's box: its foot on her bottom at each corner, its top level above the highest of them. */
export function seaChestGeometry(body: HullBody, c: SeaChestSpec): PartGeometry | null {
  const corners = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, k]) => bottomPoint(body, c.x + (i * c.length) / 2, c.off + (k * c.width) / 2)?.point);
  if (corners.some((p) => !p)) return null;
  const foot = corners as Vec3[];
  const top = Math.max(...foot.map((p) => p[1])) + c.height;
  return { rings: [foot, foot.map(([x, , z]): Vec3 => [x, top, z])] };
}

/**
 * A window's pane, lying on her side and following it: its outline on the skin, drawn just proud of it. Null where
 * any of its outline is off her side (above her sheer, below her bottom, past her ends).
 */
export function windowGeometry(body: HullBody, w: WindowSpec): PartGeometry | null {
  // the outline in her fore-and-aft plane: a circle, or a rectangle with its long edges in steps so they follow her curve
  const steps = 4;
  const outline: [number, number][] = w.round
    ? Array.from({ length: 16 }, (_, k) => [w.x + (Math.cos((Math.PI * k) / 8) * w.width) / 2, w.y + (Math.sin((Math.PI * k) / 8) * w.width) / 2])
    : [
        ...Array.from({ length: steps + 1 }, (_, k): [number, number] => [w.x - w.width / 2 + (w.width * k) / steps, w.y - w.height / 2]),
        ...Array.from({ length: steps + 1 }, (_, k): [number, number] => [w.x + w.width / 2 - (w.width * k) / steps, w.y + w.height / 2]),
      ];
  const skin = outline.map(([x, y]) => sidePoint(body, x, y, w.side));
  if (skin.some((p) => !p)) return null;
  const ring = (lift: number) => skin.map((p): Vec3 => [p!.point[0], p!.point[1] + p!.normal[1] * lift, p!.point[2] + p!.normal[2] * lift]);
  return { rings: [ring(-PROUD), ring(PROUD)] };
}

const one = (kind: GearKind, geometry: PartGeometry | null): Drawn[] => (geometry ? [{ kind, geometry }] : []);

/**
 * The recipe's parts on one of her hulls, each drawn in that hull's frame and naming the recipe's part it is. A part
 * she has no skin for where it is put draws nothing.
 */
export function gearParts(body: HullBody, gear: GearSpec, hull = 0): GearPart[] {
  const out: GearPart[] = [];
  const each = <T extends OnHull>(group: keyof GearSpec, parts: T[] | undefined, draw: (part: T) => Drawn[]) =>
    (parts ?? []).forEach((part, index) => {
      if ((part.hull ?? 0) === hull) for (const d of draw(part)) out.push({ group, index, ...d });
    });
  each("keels", gear.keels, (k) => one("keel", foilGeometry(k)));
  each("shafts", gear.shafts, (s) => shaftGeometry(body, s));
  each("pods", gear.pods, (p) => podGeometry(body, p));
  each("legs", gear.legs, legGeometry);
  each("saildrives", gear.saildrives, (s) => saildriveGeometry(body, s));
  each("jets", gear.jets, (j) => jetGeometry(body, j));
  each("rudders", gear.rudders, (r) => one("rudder", foilGeometry(r)));
  each("thrusters", gear.thrusters, (t) => one("thruster", tunnelGeometry(body, t)));
  each("fins", gear.fins, (f) => one("fin", foilGeometry(f)));
  each("fittings", gear.fittings, (f) => fittingGeometry(body, f));
  each("sonars", gear.sonars, (s) => sonarGeometry(body, s));
  each("seaChests", gear.seaChests, (c) => one("seachest", seaChestGeometry(body, c)));
  each("windows", gear.windows, (w) => one("window", windowGeometry(body, w)));
  return out;
}

/** A propeller as the disc it sweeps: its hub's middle, how steeply its axis climbs going forward (degrees), its diameter. */
export interface Disc {
  group: "shafts" | "pods" | "legs" | "saildrives";
  index: number;
  hub: Vec3;
  angle: number;
  diameter: number;
}

/** Every propeller on one of her hulls, as its disc. */
export function propellerDiscs(body: HullBody, gear: GearSpec, hull = 0): Disc[] {
  const own = <T extends OnHull>(parts: T[] | undefined) => (parts ?? []).map((part, index) => ({ part, index })).filter(({ part }) => (part.hull ?? 0) === hull);
  return [
    ...own(gear.shafts).map(({ part, index }): Disc => ({ group: "shafts", index, hub: part.hub, angle: part.angle, diameter: part.propeller.diameter })),
    ...own(gear.pods).flatMap(({ part, index }) => podHubs(body, part).map((hub): Disc => ({ group: "pods", index, hub, angle: 0, diameter: part.propeller.diameter }))),
    ...own(gear.legs).flatMap(({ part, index }) => legHubs(part).map((hub): Disc => ({ group: "legs", index, hub, angle: 0, diameter: part.propeller.diameter }))),
    ...own(gear.saildrives).flatMap(({ part, index }) => [saildriveHub(body, part)].flatMap((hub): Disc[] => (hub ? [{ group: "saildrives", index, hub, angle: 0, diameter: part.propeller.diameter }] : []))),
  ];
}
