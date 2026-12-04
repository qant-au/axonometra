// Axonometra: what is known about a boat before there is a plan of her, or beside one: her measures and what she
// carries. The first-run wizard fills in the measures and the engines from its page of basics (flow.ts); a boat's own
// data server gives the rest (host/vessel-details.ts), which the editor reads into her plan (vessel/place.ts).
// Measures in SI units, as a boat's data server gives them: metres, cubic metres, kilograms, watts, joules.

/** What a tank holds: the groups a boat's data server keeps its tanks under. */
export type TankFluid = "fuel" | "freshWater" | "wasteWater" | "blackWater" | "liveWell" | "baitWell" | "lubrication" | "gas" | "ballast";

/** Where a thing of hers is at its source, and what the source calls it. */
export interface Sourced {
  /** Its path at its source: "tanks.fuel.port", "propulsion.starboard". Absent where it came from no data server. */
  path?: string;
  name?: string;
}

export interface TankDetails extends Sourced {
  /** The tank's key at its source, e.g. "fuel.main" (unique among the tanks). */
  id: string;
  fluid: TankFluid;
  /** What it holds, where its source says more than its group does: "diesel" or "petrol" for a fuel tank. */
  type?: string;
  /** Capacity: cubic metres, unless `units` says otherwise. */
  capacity?: number;
  /** The unit its source gives the capacity in, where it names one. */
  units?: string;
}

export interface EngineDetails extends Sourced {
  /** The engine's key at its source, e.g. "port" (unique among the engines). */
  id: string;
  kind?: "outboard" | "inboard" | "sterndrive";
  /** How an inboard drives her, where its source says. */
  drive?: "shaft" | "saildrive" | "jet" | "pod";
  /** What it burns, where its source says: "diesel", "petrol". */
  fuel?: string;
  /** Rated power (W). */
  power?: number;
}

export interface GeneratorDetails extends Sourced {
  id: string;
  /** Rated output (W). */
  power?: number;
}

export interface BatteryDetails extends Sourced {
  /** The battery's key at its source, e.g. "house" (unique among the batteries). */
  id: string;
  /** Nominal capacity (J). */
  capacity?: number;
}

export interface ThrusterDetails extends Sourced {
  id: string;
  /** Which end of her it is at, where its key says. */
  at?: "bow" | "stern";
}

export interface StabiliserDetails extends Sourced {
  id: string;
  /** Fins or a gyro, where its key says. */
  kind?: "fins" | "gyro";
}

/** A named space inside her that her data has readings for. */
export interface ZoneDetails extends Sourced {
  id: string;
}

export interface VesselDetails {
  name?: string;
  mmsi?: string;
  /** Length overall (m). */
  length?: number;
  /** Greatest beam (m). */
  beam?: number;
  /** Greatest draft (m). */
  draft?: number;
  /** Height of the highest point above the waterline (m). */
  airHeight?: number;
  /** What she displaces (kg). */
  displacement?: number;
  tanks: TankDetails[];
  engines: EngineDetails[];
  generators: GeneratorDetails[];
  batteries: BatteryDetails[];
  thrusters: ThrusterDetails[];
  stabilisers: StabiliserDetails[];
  zones: ZoneDetails[];
}

export function noDetails(): VesselDetails {
  return { tanks: [], engines: [], generators: [], batteries: [], thrusters: [], stabilisers: [], zones: [] };
}

/**
 * Made-up readings for an open alloy boat with twin outboards, for the tests: no real boat's name or number.
 */
export const EXAMPLE_DETAILS: VesselDetails = {
  ...noDetails(),
  name: "Example",
  mmsi: "000000000",
  length: 6.5,
  beam: 2.45,
  draft: 0.36,
  airHeight: 2.2,
  tanks: [{ id: "fuel.main", fluid: "fuel", capacity: 0.2 }],
  engines: [
    { id: "port", kind: "outboard", power: 110000 },
    { id: "starboard", kind: "outboard", power: 110000 },
  ],
  // 100 Ah at 12 V
  batteries: [{ id: "start", capacity: 4320000 }],
};
