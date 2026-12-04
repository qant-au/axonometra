// Axonometra: a vessel's live state (vessel/state.ts) as the signals the engine already reads. Each path becomes one
// signal, named like a Home Assistant entity so that a plan's link to it works in the engine's own pickers and is
// cleared by a shareable export like any other link (transfer.ts takes "domain.name" for a link; a raw Signal K
// path, with its several dots, would be carried into a shared plan).
//
//   const boat = signalK({ url: "http://localhost:3000" });
//   mountAxonometra(target, { store, signals: vesselSignals(boat) });
//
// A reading that is lost (no value, timed out, the connection down, older than its metadata's timeout) has the state
// "unavailable" and never a number. A signal's attributes carry what a reader of ours needs beside the state:
// signalk_path, signalk_value (the reading in the SI units Signal K sends, while it is current), signalk_units,
// signalk_zone (the alarm state of the zone it is in), signalk_stale, and signalk_of (the name her data gives what
// the path is a reading of: "Port engine" for propulsion.port.revolutions).

import type { HassEntity } from "../types.ts";
import { ALARM_STATES, type AlarmState, type PathState, type VesselState } from "../vessel/state.ts";
import type { SignalSource } from "./types.ts";
import { detailsFrom } from "./vessel-details.ts";

/** A path's signal: "tanks.fuel.port.currentLevel" is "sensor.sk_tanks_fuel_port_current_level". */
export function signalId(path: string, domain = "sensor"): string {
  return `${domain}.sk_${path
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .toLowerCase()}`;
}

/** The signal that says whether an engine, a generator or a thruster runs: "propulsion.port" is "binary_sensor.sk_propulsion_port_running". */
export function runningId(stem: string): string {
  return signalId(`${stem}.running`, "binary_sensor");
}

/** The signal that lists her notifications that stand. */
export const NOTIFICATIONS_ID = "sensor.sk_notifications";

/** A notification that stands, as that signal's signalk_notifications lists it. */
export interface StandingNotification {
  /** The path it concerns: "propulsion.port.coolantTemperature" for notifications.propulsion.port.coolantTemperature. */
  path: string;
  state: AlarmState;
  message: string;
  /** The signal of its own state. */
  entity: string;
}

/** What a tank's level is worked out from where her data has no currentLevel, and what an engine's running is read from. */
const TANK = /^(tanks\.[^.]+\.[^.]+)\.(currentLevel|currentVolume|capacity)$/;
const ENGINE = /^(propulsion\.[^.]+)\.(state|revolutions)$/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const tidy = (n: number): string => String(Number(n.toPrecision(6)));

interface Reading {
  path: string;
  value: unknown;
  stale: boolean;
  name: string;
  units?: string;
  zone?: string;
  timestamp?: string;
  /** How a reading that is on no path of hers was worked out. */
  derived?: string;
  /** The name her data gives what this is a reading of. */
  of?: string;
}

function entity(id: string, r: Reading): HassEntity {
  const v = r.value;
  const attributes: Record<string, unknown> = { friendly_name: r.name, signalk_path: r.path };
  let state = "unavailable";
  if (r.stale) attributes.signalk_stale = true;
  else if (typeof v === "number" && Number.isFinite(v)) {
    // a ratio is told as a percentage: the engine's moving parts read a number as a share only with that unit
    state = r.units === "ratio" ? tidy(v * 100) : tidy(v);
    attributes.signalk_value = v;
    if (r.units) attributes.unit_of_measurement = r.units === "ratio" ? "%" : r.units;
  } else if (typeof v === "boolean") {
    state = v ? "on" : "off";
    attributes.signalk_value = v;
  } else if (typeof v === "string" && v !== "") {
    state = v;
    attributes.signalk_value = v;
  }
  if (r.units) attributes.signalk_units = r.units;
  if (r.zone && !r.stale) attributes.signalk_zone = r.zone;
  if (r.derived) attributes.signalk_derived = r.derived;
  if (r.of) attributes.signalk_of = r.of;
  return { entity_id: id, state, attributes, last_changed: r.timestamp, last_updated: r.timestamp };
}

const same = (a: HassEntity, b: HassEntity): boolean => a.state === b.state && JSON.stringify(a.attributes) === JSON.stringify(b.attributes);

/** The name her data gives what a path is a reading of: the display name of the nearest path above it that has one. */
function owner(state: VesselState, path: string): string | undefined {
  for (let at = path.lastIndexOf("."); at > 0; at = path.lastIndexOf(".", at - 1)) {
    const name = state.meta(path.slice(0, at))?.displayName;
    if (name) return name;
  }
  return undefined;
}

/** A path's own signals: one, or one for each plain part of an object (an attitude's roll and pitch, a notification's state and message). */
function ofPath(p: PathState, of: string | undefined): HassEntity[] {
  const name = p.meta?.displayName ?? p.meta?.description ?? p.path;
  const zone = p.zone?.state;
  if (!isObject(p.value)) return [entity(signalId(p.path), { path: p.path, value: p.value, stale: p.stale, name, units: p.units, zone, timestamp: p.timestamp, of })];
  const parts = isObject(p.meta?.properties) ? p.meta.properties : {};
  return Object.entries(p.value).flatMap(([key, value]) => {
    if (isObject(value) || Array.isArray(value)) return [];
    const part = parts[key];
    const units = isObject(part) && typeof part.units === "string" ? part.units : undefined;
    const path = `${p.path}.${key}`;
    return [entity(signalId(path), { path, value, stale: p.stale, name: `${name} ${key}`, units, timestamp: p.timestamp, of })];
  });
}

