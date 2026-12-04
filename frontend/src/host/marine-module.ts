// Axonometra: what the marine library shows of her readings beyond its items' own live parts, as a module of the
// engine's own kind (modules.ts): a card over each item that is linked, her notifications as the engine's banners,
// and a band of light round an engine or a generator while it runs. The host hands the engine the module's code
// with the library's pack (HostOptions.modules), and the engine loads that code by itself, apart from this bundle.
//
// Signal K sends its values in SI units (specification, schemas/groups/propulsion.json, tanks.json and
// electrical.json: revolutions in Hz, "x60 for RPM"; temperatures in K; pressures in Pa; volumes in m3; a fuel rate
// in m3/s; levels, loads and a state of charge as ratios; V and A). A card shows them as a boat's gauges do:
// revolutions a minute, °C, kPa, litres, litres an hour and per cent.

import type { Floor, Furniture } from "../model.ts";
import type { CardCell, ModuleAlert, ModuleCard, ModuleHost, NeonModule, ScenePiece } from "../modules.ts";
import type { HassEntity } from "../types.ts";
import { MARINE, MARINE_PACK, RECORDS, SLOT, SLOT_READING, slotsOf } from "../vessel/components.ts";
import { NOTIFICATIONS_ID, signalId, type StandingNotification } from "./vessel-signals.ts";

type Kind = "tank" | "engine" | "generator" | "battery";

/** What the module is given of the library and of the host's signal names: it can read nothing else (see marineModule). */
interface Given {
  pack: string;
  /** How the type of one of the library's items begins. */
  marine: string;
  /** What each item that takes readings is. */
  kinds: Record<string, Kind>;
  slot: typeof SLOT;
  /** By slot: where its reading is under its thing's path, and how its signal's name ends. */
  reading: Record<string, string>;
  ending: Record<string, string>;
  /** How the names of a thing's other signals end, after the name its linked signal begins with. */
  beside: Record<"volume" | "capacity" | "revolutions" | "gear" | "coolant" | "oil" | "load" | "fuel" | "voltage", string>;
  notifications: string;
}

/**
 * The module. Its text is the code the engine loads (MARINE_MODULE below), so it reads nothing outside its own body:
 * what it needs of the library comes in as `given`.
 */
