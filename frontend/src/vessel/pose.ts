// Axonometra: how what is fixed to a vessel's hull moves with her data (viewer/vessel.ts moves it). A piece of her
// gear that moves has a motion: a propeller spins about its axis; a rudder, a fin, a pod, a sterndrive's leg and a
// waterjet's nozzle are turned about theirs; a thruster's tunnel is lit while it runs. vesselPose says how far each
// is moved now, from her readings alone. A motion it says nothing of stays as her recipe draws it: a reading she
// does not have moves nothing. A sonar's transducer is lowered as far as her plan has it, for nothing reports it.
//
// What is read, by its Signal K path (specification 1.8.4, schemas/groups):
// - propulsion.<id>.revolutions (Hz) and propulsion.<id>.transmission.gear ("Forward", "Neutral", "Reverse",
//   "Fault") turn a drive's propellers. Which engine is a drive's is in her recipe, and which thing of her data that
//   engine is, is its link on her plan.
// - steering.rudderAngle (rad, "+ve is rudder to Starboard") turns her rudders about their stocks.
// - propulsion.<id>.drive.thrustAngle (rad, "+ve is thrust to Starboard") turns a drive that steers, read in the
//   helm's sense. Where her data has none, the drive follows her rudder angle as far as its maker lets it steer:
//   that is shown, and it is not measured.
// - navigation.attitude.roll (rad, "+ve is list to starboard") is what her fins are turned against, degree for degree
//   inside their travel. No path reports a fin's angle, so this too is shown and not measured.
// - A thruster under propulsion says whether it runs. Nothing says which way it pushes, and nothing is drawn of that.

import { hands, jetTurn, legHubs, podHubs, saildriveHub, sonarDrop, type Driven, type GearPart, type PropellerSpec } from "../hull/gear.ts";
import { bottomPoint, type Vec3 } from "../hull/parts.ts";
import { bodyRange } from "../hull/sections.ts";
import type { Floor, Furniture } from "../model.ts";
import type { HassEntity } from "../types.ts";
import { SLOT } from "./components.ts";
import { ownRudder } from "./gear-check.ts";
import { words } from "./link.ts";
import { vesselShells } from "./shell.ts";
import type { VesselSpec } from "./spec.ts";

/** How a piece of her gear moves, in the plan's coordinates. */
export interface Motion {
  /**
   * "spin": it turns on about its axis, its pose the turns a second. "turn": it is turned about its axis, its pose the
   * angle (rad). "lit": it is drawn in the colour of what runs while its pose is 1. "slide": it is moved along its
   * axis from where it is drawn, its pose how far (m).
   */
  kind: "spin" | "turn" | "lit" | "slide";
  /** A point on the axis, and the axis: a pose above nothing turns right-handed about it. */
  pivot: Vec3;
  axis: Vec3;
  /** The motion that carries this one with it: a pod's propellers turn with their pod. */
  on?: string;
  /** How fast it moves at most (a second), where its maker says; without one it comes to its pose as fast as a reading's change is drawn. */
  rate?: number;
}

/**
 * A propeller is drawn turning a thirtieth as fast as its engine, and never faster than one turn a second, which is
 * what the engine draws its own fans at: the drawing's own, so that which way it turns can be seen at the 12 to 20
 * frames a second the view draws. Whether it turns, and which way, are her data's.
 */
const DRAWN = { slower: 30, most: 1 };

/**
 * How far a drive steers each way (degrees), from its maker: a pod 30 (ZF, POD 4600 flyer, 2022: steering
 * "+30°/ -30°"), a sterndrive's leg 28 (Volvo Penta, D3 with DPS drive, data sheet 47708934), a waterjet's nozzle 27
 * (HamiltonJet, "HJ Series Designer's Manual", p.14: "±27°").
 */
const STEERS = { pods: 30, legs: 28, jets: 27 };

/**
 * How fast a sonar's transducer is raised or lowered (m a second): Furuno's CH-500, whose travel the gear fit draws
 * (Operator's Manual OME-13540-F1, 2022: "raise or lower" in 20 s at 250 mm of travel, 30 s at 400 mm).
 */
const LOWERS = 0.25 / 20;

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const within = (v: number, most: number) => Math.max(-most, Math.min(most, v));
/** Which way a foil's span runs (hull/parts.ts): 0 straight down, 90 out to starboard. */
const spanAxis = (direction = 0): Vec3 => [0, -Math.cos(rad(direction)), Math.sin(rad(direction))];

