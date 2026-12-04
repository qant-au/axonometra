// Axonometra: what the editor shows of a vessel plan beyond its own drawing. The hull code stays in the vessel bundle
// (load-vessel.ts), fetched the first time a vessel plan asks for it; until it is there nothing is shown.

import { nothing, svg, type TemplateResult } from "lit";
import { furnitureName } from "../furniture-names.ts";
import type { GearSpec } from "../hull/gear.ts";
import { loadVessel } from "../load-vessel.ts";
import type { Building, Floor, Furniture, Vec2 } from "../model.ts";
import type { ModuleField } from "../modules.ts";
import type { HostMark } from "../homeassistant.ts";
import type { HomeAssistant } from "../types.ts";
import type { VesselDetails } from "../wizard/details.ts";
import type { Finding, Fix } from "./check.ts";
import type { Gallon, Reading } from "./place.ts";
import { vesselOf, type VesselSpec } from "./spec.ts";

/** A level's depth in quarters from its top down: the top line is drawn strongest. */
const SHARES = [1, 0.75, 0.5, 0.25];

let linesFor = "";
let lines: Vec2[][][] = [];

/**
 * On a level with no rooms (the bilge), the inside of her plating in the plan: at the level's top, where the space is
 * widest, and fainter at each quarter of its depth below, so it shows where an item of a given breadth can stand.
 */
export function vesselLines(building: unknown, floor: Floor | undefined, toScreen: (p: Vec2) => Vec2, redraw: () => void): TemplateResult | typeof nothing {
  const spec = vesselOf(building);
  if (!spec || !floor || floor.rooms.length) return nothing;
  const key = JSON.stringify([spec.hull, spec.open, floor.elevation, floor.height]);
  if (key !== linesFor) {
    linesFor = key;
    lines = [];
    void loadVessel().then((m) => {
      if (linesFor !== key) return;
      lines = m.skinLines(spec, SHARES.map((t) => floor.elevation + t * floor.height));
      redraw();
    });
  }
  return svg`<g pointer-events="none" fill="none" stroke="#37e0ff">${lines.map((outlines, i) =>
    outlines.map((o) => svg`<polygon stroke-opacity=${i ? 0.25 : 0.7} points=${o.map((p) => toScreen(p).join(",")).join(" ")} />`),
  )}</g>`;
}

const STRINGS = {
  en: {
    heading: "Placement",
    hull: "{item} stands through the hull",
    sole: "{item} comes up through the sole",
    mount: "{item} hangs on no transom mount",
    clash: "{item} takes the space of {other}",
    small: "{item}: her gyros are given boats to {rated} t, and she displaces {displaced} t",
    select: "Show it in the plan",
    bed: "Stand It On Her Bottom",
    hang: "Hang It On Its Mount",
  },
  de: {
    heading: "Platzierung",
    hull: "{item} steht durch den Rumpf",
    sole: "{item} ragt durch den Boden über der Bilge",
    mount: "{item} hängt an keiner Halterung am Spiegel",
    clash: "{item} steht im Platz von {other}",
    small: "{item}: ihre Kreisel sind für Boote bis {rated} t angegeben, sie verdrängt {displaced} t",
    select: "Im Plan zeigen",
    bed: "Auf den Rumpfboden stellen",
    hang: "An die Halterung hängen",
  },
} as const;

let checkedFor: unknown = null;
let findings: Finding[] = [];
let linkFor: unknown[] = [];
let linkRows: ModuleField[] = [];

/**
 * What the placement check (check.ts) finds on a vessel plan, as rows for the furniture panel: one per finding, which
 * shows its item in the plan, and under it what clears it where something does. Checked again whenever the plan
 * changes; until the answer is there the last one stays. Under them, what her data has for her items (link.ts, in
 * the vessel bundle), looked at again when the plan or the number of the host's signals changes; `change` makes one
 * change of the plan.
 */
export function vesselCheckFields(building: unknown, hass: HomeAssistant | undefined, redraw: () => void, act: (floor: string, item: string, fix?: Fix) => void, change: (edit: (plan: Building) => void) => void): ModuleField[] {
  const spec = vesselOf(building);
  if (!spec) return [];
  const name = (it: Furniture | undefined) => (it ? it.name || furnitureName(hass, it.type) : "");
  const linking = [building, Object.keys(hass?.states ?? {}).length, hass?.language ?? "en"];
  if (linking.some((v, i) => v !== linkFor[i])) {
    linkFor = linking;
    void loadVessel().then((m) => {
      if (linkFor !== linking) return;
      linkRows = m.linkFields(building, hass?.states ?? {}, hass?.language ?? "en", name, act, change as (edit: (plan: unknown) => void) => void);
      redraw();
    });
  }
  if (building !== checkedFor) {
    checkedFor = building;
    void loadVessel().then((m) => {
      if (checkedFor !== building) return;
      findings = m.vesselCheck(building, spec);
      redraw();
    });
  }
  if (!findings.length) return linkRows;
  const t = (hass?.language ?? "en").startsWith("de") ? STRINGS.de : STRINGS.en;
  const items = new Map(((building as { floors?: Floor[] }).floors ?? []).flatMap((f) => f.furniture.map((it) => [it.id, it] as const)));
  const rows = findings.flatMap((f): ModuleField[] => {
    const item = items.get(f.item);
    // an answer for the plan before this one may name an item that has gone since
    if (!item) return [];
    const row: ModuleField = { kind: "button", label: t[f.problem].replace("{item}", name(item)).replace("{other}", name(items.get(f.other ?? ""))).replace("{rated}", String(f.rated)).replace("{displaced}", String(f.displaced)), title: t.select, onTap: () => act(f.floor, f.item) };
    return f.fix ? [row, { kind: "button", primary: true, label: f.problem === "mount" ? t.hang : t.bed, onTap: () => act(f.floor, f.item, f.fix) }] : [row];
  });
  return rows.length ? [{ kind: "heading", text: t.heading }, ...rows, ...linkRows] : linkRows;
}

