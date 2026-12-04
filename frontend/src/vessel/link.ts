// Axonometra: her data's readings proposed for the items on her plan, and the rows of the furniture panel that offer
// them (in-editor.ts asks for them). An item is linked to one thing of her data, a tank or an engine or a battery,
// and each of its slots to that thing's reading. A plan keeps the link and no reading.
//
// Her data names its things by keys of its owner's choosing, and Signal K gives no order to them and no group to a
// generator (its electrical group has batteries, inverters, chargers, alternators, solar and ac; a generator that
// reports its engine is under propulsion like any other). So what is matched to what is the planner's own reading,
// said here once. A key under propulsion that says "generator" is a generator, and one that says "thruster" is no
// engine. A key that says "port" or "starboard" is taken by an item on that side, and never by one on the other.
// What is left of a kind is taken in the order of its keys by the items of that kind from her port side to her
// starboard, and on a side from her bow aft. Each choice is shown before it is written, and a link is changed with
// the item's own pickers.

import type { Floor, Furniture } from "../model.ts";
import type { ModuleField } from "../modules.ts";
import type { HassEntity } from "../types.ts";
import { SLOT_READING, recordOf, slotsOf, type ComponentRecord } from "./components.ts";
import { propulsionKind, sideSaid } from "./keys.ts";

export interface Link {
  floor: string;
  item: string;
  slot: string;
  signal: string;
  /** The thing of her data the item is linked to: "tanks.fuel.port", "propulsion.starboard". */
  thing: string;
}

export interface Links {
  links: Link[];
  /** The items that take a reading and are left with none: nothing of her data is theirs. */
  open: { floor: string; item: string }[];
  /** The thing of her data each item is, by a link made before or one proposed here: by the item's id. */
  of: Record<string, string>;
}

export type States = Record<string, Pick<HassEntity, "attributes"> | undefined>;

/** What of her data an item can be linked to: a tank with a level, what says whether it runs, a battery with its charge or its current. */
const THING = /^(?:(tanks\.[^.]+\.[^.]+)\.currentLevel|(propulsion\.[^.]+)|(electrical\.batteries\.[^.]+)\.(?:capacity\.stateOfCharge|current))$/;

/** Whether a thing of her data is of the kind an item is. */
function fits(record: ComponentRecord, thing: string): boolean {
  if (record.kind === "tank") return thing.startsWith(`${record.path}.`);
  if (record.kind === "battery") return thing.startsWith("electrical.batteries.");
  if (!thing.startsWith("propulsion.")) return false;
  return propulsionKind(thing) === (record.kind === "generator" ? "generator" : "engine");
}

/** Her data's signals: the signal of each path, and the path of each signal. */
export function herSignals(states: States): { signal: Map<string, string>; path: Map<string, string> } {
  const signal = new Map<string, string>();
  const path = new Map<string, string>();
  for (const [id, st] of Object.entries(states)) {
    const p = st?.attributes?.signalk_path;
    if (typeof p !== "string") continue;
    signal.set(p, id);
    path.set(id, p);
  }
  return { signal, path };
}

/** An item's links to a thing of her data: for each of its record's slots, the signal her data has for it. */
export function bindsOf(record: ComponentRecord, thing: string, signal: ReadonlyMap<string, string>): Record<string, string> {
  return Object.fromEntries(slotsOf(record).flatMap((slot) => (signal.has(thing + SLOT_READING[slot]) ? [[slot, signal.get(thing + SLOT_READING[slot])!]] : [])));
}

/**
 * The links her data has for a plan's marine items: for each slot that has none, the signal of its item's thing. A
 * link already made is kept and its thing is the item's, so a second slot of that item takes the same thing's reading.
 */
