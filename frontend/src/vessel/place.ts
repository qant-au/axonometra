// Axonometra: a boat's own data read into her plan (the editor's "Read Her Data", gear-fields.ts): what her data
// says she carries (wizard/details.ts, filled by a host from her data server) becomes items of the marine library on
// her plan's levels, each linked to the thing of her data it is. Nothing here asks her data server anything.
//
// How much a tank holds. Signal K gives a capacity in cubic metres (specification, schemas/groups/tanks.json), and a
// value's metadata may name its unit. A unit that is named is believed: the litre is a thousandth of a cubic metre;
// the US gallon is 231 cubic inches, 3.785411784 L (NIST Handbook 44, 2026, Appendix C, the table of liquid volume
// measure); the imperial gallon is 4.54609 cubic decimetres (the United Kingdom's Weights and Measures Act 1985,
// schedule 1, as legislation.gov.uk has it). A gallon that does not say which is read as the
// one that is asked for, the US gallon unless the other is chosen: which it is, is its owner's to say. A capacity with
// no unit that is larger than all the water her hull displaces cannot be cubic metres, since the tank alone, full,
// would weigh more than she does: it is read as litres. That last is the planner's own reading.

//
// Which item of the library a thing of hers is. A tank is the library's tank for what it holds, resized to hold what
// her data says; the library has none for a live well, a bait well, lubricating oil, gas or ballast, and those are
// left off. An engine, a generator and a battery are the library's nearest to the figure her data states, and with no
// figure the smallest of the kind. Signal K has no path for an engine's or a generator's rated power
// (schemas/groups/propulsion.json), so from a Signal K server those are always the smallest; no figure is read out
// of a name or a description. An engine is an outboard only where her data says so.

import { bodyRange, halfAt, sheerAt } from "../hull/sections.ts";
import type { Floor, Furniture } from "../model.ts";
import type { EngineDetails, TankDetails, TankFluid, VesselDetails } from "../wizard/details.ts";
import { engineItem } from "../wizard/equipment.ts";
import { clash, designFloat, placer, vesselCheck, type Box, type Fix } from "./check.ts";
import { MARINE, RECORDS, TANK_SIZE, componentMass, recordOf, type ComponentKind } from "./components.ts";
import { enginesOf, gearWants, proposeAgain, type GearWants } from "./gear-fit.ts";
import { sideSaid } from "./keys.ts";
import { bindsOf, herSignals, proposeLinks, writeLinks, type Link, type States } from "./link.ts";
import { outboardRoom, vesselShells } from "./shell.ts";
import type { VesselSpec } from "./spec.ts";

export type Gallon = "us" | "imperial";

/** Cubic metres in a unit of volume, by the unit's name in lower case with no spaces or dots. */
const LITRE = 0.001;
const GALLON: Record<Gallon, number> = { us: 0.003785411784, imperial: 0.00454609 };

/**
 * How a tank's capacity was read: as cubic metres (`si`), from the unit its metadata names (`unit`), as litres because
 * it is too large for cubic metres (`litres`), as a gallon that does not say which (`gallon`); not at all because its
 * unit is none of these (`unknown`), or because her data gives none (`none`).
 */
export interface Capacity {
  /** Cubic metres; null where it was not read. */
  volume: number | null;
  read: "si" | "unit" | "litres" | "gallon" | "unknown" | "none";
}

/**
 * What a tank of her data holds (m³), for a boat whose hull displaces `displaced` cubic metres, with a gallon of no
 * stated kind read as `gallon`.
 */
export function tankVolume(tank: Pick<TankDetails, "capacity" | "units">, displaced: number, gallon: Gallon = "us"): Capacity {
  const { capacity } = tank;
  if (capacity === undefined || !(capacity > 0)) return { volume: null, read: "none" };
  const unit = tank.units?.toLowerCase().replace(/[\s.()^]/g, "");
  if (!unit) return capacity > displaced ? { volume: capacity * LITRE, read: "litres" } : { volume: capacity, read: "si" };
  if (unit === "m3" || unit === "m³") return { volume: capacity, read: "si" };
  if (/^(l|dm3|dm³|lit(re|er)s?)$/.test(unit)) return { volume: capacity * LITRE, read: "unit" };
  const gal = /^(us|imp|imperial|uk)?(?:liq(?:uid)?)?gal(?:lon)?s?(us|imp|imperial|uk)?$/.exec(unit);
  if (!gal) return { volume: null, read: "unknown" };
  const which = gal[1] ?? gal[2];
  if (!which) return { volume: capacity * GALLON[gallon], read: "gallon" };
  return { volume: capacity * GALLON[which === "us" ? "us" : "imperial"], read: "unit" };
}

