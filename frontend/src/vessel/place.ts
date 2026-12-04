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

import type { TankDetails } from "../wizard/details.ts";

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