export function proposeLinks(building: unknown, states: States): Links {
  const { signal, path } = herSignals(states);
  const things = [...new Set([...signal.keys()].flatMap((p) => THING.exec(p)?.slice(1).find(Boolean) ?? []))].sort((a, b) => sideSaid(a) - sideSaid(b) || a.localeCompare(b, "en", { numeric: true }));

  interface Placed {
    floor: Floor;
    item: Furniture;
    record: ComponentRecord;
    slots: string[];
    thing?: string;
  }
  const placed: Placed[] = [];
  for (const floor of (building as { floors?: Floor[] } | null)?.floors ?? [])
    for (const item of floor.furniture) {
      const record = recordOf(item.type);
      const slots = record ? slotsOf(record) : [];
      if (record && slots.length) placed.push({ floor, item, record, slots });
    }
  // a link already made says which thing its item is
  const taken = new Set<string>();
  for (const p of placed)
    for (const slot of p.slots) {
      const at = path.get(p.item.binds?.[slot] ?? "");
      const thing = at?.endsWith(SLOT_READING[slot]) ? at.slice(0, at.length - SLOT_READING[slot].length) : undefined;
      if (!thing || !things.includes(thing)) continue;
      taken.add(thing);
      p.thing ??= thing;
    }
  // the rest, from her port side to her starboard and on a side from her bow aft: first what says an item's own
  // side, then what is left of its kind in order, but nothing that says the other side
  const side = (p: Placed) => (Math.abs(p.item.z) < 0.01 ? 0 : Math.sign(p.item.z));
  const waiting = placed.filter((p) => !p.thing && p.slots.some((slot) => !p.item.binds?.[slot])).sort((a, b) => side(a) - side(b) || b.item.x - a.item.x || a.item.id.localeCompare(b.item.id));
  const take = (p: Placed, said: (side: number) => boolean) => {
    p.thing ??= things.find((thing) => !taken.has(thing) && fits(p.record, thing) && said(sideSaid(thing)));
    if (p.thing) taken.add(p.thing);
  };
  for (const p of waiting) if (side(p)) take(p, (said) => said === side(p));
  for (const p of waiting) take(p, (said) => said * side(p) >= 0);
  const links: Link[] = [];
  const open: Links["open"] = [];
  for (const p of placed) {
    const before = links.length;
    for (const slot of p.slots) {
      const id = p.thing && !p.item.binds?.[slot] ? signal.get(p.thing + SLOT_READING[slot]) : undefined;
      if (id) links.push({ floor: p.floor.id, item: p.item.id, slot, signal: id, thing: p.thing! });
    }
    if (links.length === before && !p.slots.some((slot) => p.item.binds?.[slot])) open.push({ floor: p.floor.id, item: p.item.id });
  }
  return { links, open, of: Object.fromEntries(placed.flatMap((p) => (p.thing ? [[p.item.id, p.thing]] : []))) };
}

/** Write links into a plan: each item's slot takes its signal, and its other links stay. */
export function writeLinks(building: unknown, links: readonly Link[]): void {
  const items = new Map(((building as { floors?: Floor[] } | null)?.floors ?? []).flatMap((f) => f.furniture.map((it) => [it.id, it] as const)));
  for (const l of links) {
    const item = items.get(l.item);
    if (item) item.binds = { ...(item.binds ?? {}), [l.slot]: l.signal };
  }
}

const STRINGS = {
  en: { heading: "Her Data", fits: "Her data has readings for these items.", link: "Link Her Data", linked: "Linked to her data.", none: "Nothing in her data for these.", show: "Show it in the plan" },
  de: { heading: "Bootsdaten", fits: "Die Bootsdaten haben Messwerte für diese Objekte.", link: "Bootsdaten verknüpfen", linked: "Mit den Bootsdaten verknüpft.", none: "Nichts in den Bootsdaten für diese.", show: "Im Plan zeigen" },
} as const;

interface Row {
  floor: string;
  item: string;
  label: string;
}

/** The choices last written: shown from the plan they were written on until the plan that came of it changes again. */
let made: { rows: Row[]; none: Row[]; on: unknown; into?: unknown } | null = null;

/**
 * The furniture panel's rows for her data: each item her data has readings for with the thing it would be linked to,
 * the items it has nothing for, and the button that writes the links, as one change of the plan. Once written, the
 * same rows stay as what was linked until the plan next changes. A row shows its item in the plan, where its pickers
 * change or remove a link. Nothing is shown while her data has nothing to link.
 */
export function linkFields(building: unknown, states: States, language: string, name: (item: Furniture) => string, show: (floor: string, item: string) => void, change: (edit: (plan: unknown) => void) => void): ModuleField[] {
  if (made && building !== made.on) {
    if (made.into === undefined) made.into = building;
    else if (building !== made.into) made = null;
  }
  const { links, open } = proposeLinks(building, states);
  if (!links.length && !made) return [];
  const t = language.startsWith("de") ? STRINGS.de : STRINGS.en;
  const items = new Map(((building as { floors?: Floor[] } | null)?.floors ?? []).flatMap((f) => f.furniture.map((it) => [it.id, it] as const)));
  const label = (id: string) => (items.has(id) ? name(items.get(id)!) : id);
  const fitting: Row[] = [...new Map(links.map((l) => [l.item, { floor: l.floor, item: l.item, label: `${label(l.item)}: ${l.thing}` }])).values()];
  const none: Row[] = open.map((o) => ({ ...o, label: label(o.item) }));
  const rows = (list: readonly Row[]): ModuleField[] => list.map((r) => ({ kind: "button", label: r.label, title: t.show, onTap: () => show(r.floor, r.item) }));
  const out: ModuleField[] = [{ kind: "heading", text: t.heading }];
  if (made) out.push({ kind: "text", text: t.linked }, ...rows(made.rows));
  if (fitting.length)
    out.push({ kind: "text", text: t.fits }, ...rows(fitting), {
      kind: "button",
      primary: true,
      label: t.link,
      onTap: () => {
        made = { rows: fitting, none, on: building };
        change((plan) => writeLinks(plan, links));
      },
    });
  const left = fitting.length ? none : (made?.none ?? []);
  if (left.length) out.push({ kind: "text", text: t.none }, ...rows(left));
  return out;
}