/**
 * What her data did not settle and how it was settled, each a line of the report. A tank's capacity as it was read
 * where that is not plainly cubic metres (`unit`, `litres`, `gallon`), or not read, so that the tank is the size the
 * library has it in (`unknown`, `none`). `fuel`: her data does not say what a fuel tank holds, so it holds petrol
 * where all her engines are outboards and diesel otherwise. `kind`: an engine of no stated kind stands in her.
 * `smallest`: no figure for it, so the smallest of its kind. `library`: the library has no such item, and it is left off.
 */
export type Note = "unit" | "litres" | "gallon" | "unknown" | "none" | "fuel" | "kind" | "smallest" | "library";

/** A thing of her data as an item of the library. */
export interface Chosen {
  /** Its path in her data, and what her data calls it. */
  thing: string;
  name?: string;
  kind: "tank" | "engine" | "generator" | "battery";
  /** The library's item for it; null where the library has none. */
  item: string | null;
  /** A tank: what it holds (m³); null where that was not read. */
  volume?: number | null;
  notes: Note[];
}

/** The library's tank for what one of hers holds, but a fuel tank's, which is by its fuel. */
const TANKS: Partial<Record<TankFluid, string>> = { freshWater: "fresh_water_tank", wasteWater: "grey_water_tank", blackWater: "black_water_tank" };
const FUELS = ["diesel", "petrol"];

/** The fuel a tank of hers holds: what the tank says, else what all her engines that say burn; null where neither says. */
function fuelSaid(tank: TankDetails, engines: readonly EngineDetails[]): string | null {
  if (tank.type && FUELS.includes(tank.type)) return tank.type;
  const burnt = [...new Set(engines.flatMap((e) => (e.fuel && FUELS.includes(e.fuel) ? [e.fuel] : [])))];
  return burnt.length === 1 ? burnt[0] : null;
}

/** The library's items of a kind, the smallest first by a figure of theirs; of equals, in the library's order. */
const ranked = (kind: ComponentKind, figure: (id: string) => number): string[] =>
  Object.keys(RECORDS)
    .filter((id) => RECORDS[id].kind === kind)
    .sort((a, b) => figure(a) - figure(b));
/** Of items ranked so, the nearest to a figure, and of equals the first; with no figure the smallest. */
const nearest = (ids: readonly string[], figure: (id: string) => number, to: number | undefined): string => (to ? ids.reduce((best, id) => (Math.abs(figure(id) - to) < Math.abs(figure(best) - to) ? id : best)) : ids[0]);
/** A generator's output (kW): its class, which its id carries. */
const kw = (id: string) => Number(/_(\d+)kw$/.exec(id)?.[1]);
const energy = (id: string) => RECORDS[id].energy ?? 0;

/**
 * The library's item for each tank, engine, generator and battery her data has, in that order, for a boat on this
 * hull that displaces so many cubic metres.
 */
export function chooseItems(details: VesselDetails, spec: VesselSpec, displaced: number, gallon: Gallon = "us"): Chosen[] {
  const out: Chosen[] = [];
  for (const t of details.tanks) {
    const { volume, read } = tankVolume(t, displaced, gallon);
    const notes: Note[] = read === "si" ? [] : [read];
    let item = TANKS[t.fluid] ?? null;
    if (t.fluid === "fuel") {
      const fuel = fuelSaid(t, details.engines);
      if (!fuel) notes.push("fuel");
      item = `fuel_tank_${fuel ?? (details.engines.length && details.engines.every((e) => e.kind === "outboard") ? "petrol" : "diesel")}`;
    }
    out.push({ thing: t.path ?? `tanks.${t.id}`, name: t.name, kind: "tank", item, volume, notes: item ? notes : ["library"] });
  }
  for (const e of details.engines) out.push({ thing: e.path ?? `propulsion.${e.id}`, name: e.name, kind: "engine", item: engineItem(e, spec), notes: [...(e.kind ? [] : ["kind" as const]), ...(e.power ? [] : ["smallest" as const])] });
  const generators = ranked("generator", kw);
  for (const g of details.generators) out.push({ thing: g.path ?? `propulsion.${g.id}`, name: g.name, kind: "generator", item: nearest(generators, kw, g.power && g.power / 1000), notes: g.power ? [] : ["smallest"] });
  const batteries = ranked("battery", energy);
  for (const b of details.batteries) out.push({ thing: b.path ?? `electrical.batteries.${b.id}`, name: b.name, kind: "battery", item: nearest(batteries, energy, b.capacity), notes: b.capacity ? [] : ["smallest"] });
  return out;
}

