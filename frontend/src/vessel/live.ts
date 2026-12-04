// Axonometra: what the 3D view draws of a vessel plan's marine items from their readings, where a pack's own live
// parts cannot (viewer/vessel.ts draws it). A pack's part is solid, so what is in a tank could not be seen in one, and
// a part that fills draws a lost reading as empty: a tank is an open frame in the library, glazed and filled here while
// its level is read, and a battery's state of charge is a bar over it. A part that opens turns about its item's upright
// or its length, and an outboard tilts across hers: where its bracket seats is given here, for the view to turn it about.

import { slotEntity } from "../live-parts.ts";
import type { Floor } from "../model.ts";
import type { HassEntity } from "../types.ts";
import { boxOf, type Box } from "./check.ts";
import { FLUID_COLOR, SLOT, recordOf } from "./components.ts";

/** A box that fills with a reading's share, and is not drawn while there is no reading. */
export interface LiveFill {
  /** The box, in the hull's frame. */
  box: Box;
  /** A tank fills up its height; a gauge along its length, from its aft end. */
  along: "h" | "w";
  /** What fills it (sRGB, 0xRRGGBB). */
  color: number;
  /** The signal it reads, or null while none is linked. */
  link: string | null;
}

export interface VesselLive {
  fills: LiveFill[];
  /** By an outboard's id: where its bracket seats, along it and up it from the middle of its box (m). */
  tilts: Record<string, [number, number]>;
}

/**
 * A battery's gauge (m): a bar this broad and this thick along one long side of its box, this far clear of its top.
 * A drawing's measures and nothing's size. Its colour is the green of the engine's status lights (viewer3d.ts).
 */
const GAUGE = { broad: 0.03, thick: 0.012, clear: 0.005 };
const CHARGE = 0x3dff8a;

/** What of a plan's marine items is drawn from a reading: every tank's box, a gauge over every battery, and each outboard's seat. */
export function vesselLive(building: unknown): VesselLive {
  const fills: LiveFill[] = [];
  const tilts: Record<string, [number, number]> = {};
  for (const floor of (building as { floors?: Floor[] } | null)?.floors ?? [])
    for (const item of floor.furniture) {
      const record = recordOf(item.type);
      if (!record) continue;
      const box = boxOf(floor, item);
      // a tank has one slot, so its own entity is its level where no slot is linked, as the engine has it (live-parts.ts)
      if (record.kind === "tank") fills.push({ box, along: "h", color: FLUID_COLOR[record.fluid!], link: slotEntity(item.binds, SLOT.level, 1, item.entity ?? null, ["sensor"]) });
      else if (record.kind === "battery") {
        const a = (item.rotation * Math.PI) / 180;
        const side = (item.d - GAUGE.broad) / 2;
        fills.push({ box: { ...box, x: box.x - side * Math.sin(a), z: box.z + side * Math.cos(a), d: GAUGE.broad, y: box.y + box.h + GAUGE.clear, h: GAUGE.thick }, along: "w", color: CHARGE, link: item.binds?.[SLOT.charge] ?? null });
      } else if (record.clamp) tilts[item.id] = [(record.clamp[0] - 0.5) * item.w, (record.clamp[1] - 0.5) * item.h];
    }
  return { fills, tilts };
}

/**
 * A reading as a share from 0 to 1, or null when there is none. A signal from a boat's own data carries the ratio it
 * was sent as (host/vessel-signals.ts); any other is read as the engine reads a level: a percentage, or a number up to 1.
 */
export function shareOf(st: Pick<HassEntity, "state" | "attributes"> | undefined): number | null {
  if (!st) return null;
  const sent = st.attributes?.signalk_value;
  const n = typeof sent === "number" ? sent : st.state.trim() === "" ? NaN : Number(st.state);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(1, typeof sent !== "number" && (st.attributes?.unit_of_measurement === "%" || n > 1) ? n / 100 : n));
}