/** A tank's level where her data has none of its own: its volume over its capacity, under the name its level would have. */
function tankLevel(state: VesselState, stem: string): HassEntity[] {
  if (state.get(`${stem}.currentLevel`)) return [];
  const volume = state.get(`${stem}.currentVolume`);
  const capacity = state.get(`${stem}.capacity`);
  if (!volume || !capacity) return [];
  const [v, c] = [volume.value, capacity.value];
  const known = typeof v === "number" && typeof c === "number" && Number.isFinite(v) && c > 0;
  const path = `${stem}.currentLevel`;
  const name = `${state.meta(stem)?.displayName ?? stem} level`;
  return [
    entity(signalId(path), {
      path,
      value: known ? Math.max(0, Math.min(1, v / c)) : null,
      stale: volume.stale || capacity.stale,
      name,
      units: "ratio",
      timestamp: volume.timestamp,
      derived: "currentVolume / capacity",
      of: owner(state, path),
    }),
  ];
}

/**
 * Whether an engine, a generator or a thruster runs. From its state, which Signal K gives as "started", "stopped" or
 * "unusable" (specification, schemas/groups/propulsion.json); where her data has no state, from its revolutions.
 * "unusable" is told as "problem", which the engine's status lights draw as a fault.
 */
function running(state: VesselState, stem: string): HassEntity[] {
  const from = state.get(`${stem}.state`) ?? state.get(`${stem}.revolutions`);
  if (!from) return [];
  const v = from.value;
  const value = v === "started" ? true : v === "stopped" ? false : v === "unusable" ? "problem" : typeof v === "number" && Number.isFinite(v) ? v > 0 : null;
  const name = `${state.meta(stem)?.displayName ?? stem} running`;
  return [entity(runningId(stem), { path: stem, value, stale: from.stale, name, timestamp: from.timestamp, derived: from.path.slice(stem.length + 1), of: state.meta(stem)?.displayName })];
}

/**
 * Her notifications that stand, as one signal with a fixed name. Its state is how many there are, and its
 * signalk_notifications lists each with the path it concerns, the most severe first. A notification's own signals
 * have names nobody knows before it is raised, so a reader that must say beforehand what it watches watches this
 * one. One that is cleared stays in her data with the state "normal" (Signal K's alarm states,
 * schemas/definitions.json): it and a "nominal" one do not stand, and neither does one that is lost.
 */
function notifications(state: VesselState): HassEntity[] {
  const stands = (s: unknown): s is AlarmState => ALARM_STATES.indexOf(s as AlarmState) > ALARM_STATES.indexOf("normal");
  const standing = state
    .paths("notifications.*")
    .flatMap((path): StandingNotification[] => {
      const p = state.get(path);
      const v = p?.value;
      if (!p || p.stale || !isObject(v) || !stands(v.state)) return [];
      return [{ path: path.slice("notifications.".length), state: v.state, message: typeof v.message === "string" ? v.message : "", entity: signalId(`${path}.state`) }];
    })
    .sort((a, b) => ALARM_STATES.indexOf(b.state) - ALARM_STATES.indexOf(a.state) || a.path.localeCompare(b.path));
  return [{ entity_id: NOTIFICATIONS_ID, state: String(standing.length), attributes: { friendly_name: "Notifications", signalk_path: "notifications", signalk_notifications: standing } }];
}

/**
 * The signals of a vessel's state. Changes are gathered and told at most once in `period` milliseconds, and only
 * when a signal's state or attributes changed: a reading sent again unchanged keeps its signal as it was, so the
 * engine does not redraw for it.
 */
export function vesselSignals(state: VesselState, period = 250): SignalSource {
  /** The signals made from each source: a path, or the stem of a tank or an engine (prefixed with "~"). */
  const made = new Map<string, HassEntity[]>();
  /** The paths whose metadata has a timeout: their age moves with the stream, so they are read again each time. */
  const timed = new Set<string>();
  const listeners = new Set<() => void>();
  let dirty = new Set<string>(state.paths());
  let record: Record<string, HassEntity> = {};
  let pending = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const put = (key: string, next: HassEntity[]): boolean => {
    const was = made.get(key) ?? [];
    const kept = next.map((e) => was.find((w) => w.entity_id === e.entity_id && same(w, e)) ?? e);
    if (kept.length === was.length && kept.every((e, i) => e === was[i])) return false;
    if (kept.length) made.set(key, kept);
    else made.delete(key);
    return true;
  };

  const refresh = (): void => {
    for (const path of timed) dirty.add(path);
    if (!dirty.size) return;
    const paths = dirty;
    dirty = new Set();
    const stems = new Map<string, (state: VesselState, stem: string) => HassEntity[]>();
    let changed = false;
    let notified = false;
    for (const path of paths) {
      const p = state.get(path);
      if (typeof p?.meta?.timeout === "number") timed.add(path);
      else timed.delete(path);
      if (put(path, p ? ofPath(p, owner(state, path)) : [])) changed = true;
      notified ||= path.startsWith("notifications.");
      const tank = TANK.exec(path);
      if (tank) stems.set(tank[1], tankLevel);
      const engine = ENGINE.exec(path);
      if (engine) stems.set(engine[1], running);
    }
    for (const [stem, make] of stems) if (put(`~${stem}`, make(state, stem))) changed = true;
    if (notified && put("~notifications", notifications(state))) changed = true;
    if (!changed) return;
    record = {};
    for (const list of made.values()) for (const e of list) record[e.entity_id] = e;
    pending = true;
  };

  state.subscribe((changed) => {
    for (const path of changed) dirty.add(path);
    timer ??= setTimeout(() => {
      timer = undefined;
      refresh();
      if (!pending) return;
      pending = false;
      for (const cb of listeners) cb();
    }, period);
  });

  return {
    states() {
      refresh();
      return record;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    details: () => detailsFrom(state),
  };
}