// ——— a place for each ———
//
// Where what is added goes, each where the placement check (check.ts) has nothing to say of it, by the check's own
// rules. An outboard hangs on her transom's mounts, which are shared out again among all she then has. An inboard
// stands where the first-run wizard beds one (wizard/equipment.ts): on her bilge level a quarter of her length from
// her stern, abreast, on her bottom; or the nearest place to that which stands. A tank stands on her bilge level, as
// low as her bottom lets it and wholly under her sole, a tank whose key says port or starboard wholly on that side.
// Her tanks are kept about her centre of buoyancy, since what is in a tank comes and goes and the rest of her load
// does not: the largest first, each to the side of that centre that brings their weight, full, back towards it, and
// no further from it than it must go. Two tanks of one kind and one size, the one's key saying port and the other's
// starboard, are a pair: the first goes as near its hull's centre line as it stands, where the weight of both is
// best, and the second abreast it, its mirror in her centre line, or where it stands if not there. A tank's box
// holds what her data says and
// is never made smaller to fit: it is tried flatter, taller and narrower at that volume, and one that stands nowhere
// is left off and named. A generator and a battery stand clear of all those, as near her engines as they stand, under
// her sole or else on it. The order of all this, and the shapes a tank is tried in, are the planner's own.

type Size = [number, number, number];

/** How finely places are tried: along her length, and to each side of a hull's centre line. */
const ALONG = 48;
const ACROSS = 6;
const mm = (v: number) => Math.round(v * 1000) / 1000;

/** The id of the item added for a thing of her data: by it, the thing is known to be on her plan when it is read again. */
export const itemFor = (thing: string): string => `furniture_sk_${thing.replace(/[^A-Za-z0-9]+/g, "_")}`;

/**
 * The boxes a tank of this volume is tried in (m): the library's own proportions first, then flatter and taller, each
 * also narrower and longer. Every one holds the volume, to within its height's last tenth of a millimetre.
 */
export function tankShapes(volume: number): Size[] {
  const k = Math.cbrt(volume / (TANK_SIZE[0] * TANK_SIZE[1] * TANK_SIZE[2]));
  return [1, 0.7, 1.5, 0.5, 2].flatMap((tall) =>
    [1, 1.5, 2].map((long): Size => {
      const [w, d] = [mm((k * TANK_SIZE[0] * long) / Math.sqrt(tall)), mm((k * TANK_SIZE[1]) / long / Math.sqrt(tall))];
      return [w, d, Math.round((volume / (w * d)) * 1e4) / 1e4];
    }),
  );
}

interface Spot {
  x: number;
  z: number;
  /** The hull it is in, and which side of that hull's centre line: -1 to port, 1 to starboard, 0 on it. */
  hull: number;
  side: number;
}

export interface Placing {
  /** What is added: the thing of her data, the level it stands on, and the item. */
  added: { thing: string; floor: string; item: Furniture }[];
  /** Outboards on her plan that move along her transom to share it with those added. */
  moved: { floor: string; item: string; fix: Fix }[];
  /** What has no place on her. */
  left: Chosen[];
  /** How many outboards her transom is then cut for; absent where no outboard is added. */
  outboards?: number;
}

/**
 * A place on her plan for each chosen thing, none of which is on it yet. Nothing of the plan is changed: what is to
 * be added and moved is the answer.
 */