function marineModule(given: Given): NeonModule {
  const TEXT = {
    en: { none: "No data", running: "Running", stopped: "Stopped", fault: "Fault", charging: "Charging", discharging: "Discharging", rpm: "rpm", coolant: "Coolant", oil: "Oil Pressure", load: "Load", fuel: "Fuel Rate", voltage: "Voltage", current: "Current", of: "{a} of {b}" },
    de: { none: "Keine Daten", running: "Läuft", stopped: "Steht", fault: "Störung", charging: "Lädt", discharging: "Entlädt", rpm: "U/min", coolant: "Kühlwasser", oil: "Öldruck", load: "Last", fuel: "Verbrauch", voltage: "Spannung", current: "Strom", of: "{a} von {b}" },
  };
  const ICON = { tank: "🛢", engine: "⚙", generator: "⚡", battery: "🔋" };
  // the engine's own colours: the green of its status lights, the amber and the red of its banners, and the colour
  // of a card's head, in which a state at rest is said as plainly as the card's title
  const GREEN = "#3dff8a";
  const PLAIN = "#8ff0ff";
  const AMBER = "#ffb547";
  const RED = "#ff3b4f";

  type State = HassEntity | undefined;
  /** A reading's SI value as a card shows it: the number, its decimals and its unit. */
  type As = (v: number) => [number, number, string];
  const PERCENT: As = (v) => [v * 100, 0, "%"];
  const CELSIUS: As = (v) => [v - 273.15, 0, "°C"];
  const KPA: As = (v) => [v / 1000, 0, "kPa"];
  const LITRES: As = (v) => [v * 1000, 0, "L"];
  const LITRES_AN_HOUR: As = (v) => [v * 3.6e6, 1, "L/h"];
  const VOLTS: As = (v) => [v, 1, "V"];
  const AMPS: As = (v) => [v, 1, "A"];

  const text = (host: ModuleHost) => (host.language().startsWith("de") ? TEXT.de : TEXT.en);
  const lost = (st: State): st is undefined => !st || st.state === "unavailable" || st.state === "unknown" || st.state.trim() === "";
  const number = (host: ModuleHost, n: number, digits: number): string => {
    try {
      return n.toLocaleString(host.language().replace("_", "-"), { minimumFractionDigits: digits, maximumFractionDigits: digits });
    } catch {
      // a language the browser does not know
      return n.toFixed(digits);
    }
  };
  /** A reading as text, or null when it is lost. One her data sent is shown from its SI value; any other signal as its state says it. */
  const show = (host: ModuleHost, st: State, as: As): string | null => {
    if (lost(st)) return null;
    const v = st.attributes?.signalk_value;
    const unit = st.attributes?.unit_of_measurement;
    if (typeof v !== "number") return typeof unit === "string" && unit ? `${st.state} ${unit}` : st.state;
    const [n, digits, to] = as(v);
    return `${number(host, n, digits)} ${to}`;
  };
  /** The colour of the alarm zone a reading is in (Signal K's alarm states), none in a normal one. */
  const zone = (st: State): string | undefined => {
    const z = st?.attributes?.signalk_zone;
    return z === "alarm" || z === "emergency" ? RED : z === "warn" || z === "alert" ? AMBER : undefined;
  };

  interface Linked {
    floor: Floor;
    item: Furniture;
    kind: Kind;
    /** Its links, by slot. */
    links: Record<string, string>;
    /** How the names of her data's signals for its thing begin ("sk_propulsion_port"), or null where no link is one of them. */
    stem: string | null;
    /** The path of its thing ("propulsion.port"), once a linked signal has arrived to say it. */
    thing: string | null;
  }
  /** The library's items on her plan that are linked to a signal. */
  const linked = (host: ModuleHost): Linked[] => {
    const states = host.hass().states;
    const out: Linked[] = [];
    for (const floor of host.building()?.floors ?? [])
      for (const item of floor.furniture) {
        const kind = item.type.startsWith(given.marine) ? given.kinds[item.type.slice(given.marine.length)] : undefined;
        if (!kind) continue;
        const links: Record<string, string> = {};
        for (const [slot, id] of Object.entries(item.binds ?? {})) if (id && given.ending[slot]) links[slot] = id;
        // a tank has one slot, so its own entity is its level where no slot is linked, as its contents in 3D have it
        if (kind === "tank" && !links[given.slot.level] && item.entity?.startsWith("sensor.")) links[given.slot.level] = item.entity;
        let stem: string | null = null;
        let thing: string | null = null;
        for (const [slot, id] of Object.entries(links)) {
          const name = id.slice(id.indexOf(".") + 1);
          if (name.startsWith("sk_") && name.endsWith(given.ending[slot])) stem ??= name.slice(0, name.length - given.ending[slot].length);
          const path = states[id]?.attributes?.signalk_path;
          if (typeof path === "string" && path.endsWith(given.reading[slot])) thing ??= path.slice(0, path.length - given.reading[slot].length);
        }
        if (Object.keys(links).length) out.push({ floor, item, kind, links, stem, thing });
      }
    return out;
  };
  /** Her notifications that stand, the most severe first (host/vessel-signals.ts). */
  const standing = (host: ModuleHost): StandingNotification[] => {
    const list = host.hass().states[given.notifications]?.attributes?.signalk_notifications;
    return Array.isArray(list) ? (list as StandingNotification[]) : [];
  };
  const concerns = (n: StandingNotification, l: Linked): boolean => !!l.thing && (n.path === l.thing || n.path.startsWith(`${l.thing}.`));
  const severe = (n: StandingNotification): boolean => n.state === "alarm" || n.state === "emergency";

  return {
    api: 1,
    id: given.pack,
    // the list is asked for once, before most of her signals have arrived: every name on it is worked out from a link
    watched(host) {
      const ids = new Set([given.notifications]);
      for (const l of linked(host)) {
        for (const id of Object.values(l.links)) ids.add(id);
        if (l.stem) for (const end of Object.values(given.beside)) ids.add(`sensor.${l.stem}${end}`);
      }
      return [...ids];
    },
    cards(host) {
      const t = text(host);
      const states = host.hass().states;
      const notes = standing(host);
      return linked(host).map((l): ModuleCard => {
        const of = (slot: string): State => (l.links[slot] ? states[l.links[slot]] : undefined);
        const beside = (key: keyof Given["beside"]): State => (l.stem ? states[`sensor.${l.stem}${given.beside[key]}`] : undefined);
        // a cell for each reading her data has; one that is lost says so
        const cell = (label: string, st: State, as: As): CardCell[] => (st ? [{ label, value: show(host, st, as) ?? t.none, color: zone(st) }] : []);
        const first = Object.values(l.links).map((id) => states[id]).find(Boolean);
        const named = first?.attributes?.signalk_of;
        const card: ModuleCard = { id: `sk-${l.item.id}`, anchor: { floorId: l.floor.id, furnitureId: l.item.id }, icon: ICON[l.kind], title: l.item.name || (typeof named === "string" && named) || l.thing || Object.values(l.links)[0] };
        if (l.kind === "tank") {
          const level = of(given.slot.level);
          const [volume, capacity] = [show(host, beside("volume"), LITRES), show(host, beside("capacity"), LITRES)];
          card.main = { text: show(host, level, PERCENT) ?? t.none, color: zone(level), sub: volume && capacity ? t.of.replace("{a}", volume).replace("{b}", capacity) : (capacity ?? undefined) };
        } else if (l.kind === "battery") {
          const current = of(given.slot.charging);
          if (!lost(current)) {
            const sent = current.attributes?.signalk_value;
            const amps = typeof sent === "number" ? sent : Number(current.state);
            // Signal K: a battery's current is positive while it charges (schemas/groups/electrical.json)
            if (amps > 0) [card.live, card.liveColor] = [t.charging, GREEN];
            else if (amps < 0) [card.live, card.liveColor] = [t.discharging, PLAIN];
          }
          if (l.links[given.slot.charge]) card.main = { text: show(host, of(given.slot.charge), PERCENT) ?? t.none, color: zone(of(given.slot.charge)) };
          card.cells = [...cell(t.voltage, beside("voltage"), VOLTS), ...cell(t.current, current, AMPS)];
        } else {
          if (l.links[given.slot.running]) {
            const run = of(given.slot.running);
            const state = lost(run) ? "none" : run.state === "on" ? "running" : run.state === "off" ? "stopped" : "fault";
            card.live = t[state];
            card.liveColor = state === "running" ? GREEN : state === "fault" ? RED : PLAIN;
          }
          const [revolutions, gear] = [beside("revolutions"), beside("gear")];
          if (revolutions) card.main = { text: show(host, revolutions, (v) => [v * 60, 0, t.rpm]) ?? t.none, color: zone(revolutions), sub: lost(gear) ? undefined : gear.state };
          card.cells = [...cell(t.coolant, beside("coolant"), CELSIUS), ...cell(t.oil, beside("oil"), KPA), ...cell(t.load, beside("load"), PERCENT), ...cell(t.fuel, beside("fuel"), LITRES_AN_HOUR)];
        }
        const note = notes.find((n) => concerns(n, l));
        if (note) card.hint = { text: note.message || note.path, color: severe(note) ? RED : AMBER };
        return card;
      });
    },
    alerts(host) {
      const items = linked(host);
      // a banner's colour is its kind's: the engine draws its own "alarm_pending" in amber and a kind it does not know in red
      return standing(host).map((n): ModuleAlert => ({ kind: severe(n) ? "sk_alarm" : "alarm_pending", entity: n.entity, text: n.message || n.path, color: severe(n) ? [1, 0.23, 0.31] : [1, 0.71, 0.28], floorId: items.find((l) => concerns(n, l))?.floor.id ?? null, roomId: null }));
    },
    scene(host) {
      const states = host.hass().states;
      return linked(host)
        .filter((l) => (l.kind === "engine" || l.kind === "generator") && states[l.links[given.slot.running] ?? ""]?.state === "on")
        .map((l): ScenePiece => ({ kind: "glow", furnitureId: l.item.id, color: [0.24, 1, 0.54], level: 1, band: true }));
    },
  };
}

