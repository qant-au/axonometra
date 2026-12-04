// Axonometra: what a boat's own data says of her, beyond her readings: her name and measures, and the tanks, engines,
// generators, battery banks, thrusters, stabilisers and named spaces it has. The editor reads this into her plan
// (vessel/place.ts), each thing with the path it came from.
//
// What is read, by its Signal K path (specification, schemas/groups/design.json, tanks.json, propulsion.json,
// electrical.json and environment.json, schema 1.8):
// - her name and MMSI at her root; design.length (overall, else hull, else waterline), design.beam, design.draft
//   (maximum, else current, else minimum), design.airHeight and design.displacement (kg);
// - tanks.<group>.<id>: the group is what it holds, .capacity its size (m3), .type says more ("diesel", "petrol");
// - propulsion.<id>: .drive.type says how it drives her ("saildrive", "shaft", "outboard", "jet", "pod", "other"),
//   .fuel.type what it burns. Signal K has no path for an engine's rated power;
// - electrical.batteries.<id>: .capacity.nominal is its size (J);
// - environment.inside.<id>: a space her data has readings for.
// Signal K gives a generator no group of its own, a thruster none either, and stabilisers no path at all, so those
// are told by the words of their keys (vessel/keys.ts): the planner's own reading. A stabiliser is whatever of hers
// has a key that says so, wherever her data keeps it. No figure is read out of a description or any other free text.

import { endSaid, propulsionKind, stabiliserSaid } from "../vessel/keys.ts";
import type { VesselState } from "../vessel/state.ts";
import { noDetails, type EngineDetails, type Sourced, type StabiliserDetails, type TankFluid, type VesselDetails } from "../wizard/details.ts";

/** The tank groups Signal K has (schemas/groups/tanks.json). */
const FLUIDS: readonly TankFluid[] = ["fuel", "freshWater", "wasteWater", "blackWater", "liveWell", "baitWell", "lubrication", "gas", "ballast"];
/** How Signal K says an inboard drives her (propulsion.json, drive.type), for the ones a plan can draw. */
const DRIVES: readonly NonNullable<EngineDetails["drive"]>[] = ["shaft", "saildrive", "jet", "pod"];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const number = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const text = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);
const defined = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** What a boat's data says of her. A fact of hers is read whether or not its reading is current: her length does not go stale. */
export function detailsFrom(state: VesselState): VesselDetails {
  const value = (path: string): unknown => state.get(path)?.value;
  /** The first of an object's parts that is a number: design.length is { overall, hull, waterline }. */
  const part = (path: string, ...keys: string[]): number | undefined => {
    const v = value(path);
    if (!isObject(v)) return number(v);
    return keys.map((k) => number(v[k])).find((n) => n !== undefined);
  };
  /** The things her data has under a group, by the paths that have a value: "tanks.fuel.port" under "tanks.fuel". */
  const things = (group: string): string[] => {
    const depth = group.split(".").length;
    return [...new Set(state.paths(`${group}.*`).flatMap((p) => (p.split(".").length > depth + 1 ? [p.split(".").slice(0, depth + 1).join(".")] : [])))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  };
  const key = (thing: string): string => thing.slice(thing.lastIndexOf(".") + 1);
  const sourced = (thing: string, named: string): Sourced => defined({ path: thing, name: text(state.meta(thing)?.displayName) ?? text(value(`${thing}.${named}`)) });

  const out: VesselDetails = defined({
    ...noDetails(),
    name: text(value("name")),
    mmsi: text(value("mmsi")),
    length: part("design.length", "overall", "hull", "waterline"),
    beam: part("design.beam"),
    draft: part("design.draft", "maximum", "current", "minimum"),
    airHeight: part("design.airHeight"),
    displacement: part("design.displacement"),
  });

  for (const fluid of FLUIDS)
    for (const thing of things(`tanks.${fluid}`)) {
      const capacity = state.get(`${thing}.capacity`);
      out.tanks.push(defined({ id: `${fluid}.${key(thing)}`, fluid, ...sourced(thing, "name"), type: text(value(`${thing}.type`)), capacity: number(capacity?.value), units: text(capacity?.units) }));
    }

  for (const thing of things("propulsion")) {
    const id = key(thing);
    const kind = propulsionKind(thing);
    if (kind === "generator") out.generators.push({ id, ...sourced(thing, "label") });
    else if (kind === "thruster") out.thrusters.push(defined({ id, ...sourced(thing, "label"), at: endSaid(thing) > 0 ? ("bow" as const) : endSaid(thing) < 0 ? ("stern" as const) : undefined }));
    else if (kind === "engine") {
      const drive = text(value(`${thing}.drive.type`));
      const inboard = DRIVES.find((d) => d === drive);
      out.engines.push(defined({ id, ...sourced(thing, "label"), kind: drive === "outboard" ? ("outboard" as const) : inboard ? ("inboard" as const) : undefined, drive: inboard, fuel: text(value(`${thing}.fuel.type`)) }));
    }
  }

  for (const thing of things("electrical.batteries")) out.batteries.push(defined({ id: key(thing), ...sourced(thing, "name"), capacity: number(value(`${thing}.capacity.nominal`)) }));

  for (const thing of things("environment.inside")) out.zones.push({ id: key(thing), ...sourced(thing, "name") });

  // a stabiliser has no path of its own: it is the first key of a path that says so. The last part of a path is
  // a reading and no thing of hers
  const found = new Map<string, StabiliserDetails>();
  for (const path of state.paths()) {
    const parts = path.split(".");
    const i = parts.slice(0, -1).findIndex((key) => stabiliserSaid(key));
    if (i < 0) continue;
    const thing = parts.slice(0, i + 1).join(".");
    if (!found.has(thing)) found.set(thing, defined({ id: parts[i], ...sourced(thing, "name"), ...stabiliserSaid(parts[i]) }));
  }
  out.stabilisers.push(...[...found.values()].sort((a, b) => a.path!.localeCompare(b.path!, "en", { numeric: true })));
  return out;
}