export function placeItems(building: unknown, spec: VesselSpec, chosen: readonly Chosen[]): Placing {
  const floors = (building as { floors?: Floor[] } | null)?.floors ?? [];
  const out: Placing = { added: [], moved: [], left: [] };
  if (!floors.length) return { ...out, left: [...chosen] };
  const low = [...floors].sort((a, b) => a.elevation - b.elevation);
  const bilge = floors.find((f) => f.id === "deck_bilge") ?? low[0];
  const sole = floors.find((f) => f.id === "deck_sole") ?? low[1] ?? bilge;
  const shells = vesselShells(spec);
  const record = (c: Chosen) => RECORDS[c.item!];
  const make = (c: Chosen, [w, d, h]: Size, at: Partial<Furniture>): Furniture => ({ id: itemFor(c.thing), type: MARINE + c.item, x: 0, z: 0, rotation: 0, w, d, h, variant: null, ...(c.name ? { name: c.name } : {}), ...at });

  // her outboards first: those added wait astern of her, in the order of their sides, and the check hangs each on
  // its mount with those she has
  const hangs = chosen.filter((c) => record(c).mount === "transom");
  let stage = floors;
  let hung = spec;
  if (hangs.length) {
    const onPlan = floors.reduce((n, f) => n + f.furniture.filter((it) => recordOf(it.type)?.mount === "transom").length, 0);
    out.outboards = Math.min(onPlan + hangs.length, outboardRoom(spec));
    hung = { ...spec, outboards: out.outboards };
    const [aft] = bodyRange(shells[0].open.inner);
    const waiting = hangs.map((c, i) => make(c, record(c).size!, { x: aft - 10, z: sideSaid(c.thing) * 100 + i * 0.01 }));
    const trial = floors.map((f) => (f === sole ? { ...f, furniture: [...f.furniture, ...waiting] } : f));
    const fixes = new Map(vesselCheck({ floors: trial }, hung).flatMap((f) => (f.problem === "mount" ? [[f.item, f] as const] : [])));
    waiting.forEach((item, i) => {
      const fix = fixes.get(item.id)?.fix;
      if (fix) out.added.push({ thing: hangs[i].thing, floor: sole.id, item: { ...item, ...fix } });
      else out.left.push(hangs[i]);
    });
    for (const [id, f] of fixes) if (f.fix && !waiting.some((w) => w.id === id)) out.moved.push({ floor: f.floor, item: id, fix: f.fix });
    stage = floors.map((f) => ({
      ...f,
      furniture: [...f.furniture.map((it) => ({ ...it, ...out.moved.find((m) => m.item === it.id)?.fix })), ...out.added.filter((a) => a.floor === f.id).map((a) => a.item)],
    }));
  }

  // the places that are tried: a grid over each hull, and what a search adds of its own
  const grid: Spot[] = shells.flatMap((shell, hull) => {
    const [aft, fore] = bodyRange(shell.open.inner);
    const xs = Array.from({ length: ALONG + 1 }, (_, i) => aft + ((fore - aft) * i) / ALONG);
    const half = Math.max(...xs.map((x) => halfAt(shell.open.inner, x, sheerAt(shell.open.inner, x) ?? 0) ?? 0));
    return xs.flatMap((x) => Array.from({ length: 2 * ACROSS + 1 }, (_, j): Spot => ({ x: mm(x), z: mm(shell.center + ((j - ACROSS) * half) / ACROSS), hull, side: Math.sign(j - ACROSS) })));
  });
  const at = placer({ floors: stage }, hung);
  // the check holds two things apart only where their heights meet. Here nothing is put over or under another thing
  // of its level: each is held against the others as if all reached from her bottom to her deck
  const column = (item: Pick<Furniture, "x" | "z" | "w" | "d" | "rotation">): Box => ({ x: item.x, z: item.z, w: item.w, d: item.d, rotation: item.rotation, y: 0, h: 1 });
  const columns = new Map(stage.map((f) => [f.id, f.furniture.filter((it) => recordOf(it.type)).map(column)]));
  /**
   * The first place a thing stands, of its sizes in order and on these levels in order: of the grid's places and
   * `more`, the one that costs least. A thing whose key says a side is tried on that side only: in the hull on that
   * side of a boat with several, wholly to that side of the centre line of a boat with one.
   */
  const find = (c: Chosen, sizes: readonly Size[], levels: Floor[], cost: (spot: Spot, size: Size) => number, more: Spot[] = []): { floor: Floor; item: Furniture } | null => {
    const said = sideSaid(c.thing);
    for (const floor of levels)
      for (const size of sizes) {
        // on a boat with one hull, also hard against her centre line on its side: a pair then stands side by side
        const inner = said && shells.length === 1 ? grid.filter((s) => !s.side).map((s): Spot => ({ ...s, z: mm(s.z + (said * Math.ceil(size[1] * 500)) / 1000), side: said })) : [];
        const spots = [...more, ...inner, ...grid]
          .filter((s) => !said || (shells.length > 1 ? Math.sign(shells[s.hull].center) === said : s.side === said && Math.abs(s.z - shells[0].center) >= size[1] / 2 - 1e-9))
          .map((s) => ({ s, cost: cost(s, size) }))
          .sort((a, b) => a.cost - b.cost);
        for (const { s } of spots) {
          const item = make(c, size, { x: s.x, z: s.z });
          if (columns.get(floor.id)!.some((other) => clash(column(item), other))) continue;
          const lift = at.lift(floor, item);
          if (lift === null) continue;
          // the check lets a thing stand on her bottom wherever that is inside her, which forward and aft of her sole
          // is above it. Here, what is put under her sole stays under it, but that an engine or a generator on its
          // bed may stand up through it; and on any other level a thing stands on the level itself
          if (floor === bilge && bilge !== sole ? lift + (record(c).mount === "bed" ? 0 : size[2]) > floor.height + (record(c).mount === "bed" ? -1e-9 : 1e-9) : lift > 0) continue;
          if (lift) item.mount_y = lift;
          at.add(floor, item);
          columns.get(floor.id)!.push(column(item));
          return { floor, item };
        }
      }
    return null;
  };
  const land = (c: Chosen, found: { floor: Floor; item: Furniture } | null) => {
    if (found) out.added.push({ thing: c.thing, floor: found.floor.id, item: found.item });
    else out.left.push(c);
    return found;
  };
  const near = (x: number, z: number) => (s: Spot) => Math.hypot(s.x - x, s.z - z);

  // her inboards, shared out over her hulls and abreast, where the wizard beds them
  const inboards = chosen.filter((c) => c.kind === "engine" && record(c).mount === "bed");
  shells.forEach((shell, hull) => {
    const mine = inboards.filter((_, i) => i % shells.length === hull);
    const [aft, fore] = bodyRange(shell.open.inner);
    const x = mm(aft + 0.25 * (fore - aft));
    mine.forEach((c, i) => {
      const size = record(c).size!;
      const z = mm(shell.center + (i - (mine.length - 1) / 2) * 2 * size[1]);
      land(c, find(c, [size], [bilge], near(x, z), [{ x, z, hull, side: Math.sign(z - shell.center) }]));
    });
  });

  // her tanks, the largest first, each where it leaves their weight nearest her centre of buoyancy
  const { lcb, lwl, bwl } = designFloat(spec, shells);
  let [alongHer, acrossHer] = [0, 0];
  const weigh = (item: Furniture) => {
    const mass = componentMass(item) ?? 0;
    alongHer += mass * (item.x - lcb);
    acrossHer += mass * item.z;
  };
  for (const f of stage) for (const it of f.furniture) if (recordOf(it.type)?.kind === "tank") weigh(it);
  const volume = (c: Chosen) => c.volume ?? TANK_SIZE[0] * TANK_SIZE[1] * TANK_SIZE[2];
  const tanks = chosen.filter((c) => c.kind === "tank").sort((a, b) => volume(b) - volume(a));
  // a pair: two tanks of one kind and one size, the one's key saying port and the other's starboard
  const mate = new Map<Chosen, Chosen>();
  for (const c of tanks) {
    const other = mate.has(c) ? undefined : tanks.find((o) => !mate.has(o) && o.item === c.item && volume(o) === volume(c) && sideSaid(o.thing) * sideSaid(c.thing) < 0);
    if (other) mate.set(c, other).set(other, c);
  }
  const stood = new Map<Chosen, Furniture>();
  for (const c of tanks) {
    const said = sideSaid(c.thing);
    // the second of a pair stands abreast the first, its mirror in her centre line, where that stands; the first
    // is placed for the weight of both
    const first = stood.get(mate.get(c)!);
    const pair = mate.has(c) && !first ? 2 : 1;
    const hull = shells.length > 1 ? shells.findIndex((shell) => Math.sign(shell.center) === said) : 0;
    const mirror: Spot[] = first ? [{ x: first.x, z: mm(-first.z), hull, side: shells.length > 1 ? Math.sign(-first.z - shells[hull].center) : said }] : [];
    const shapes = tankShapes(volume(c));
    const found = land(
      c,
      find(
        c,
        first ? [[first.w, first.d, first.h!], ...shapes] : shapes,
        [bilge],
        (s, [w, d, h]) => {
          if (s === mirror[0] && w === first?.w && d === first.d) return -1;
          const mass = pair * (componentMass({ type: MARINE + c.item, w, d, h }) ?? 0);
          // how far off balance it leaves them and how far from her centre of buoyancy it is, which together are least
          // on the side that brings their weight back and no further out than brings it back; of equals the nearest
          const [dx, dz] = [mass * (s.x - lcb), mass * s.z];
          const along = (Math.abs(alongHer + dx) + Math.abs(dx)) / lwl;
          // one of a pair is balanced by the other: it goes as near its own hull's centre line as it stands
          const across = (said ? mass * Math.abs(s.z - (shells.length > 1 ? shells[s.hull].center : 0)) : Math.abs(acrossHer + dz) + Math.abs(dz)) / bwl;
          return along + across + 1e-6 * (Math.abs(dx) / lwl + Math.abs(dz) / bwl);
        },
        mirror,
      ),
    );
    if (!found) continue;
    weigh(found.item);
    stood.set(c, found.item);
  }

  // generators and batteries, as near her engines as they stand: under her sole, else on it
  const engines = [...stage.flatMap((f) => f.furniture), ...out.added.map((a) => a.item)].filter((it) => recordOf(it.type)?.kind === "engine" && recordOf(it.type)?.mount === "bed");
  const machinery = engines.length ? engines.reduce((sum, it) => sum + it.x, 0) / engines.length : lcb;
  for (const c of chosen.filter((c) => c.kind === "generator" || c.kind === "battery")) land(c, find(c, [record(c).size!], [bilge, sole], near(machinery, shells[0].center)));
  return out;
}