/** How the host's name for a path under a thing ends: ".fuel.rate" is "_fuel_rate". */
const ending = (under: string): string => signalId(`x${under}`).slice(signalId("x").length);

const GIVEN: Given = {
  pack: MARINE_PACK,
  marine: MARINE,
  kinds: Object.fromEntries(
    Object.entries(RECORDS)
      .filter(([, r]) => slotsOf(r).length)
      .map(([id, r]) => [id, r.kind as Kind]),
  ),
  slot: SLOT,
  reading: SLOT_READING,
  // whether a thing runs is a signal of the host's own, named as a path ".running" under it would be
  ending: Object.fromEntries(Object.entries(SLOT_READING).map(([slot, under]) => [slot, ending(under || ".running")])),
  beside: { volume: ending(".currentVolume"), capacity: ending(".capacity"), revolutions: ending(".revolutions"), gear: ending(".transmission.gear"), coolant: ending(".coolantTemperature"), oil: ending(".oilPressure"), load: ending(".engineLoad"), fuel: ending(".fuel.rate"), voltage: ending(".voltage") },
  notifications: NOTIFICATIONS_ID,
};

/**
 * The module's code, as the engine loads it: one file that imports nothing. A host passes it for the library's pack:
 * `modules: (pack) => (pack === MARINE_LIBRARY.id ? MARINE_MODULE : null)`.
 */
export const MARINE_MODULE = `export default (${marineModule})(${JSON.stringify(GIVEN)});`;