/** The motion a drawn piece of her gear has, by its name; none for a piece that stays where it is. */
export function motionOf(p: Pick<GearPart, "group" | "index" | "kind" | "propeller" | "lowers">): string | undefined {
  const part = `${p.group}.${p.index}`;
  if (p.lowers) return part;
  if (p.kind === "propeller") return `${part}.${p.propeller ?? 0}`;
  if (p.group === "pods" || p.group === "legs" || p.group === "rudders" || p.group === "fins" || p.group === "thrusters") return part;
  return p.group === "jets" && p.kind === "nozzle" ? part : undefined;
}

/**
 * Every motion of her gear, by its name: "<list>.<place>" for a part that turns, and "<list>.<place>.<propeller>" for
 * each propeller on it. A propeller's axis points forward along its shaft, so a right-handed one going ahead turns
 * right-handed about it: clockwise seen from astern. What steers her turns about an axis pointing up, so that an
 * angle above nothing swings its after end to starboard, as a rudder to starboard does. A fin's axis is its span, out
 * from her, so that an angle above nothing lifts its leading edge on her starboard side and lowers it on her port.
 * A sonar's transducer slides straight down from where it is drawn when it is up.
 */
export function vesselMotions(spec: VesselSpec): Record<string, Motion> {
  const out: Record<string, Motion> = {};
  const shells = vesselShells(spec);
  // a place in the frame of one of her hulls, in the plan's
  const at = (p: Vec3, hull = 0): Vec3 => [p[0], p[1], p[2] + (shells[hull]?.center ?? 0)];
  const body = (hull = 0) => shells[hull]?.open.body;
  const up: Vec3 = [0, 1, 0];
  const spins = (part: string, hubs: Vec3[], hull: number | undefined, axis: Vec3, on?: string) => hubs.forEach((hub, k) => (out[`${part}.${k}`] = { kind: "spin", pivot: at(hub, hull), axis, ...(on ? { on } : {}) }));
  const stock = (f: { root: Vec3; rootChord: number; direction?: number }, share: number, hull?: number): Motion => {
    const s = spanAxis(f.direction);
    return { kind: "turn", pivot: at([f.root[0] - share * f.rootChord, f.root[1], f.root[2]], hull), axis: [0, 0 - s[1], 0 - s[2]] };
  };
  const own = ownRudder(spec);
  // her hull's own rudder says no stock: it turns about its quarter chord, where its incidence does
  if (own) out[`foils.${spec.foils!.indexOf(own)}`] = stock(own, 0.25);
  const gear = spec.gear;
  if (!gear) return out;
  (gear.shafts ?? []).forEach((s, i) => spins(`shafts.${i}`, [s.hub], s.hull, [Math.cos(rad(s.angle)), Math.sin(rad(s.angle)), 0]));
  (gear.pods ?? []).forEach((p, i) => {
    const b = body(p.hull);
    const top = b && bottomPoint(b, p.x, p.off);
    if (!top) return;
    out[`pods.${i}`] = { kind: "turn", pivot: at([p.x, top.point[1], top.point[2]], p.hull), axis: up };
    spins(`pods.${i}`, podHubs(b, p), p.hull, [1, 0, 0], `pods.${i}`);
  });
  (gear.legs ?? []).forEach((l, i) => {
    out[`legs.${i}`] = { kind: "turn", pivot: at(l.at, l.hull), axis: up };
    spins(`legs.${i}`, legHubs(l), l.hull, [1, 0, 0], `legs.${i}`);
  });
  (gear.saildrives ?? []).forEach((s, i) => {
    const b = body(s.hull);
    const hub = b && saildriveHub(b, s);
    if (hub) spins(`saildrives.${i}`, [hub], s.hull, [1, 0, 0]);
  });
  (gear.jets ?? []).forEach((j, i) => (out[`jets.${i}`] = { kind: "turn", pivot: at(jetTurn(j), j.hull), axis: up }));
  (gear.rudders ?? []).forEach((r, i) => (out[`rudders.${i}`] = stock(r, r.stock ?? 0.25, r.hull)));
  (gear.fins ?? []).forEach((f, i) => {
    const turn = stock(f, 0.25, f.hull);
    // about its span as it runs out from her, where a rudder's stock is turned about from above
    out[`fins.${i}`] = { ...turn, axis: [0, 0 - turn.axis[1], 0 - turn.axis[2]] };
  });
  (gear.thrusters ?? []).forEach((t, i) => (out[`thrusters.${i}`] = { kind: "lit", pivot: at([t.x, t.y, 0], t.hull), axis: [0, 0, 1] }));
  (gear.sonars ?? []).forEach((_, i) => (out[`sonars.${i}`] = { kind: "slide", pivot: [0, 0, 0], axis: [0, -1, 0], rate: LOWERS }));
  return out;
}

