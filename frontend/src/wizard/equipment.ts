// Axonometra: the equipment a boat's details become: her engines as items of the marine library (vessel/components.ts)
// on her plan's levels, for the editor to move later. Outboards hang on her transom's mounts and inboards are bedded on
// her bottom, each where the placement check (vessel/check.ts) has nothing to say. The first-run wizard asks only for
// the engines (flow.ts); tanks and batteries come with a boat's readings.

import { SHAFT } from "../hull/open.ts";
import { bodyRange } from "../hull/sections.ts";
import { centroid, type Building, type Furniture } from "../model.ts";
import { bedHeight, insideHull, onMount } from "../vessel/check.ts";
import { MARINE, RECORDS } from "../vessel/components.ts";
import { vesselBuilding } from "../vessel/plan.ts";
import { outboardRoom, vesselMounts, vesselShells, type Shell } from "../vessel/shell.ts";
import type { VesselSpec } from "../vessel/spec.ts";
import type { EngineDetails, VesselDetails } from "./details.ts";

export interface ProposedItem {
  /** Unique in the proposal: where it came from and its key there. */
  key: string;
  include: boolean;
  /** The library's item for it: its id in the marine pack. */
  item: string;
}

type Size = [number, number, number];

const mm = (v: number) => Math.round(v * 1000) / 1000;
/** An engine's power (kW): its class, which its id carries. */
const power = (id: string) => Number(/_(\d+)kw$/.exec(id)?.[1]);
/** The shaft a mounting height is nearest. */
const shaft = (height: number) => Object.values(SHAFT).reduce((best, s) => (Math.abs(s - height) < Math.abs(best - height) ? s : best));

/**
 * The library's engine for one of hers: of the power she gives, the nearest. Where she gives none it is the smallest
 * of its kind, and of the outboards the smallest on the shaft her transom is cut for. An engine is an outboard only
 * where she says so: one of no stated kind stands in her.
 */
export function engineItem(e: EngineDetails, spec: VesselSpec): string {
  const outboard = e.kind === "outboard";
  const classes = Object.keys(RECORDS)
    .filter((id) => RECORDS[id].kind === "engine" && (RECORDS[id].mount === "transom") === outboard)
    .sort((a, b) => power(a) - power(b));
  // of equals the first, which is the smallest
  const nearest = (off: (id: string) => number) => classes.reduce((best, id) => (off(id) < off(best) ? id : best));
  if (e.power) return nearest((id) => Math.abs(power(id) - e.power! / 1000));
  return outboard ? nearest((id) => Math.abs(shaft(RECORDS[id].transom!) - shaft(spec.open.transom.height))) : classes[0];
}

/** The proposal for a boat on this hull: the library's item for each of her engines. */
export function proposeEquipment(details: VesselDetails, spec: VesselSpec): ProposedItem[] {
  return details.engines.map((e) => ({ key: `engine:${e.id}`, include: true, item: engineItem(e, spec) }));
}

/**
 * How far above its level a box stands when it is bedded on her bottom, to the millimetre above; null where it does
 * not stand inside her plating so.
 */
function bedLift(shell: Shell, elevation: number, x: number, z: number, [w, d, h]: Size): number | null {
  const box = { x, z, w, d, rotation: 0, y: elevation, h };
  const bed = bedHeight(shell, box);
  if (bed === null) return null;
  const lift = Math.max(0, Math.ceil((bed - elevation) * 1000 - 1e-6) / 1000);
  return insideHull(shell, { ...box, y: elevation + lift }) ? lift : null;
}

/**
 * Her plan with what the owner kept on it. Outboards hang on her transom's mounts, as many as it takes; any more stand
 * in the middle of her first room, where the editor puts a new item, for the owner to place. Inboards stand on her
 * bilge level a quarter of her length from her stern, shared out over her hulls and bedded on her bottom: abreast, a
 * breadth between them, and those that do not stand so in further rows forward, a length between the rows.
 */
export function equippedPlan(spec: VesselSpec, proposal: ProposedItem[]): Building & { vessel: VesselSpec } {
  const kept = proposal.filter((p) => p.include).map((p) => ({ ...p, record: RECORDS[p.item], size: RECORDS[p.item].size! }));
  const outboards = kept.filter((p) => p.record.mount === "transom");
  const hung = Math.min(outboards.length, outboardRoom(spec));
  const building = vesselBuilding({ ...spec, outboards: hung });
  const shells = vesselShells(building.vessel);
  const bilge = building.floors.find((f) => f.id === "deck_bilge")!;
  const sole = building.floors.find((f) => f.id === "deck_sole")!;
  const item = (p: (typeof kept)[number], at: Pick<Furniture, "x" | "z"> & Partial<Furniture>): Furniture => {
    const [w, d, h] = p.size;
    return { id: `furniture_${p.key.replace(/[^A-Za-z0-9]+/g, "_")}`, type: MARINE + p.item, rotation: 0, w, d, h, variant: null, ...at };
  };

  const mounts = vesselMounts(building.vessel, shells);
  const [cx, cz] = centroid(sole.rooms[0].points);
  outboards.forEach((p, i) => sole.furniture.push(item(p, i < hung ? onMount(mounts[i], p.record, p.size[0], p.size[2], sole.elevation) : { x: mm(cx), z: mm(cz) })));

  const inboards = kept.filter((p) => p.record.mount === "bed");
  shells.forEach((shell, k) => {
    let rest = inboards.filter((_, i) => i % shells.length === k);
    const [aft, fore] = bodyRange(shell.open.inner);
    const x0 = mm(aft + 0.25 * (fore - aft));
    for (let row = 0; rest.length; row++) {
      const [w, d] = rest[0].size;
      const x = mm(x0 + row * 2 * w);
      const abreast = (n: number) => rest.slice(0, n).map((p, i) => {
        const z = mm(shell.center + (i - (n - 1) / 2) * 2 * d);
        return { p, z, lift: bedLift(shell, bilge.elevation, x, z, p.size) };
      });
      // as many abreast as stand in this row
      let n = rest.length;
      while (n > 0 && abreast(n).some((b) => b.lift === null)) n--;
      if (n) for (const b of abreast(n)) bilge.furniture.push(item(b.p, { x, z: b.z, ...(b.lift ? { mount_y: b.lift } : {}) }));
      else if (x > fore) {
        // none stands anywhere forward of the first row: there they go, for the placement check to report
        for (const p of rest) bilge.furniture.push(item(p, { x: x0, z: shell.center }));
        break;
      }
      rest = rest.slice(n);
    }
  });
  return building;
}