// ——— the reading ———
//
// "Read Her Data" as one answer, before anything changes: each thing of hers as the library's item, which of them
// are on her plan already, where the rest go, the links her data has for what is on her plan, and her recipe as it
// is then. A thing is on her plan already where an item is linked to it, by a link made or by the one her data would
// give it (link.ts), or where a reading before this one added it, which its item's id says. So a second reading adds
// nothing the first did. Her gear is asked for what her data has and she has not: a thruster at her bow, or at her
// bow and her stern, and a pair of stabiliser fins, or two pairs where her data has four. It is never asked for
// less than it has. A thruster at her stern alone, a gyro, a stabiliser that does not say what it is, and thrusters
// and fins on a boat with more than one hull are no part of what her gear is proposed with (gear-fit.ts): they are
// named and not drawn. Her hull is not changed to her data's measures, and her name is not written.

export interface Reading {
  /** What her data says of her, as it was read. */
  details: VesselDetails;
  /** Each tank, engine, generator and battery of hers as the library's item. */
  chosen: Chosen[];
  /** Those on her plan already, each with its item and the level it is on. */
  here: { thing: string; floor: string; item: string }[];
  /** What is added, each item with its links, and moved; and what is left off, for want of an item or of a place. */
  placing: Placing;
  /** The links her data has for the items on her plan. */
  links: Link[];
  /** What her gear is asked for from her data, where she has less. */
  wants: Pick<GearWants, "thrusters" | "fins">;
  /** Her thrusters and stabilisers that are not drawn, by their paths. */
  skipped: string[];
  /** Her recipe once this is applied: her outboards counted and her gear proposed again. */
  vessel: VesselSpec;
  /** Whether applying it changes her plan at all. */
  changes: boolean;
}