/** Her readings, as the pose asks for them. */
export interface HerData {
  /** A reading by its Signal K path: a number in the SI units she sends, or the word or the yes or no she sends; null while she has none. */
  read(path: string): number | string | boolean | null;
  /** The thing of her data an item of her plan is linked to, by the item's id: "propulsion.port" for an engine. */
  thing(item: string): string | null;
  /** The things her data has under a group: "propulsion.port" and "propulsion.bowThruster" under "propulsion". */
  things(group: string): string[];
}

/**
 * Her readings from the host's states. A signal from her own data says its path and carries its reading while it is
 * current (host/vessel-signals.ts): one that is lost has none, and reads as nothing. An engine's link says whether it
 * runs, and that signal's path is the engine in her data.
 */
export function herData(building: unknown, states: Record<string, Pick<HassEntity, "attributes"> | undefined>): HerData {
  const at = new Map<string, unknown>();
  for (const st of Object.values(states)) {
    const path = st?.attributes?.signalk_path;
    if (typeof path === "string") at.set(path, st!.attributes.signalk_value);
  }
  let items: Map<string, Furniture> | undefined;
  return {
    read(path) {
      const v = at.get(path);
      return (typeof v === "number" && Number.isFinite(v)) || typeof v === "string" || typeof v === "boolean" ? v : null;
    },
    thing(item) {
      items ??= new Map(((building as { floors?: Floor[] } | null)?.floors ?? []).flatMap((f) => f.furniture.map((i): [string, Furniture] => [i.id, i])));
      const path = states[items.get(item)?.binds?.[SLOT.running] ?? ""]?.attributes?.signalk_path;
      return typeof path === "string" && path.startsWith("propulsion.") ? path : null;
    },
    things(group) {
      const under = `${group}.`;
      return [...new Set([...at.keys()].filter((p) => p.startsWith(under)).map((p) => p.split(".").slice(0, under.split(".").length).join(".")))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    },
  };
}

/** The end of her a thruster's key says: 1 for her bow, -1 for her stern, 0 for neither. */
const endSaid = (thing: string): number => (words(thing).includes("bow") ? 1 : words(thing).some((w) => w === "stern" || w === "aft") ? -1 : 0);

/**
 * Which thing of her data each thruster of her recipe is, by the thruster's place in its list. Her data names its
 * thrusters by keys of its owner's choosing and gives them no place along her, so the match is the planner's own
 * reading, as the match of her items is (link.ts): a key that says "thruster" is one; one that says "bow" is taken by
 * a tunnel in her forward half and one that says "stern" or "aft" by one in her after half, never by one in the
 * other; what is left is taken in the order of its keys, from her bow aft.
 */
function thrusterThings(spec: VesselSpec, data: HerData): Map<number, string> {
  const out = new Map<number, string>();
  const tunnels = (spec.gear?.thrusters ?? []).map((t, index) => {
    const range = bodyRange(vesselShells(spec)[t.hull ?? 0]?.open.body ?? vesselShells(spec)[0].open.body);
    return { index, x: t.x, end: t.x > (range[0] + range[1]) / 2 ? 1 : -1 };
  });
  if (!tunnels.length) return out;
  const things = data
    .things("propulsion")
    .filter((thing) => words(thing).some((w) => /^thrusters?$/.test(w)))
    .sort((a, b) => endSaid(b) - endSaid(a));
  const taken = new Set<string>();
  const take = (tunnel: (typeof tunnels)[number], fits: (said: number) => boolean) => {
    if (out.has(tunnel.index)) return;
    const thing = things.find((t) => !taken.has(t) && fits(endSaid(t)));
    if (!thing) return;
    taken.add(thing);
    out.set(tunnel.index, thing);
  };
  tunnels.sort((a, b) => b.x - a.x);
  for (const t of tunnels) take(t, (said) => said === t.end);
  for (const t of tunnels) take(t, (said) => said * t.end >= 0);
  return out;
}

/**
 * How far each motion of her gear is moved now, by its name: a spin's turns a second, a turn's angle (rad), 1 or 0
 * for what is lit, how far a slide has gone (m). Only what her data says: a motion with no reading behind it is not
 * here, and stays as her recipe draws it. A sonar is the one that her plan says: how far down her recipe has it.
 */
export function vesselPose(spec: VesselSpec, data: HerData): Record<string, number> {
  const out: Record<string, number> = {};
  const number = (path: string): number | null => {
    const v = data.read(path);
    return typeof v === "number" ? v : null;
  };
  // a rudder's helm in its recipe is its incidence about its span, which runs down: the other way round its stock
  const helm = number("steering.rudderAngle");
  const own = ownRudder(spec);
  if (helm !== null && own) out[`foils.${spec.foils!.indexOf(own)}`] = helm + rad(own.incidence ?? 0);
  const gear = spec.gear;
  if (!gear) return out;
  (gear.sonars ?? []).forEach((s, i) => (out[`sonars.${i}`] = sonarDrop(s)));
  const shells = vesselShells(spec);
  const thingOf = (d: Driven): string | null => (d.engine ? data.thing(d.engine) : null);

  // a propeller turns with its engine: ahead in forward gear or where her data has no gear, astern in reverse, and
  // not at all in neutral or with its gear at fault. The hand it is made with says which way ahead is
  const drive = (part: string, d: Driven & { propeller: PropellerSpec }, hubs: Vec3[]) => {
    const thing = thingOf(d);
    const turns = thing ? number(`${thing}.revolutions`) : null;
    if (turns === null) return;
    const gearbox = data.read(`${thing}.transmission.gear`);
    const way = gearbox === "Reverse" ? -1 : gearbox === "Forward" || gearbox === null ? 1 : 0;
    const rate = way * Math.min(DRAWN.most, Math.abs(turns) / DRAWN.slower);
    hands(hubs, d.propeller).forEach((hand, k) => (out[`${part}.${k}`] = (hand === "left" ? -rate : rate) || 0));
  };
  // what steers her and is no rudder: its own angle where her data has it, else her rudder angle inside its range
  const steer = (group: "pods" | "legs" | "jets", i: number, d: Driven) => {
    const thing = thingOf(d);
    const angle = (thing ? number(`${thing}.drive.thrustAngle`) : null) ?? (helm === null ? null : within(helm, rad(STEERS[group])));
    if (angle !== null) out[`${group}.${i}`] = angle;
  };
  (gear.shafts ?? []).forEach((s, i) => drive(`shafts.${i}`, s, [s.hub]));
  (gear.pods ?? []).forEach((p, i) => {
    const b = shells[p.hull ?? 0]?.open.body;
    if (!b || !bottomPoint(b, p.x, p.off)) return;
    steer("pods", i, p);
    drive(`pods.${i}`, p, podHubs(b, p));
  });
  (gear.legs ?? []).forEach((l, i) => {
    steer("legs", i, l);
    drive(`legs.${i}`, l, legHubs(l));
  });
  (gear.saildrives ?? []).forEach((s, i) => {
    const b = shells[s.hull ?? 0]?.open.body;
    const hub = b && saildriveHub(b, s);
    if (hub) drive(`saildrives.${i}`, s, [hub]);
  });
  (gear.jets ?? []).forEach((j, i) => steer("jets", i, j));
  if (helm !== null) (gear.rudders ?? []).forEach((r, i) => (out[`rudders.${i}`] = helm + rad(r.incidence ?? 0)));
  // a fin with no travel is fixed. One with travel is turned against her roll: as she lists to starboard, the leading
  // edge of a fin on that side lifts and that of one on her port side drops, which is the same turn about each one's span
  const roll = number("navigation.attitude.roll");
  if (roll !== null)
    (gear.fins ?? []).forEach((f, i) => {
      if (f.travel) out[`fins.${i}`] = within(roll, rad(Math.abs(f.travel))) - rad(f.incidence ?? 0);
    });
  for (const [i, thing] of thrusterThings(spec, data)) {
    const runs = data.read(thing);
    if (runs !== null) out[`thrusters.${i}`] = runs === true ? 1 : 0;
  }
  return out;
}