let gearFor: unknown = null;
let gearIn = "";
let gearRows: ModuleField[] = [];
/** The vessel bundle, once it is there: how she lies is read from her data as it is now, at each drawing of the settings. */
let vessel: Awaited<ReturnType<typeof loadVessel>> | null = null;

/** Whether the host behind a connection answers for what its boat's data says of her: asked once of each. */
const answers = new WeakMap<object, boolean>();
/** The reading that is open in the settings: what her data said when it was asked, the gallon chosen, and what comes of them for the plan as it is. */
let read: { details: VesselDetails; gallon: Gallon; key?: unknown[]; reading?: Reading } | null = null;

/**
 * Reading her data into her plan (place.ts and gear-fields.ts, in the vessel bundle): the button, and once it is
 * tapped the report of what a reading would do, worked out again whenever the plan changes, with the button that
 * does it as one change of the plan. Only a host of ours with a boat's data behind it answers the call for what
 * her data says of her; with any other, nothing is shown.
 */
function readRows(building: unknown, spec: VesselSpec, hass: HomeAssistant | undefined, redraw: () => void, change: (edit: (plan: Building) => void) => void): ModuleField[] {
  const m = vessel;
  if (!m || !hass || !(hass as HostMark).axonometra) return [];
  const ask = () => hass.callWS<VesselDetails>({ type: "axonometra/vessel/details" });
  const host = hass.connection;
  if (!answers.has(host)) {
    answers.set(host, false);
    void ask().then(
      () => {
        answers.set(host, true);
        redraw();
      },
      () => undefined,
    );
  }
  if (!answers.get(host)) return [];
  if (read) {
    const key = [building, read.details, read.gallon, Object.keys(hass.states).length];
    if (key.some((v, i) => v !== read!.key?.[i])) [read.key, read.reading] = [key, m.readHerData(building, spec, read.details, hass.states, read.gallon)];
  }
  const open = (details: VesselDetails, gallon: Gallon) => {
    read = { details, gallon };
    redraw();
  };
  return m.readFields(read?.reading ?? null, building, spec, hass.language ?? "en", (type) => furnitureName(hass, type), {
    read: () => void ask().then((details) => open(details, "us"), () => undefined),
    apply: () => {
      const reading = read?.reading;
      if (reading) change((plan) => m.applyReading(plan, reading));
    },
    close: () => {
      read = null;
      redraw();
    },
    gallon: (to) => read && open(read.details, to),
  }, read?.gallon);
}

/**
 * A vessel plan's gear in the plan settings (gear-fields.ts, in the vessel bundle): how she is driven and what she
 * carries, her propellers against their engines' power, and what the gear check finds. A choice changes the plan to
 * the gear proposed for it. Made again whenever the plan changes; until the answer is there the last one stays.
 * Before them, what follows her data as it is now: how she lies, her heel and her trim as measured beside what her
 * load gives, with the switch that draws them in 3D; and her draft as what lowers or tilts of her has it, against
 * the one stated, with the plan's switches for her sonar and her outboards. And before those, reading her data
 * into her plan, where the host has a boat's data.
 */
export function vesselGearFields(building: unknown, hass: HomeAssistant | undefined, redraw: () => void, change: (edit: (plan: Building) => void) => void): ModuleField[] {
  const spec = vesselOf(building);
  if (!spec) return [];
  const language = hass?.language ?? "en";
  if (building !== gearFor || language !== gearIn) {
    [gearFor, gearIn] = [building, language];
    void loadVessel().then((m) => {
      vessel = m;
      if (gearFor !== building) return;
      gearRows = m.gearFields(building, spec, language, (g) => change((plan) => setGear(plan, g)));
      redraw();
    });
  }
  if (!vessel) return gearRows;
  const states = hass?.states ?? {};
  const gear = (g: GearSpec) => change((plan) => setGear(plan, g));
  const flag = (key: "upright" | "outboards_up") => (on: boolean) => change((plan) => setSwitch(plan, key, on));
  const upright = flag("upright");
  return [...readRows(building, spec, hass, redraw, change), ...vessel.lieFields(building, spec, states, language, (shown) => upright(!shown)), ...vessel.draftFields(building, spec, states, language, gear, flag("outboards_up")), ...gearRows];
}

/**
 * Set one of a vessel plan's own switches, or take it off again (a change of the plan, made on the editor's copy of
 * it): `upright` draws her upright in 3D however she lies, and `outboards_up` tilts up the outboards no reading
 * speaks for.
 */
export function setSwitch(building: unknown, key: "upright" | "outboards_up", on: boolean): void {
  const settings = (building as { settings: Record<string, unknown> }).settings;
  if (on) settings[key] = true;
  else delete settings[key];
}

/** Give a vessel plan its gear (a change of the plan, made on the editor's copy of it). */
export function setGear(building: unknown, gear: GearSpec): void {
  (building as { vessel: VesselSpec }).vessel.gear = gear;
}