/** Add to a plan what a placing adds, and move what it moves. An item that is there already is not added again. */
function land(plan: unknown, placing: Placing): void {
  for (const f of (plan as { floors?: Floor[] } | null)?.floors ?? []) {
    for (const it of f.furniture) Object.assign(it, placing.moved.find((m) => m.item === it.id)?.fix);
    const there = new Set(f.furniture.map((it) => it.id));
    f.furniture.push(...placing.added.filter((a) => a.floor === f.id && !there.has(a.item.id)).map((a) => structuredClone(a.item)));
  }
}

/**
 * What reading her data would do to her plan, with nothing changed: for a boat's details (wizard/details.ts) and her
 * data's signals as the host has them, a gallon of no stated kind read as `gallon`.
 */
export function readHerData(building: unknown, spec: VesselSpec, details: VesselDetails, states: States, gallon: Gallon = "us"): Reading {
  const floors = (building as { floors?: Floor[] } | null)?.floors ?? [];
  const chosen = chooseItems(details, spec, designFloat(spec).volume, gallon);
  const { links, of } = proposeLinks(building, states);
  const linked = new Map(Object.entries(of).map(([item, thing]) => [thing, item]));
  const level = new Map(floors.flatMap((f) => f.furniture.map((it) => [it.id, f.id] as const)));
  const here: Reading["here"] = [];
  const absent: Chosen[] = [];
  for (const c of chosen) {
    const item = linked.get(c.thing) ?? (level.has(itemFor(c.thing)) ? itemFor(c.thing) : undefined);
    if (item) here.push({ thing: c.thing, floor: level.get(item)!, item });
    else absent.push(c);
  }
  const placing = placeItems(building, spec, absent.filter((c) => c.item));
  placing.left.unshift(...absent.filter((c) => !c.item));
  const { signal } = herSignals(states);
  for (const a of placing.added) {
    const binds = bindsOf(recordOf(a.item.type)!, a.thing, signal);
    if (Object.keys(binds).length) a.item.binds = binds;
  }

  const mono = vesselShells(spec).length === 1;
  const has = gearWants(spec.gear);
  const wants: Reading["wants"] = {};
  const path = (s: { id: string; path?: string }) => s.path ?? s.id;
  const bow = details.thrusters.filter((t) => t.at !== "stern");
  const skipped = mono && bow.length ? [] : details.thrusters.map(path);
  if (mono && bow.length) {
    const asked = bow.length > 1 || bow.length < details.thrusters.length ? "both" : "bow";
    if (has.thrusters !== "both" && has.thrusters !== asked) wants.thrusters = asked;
  }
  const fins = details.stabilisers.filter((s) => s.kind === "fins");
  skipped.push(...details.stabilisers.filter((s) => !mono || s.kind !== "fins").map(path));
  if (mono && fins.length && (has.fins ?? 0) < (fins.length < 4 ? 2 : 4)) wants.fins = fins.length < 4 ? 2 : 4;

  const after = { floors: structuredClone(floors) };
  land(after, placing);
  const hung = placing.outboards === undefined ? spec : { ...spec, outboards: placing.outboards };
  const propose = () => proposeAgain(hung, enginesOf(after), wants);
  // a thruster or a fin the gear check finds fault with is left off what is proposed (gear-fit.ts). What her hull
  // has no place for is not asked of her gear, or it would be asked again at every reading: it is named instead
  let gear = wants.thrusters || wants.fins ? propose() : undefined;
  if (gear) {
    const got = gearWants(gear);
    const count = (t?: "bow" | "both") => (t === "both" ? 2 : t ? 1 : 0);
    const [tunnels, had] = [Math.max(count(got.thrusters), count(has.thrusters)), count(has.thrusters)];
    if (wants.thrusters && tunnels < count(wants.thrusters)) {
      skipped.push(...[...bow, ...details.thrusters.filter((t) => t.at === "stern")].slice(tunnels).map(path));
      if (tunnels > had) wants.thrusters = "bow";
      else delete wants.thrusters;
      gear = undefined;
    }
    const fitted = Math.max(got.fins ?? 0, has.fins ?? 0);
    if (wants.fins && fitted < wants.fins) {
      skipped.push(...fins.slice(fitted).map(path));
      if (fitted > (has.fins ?? 0)) wants.fins = 2;
      else delete wants.fins;
      gear = undefined;
    }
  }
  const changes = placing.added.length + placing.moved.length + links.length + Object.keys(wants).length > 0;
  return { details, chosen, here, placing, links, wants, skipped, vessel: changes ? { ...hung, gear: gear ?? propose() } : spec, changes };
}

/** Make a reading's changes to a plan (one change of the plan, made on the editor's copy of it). */
export function applyReading(plan: unknown, reading: Reading): void {
  writeLinks(plan, reading.links);
  land(plan, reading.placing);
  (plan as { vessel: VesselSpec }).vessel = structuredClone(reading.vessel);
}
