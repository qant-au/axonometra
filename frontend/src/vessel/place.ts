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

import type { EngineDetails, TankDetails, TankFluid, VesselDetails } from "../wizard/details.ts";
import { engineItem } from "../wizard/equipment.ts";
import { RECORDS, type ComponentKind } from "./components.ts";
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
