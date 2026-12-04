// Axonometra: the vessel's live state, keyed by Signal K path. Each path holds its latest value in the SI units
// Signal K sends, with what the path's metadata says about it: the units, a name to show and its alert zones. The
// vessel layer reads this seam; a source fills it, such as signalK() (host/signalk.ts) from a Signal K server.

/** Signal K's alarm states, least to most severe. */
export const ALARM_STATES = ["nominal", "normal", "alert", "warn", "alarm", "emergency"] as const;
export type AlarmState = (typeof ALARM_STATES)[number];

/** A band of a path's values, from its metadata: a tank nearly empty, an engine running hot. */
export interface Zone {
  /** Absent: no lower bound. */
  lower?: number;
  /** Absent: no upper bound. */
  upper?: number;
  state: AlarmState;
  message?: string;
}

/** What Signal K says about a path (its meta). */
export interface PathMeta {
  /** The units its values are in, as Signal K names them: "K", "m3", "ratio", "rad", "m/s". */
  units?: string;
  displayName?: string;
  description?: string;
  zones?: Zone[];
  /**
   * Seconds after which a reading is no longer valid. Signal K specification, schemas/definitions.json, meta.timeout:
   * "The timeout in (fractional) seconds after which this data is invalid."
   * https://github.com/SignalK/specification/blob/master/schemas/definitions.json
   */
  timeout?: number;
  [key: string]: unknown;
}

/** One path's latest value. */
export interface PathState {
  readonly path: string;
  /** The latest reading; while stale, the last one known. */
  readonly value: unknown;
  /** From the path's metadata: absent until the metadata arrives, or when it names none. */
  readonly units?: string;
  readonly meta?: PathMeta;
  /** The zone the value is in, when the metadata has zones. */
  readonly zone?: Zone;
  readonly timestamp?: string;
  /** Where the value came from (Signal K's $source). */
  readonly source?: string;
  /**
   * Not a current reading: the server timed its source out, the connection to the server is down, or the reading
   * is older than its metadata's timeout allows.
   */
  readonly stale: boolean;
}

/** The seam: what the vessel layer reads. */
export interface VesselState {
  /** The path's latest value, or undefined when none has arrived. */
  get(path: string): PathState | undefined;
  /** What the metadata says about a path, with or without a value (a parent such as propulsion.port has a name). */
  meta(path: string): PathMeta | undefined;
  /** The paths that have a value, sorted; with a pattern, only those it matches (* matches any run of characters). */
  paths(pattern?: string): string[];
  /** Called with the paths that changed; returns the unsubscribe. */
  subscribe(listener: (changed: readonly string[]) => void): () => void;
}

/** A Signal K delta, as a server sends it. */
export interface SignalKDelta {
  context?: string;
  updates?: {
    timestamp?: string;
    $source?: string;
    values?: { path: string; value: unknown; state?: { timedOut?: boolean; lastValue?: { value: unknown } } }[];
    meta?: { path: string; value: PathMeta }[];
  }[];
}

/** A vessel state a source writes to. */
export interface VesselStore extends VesselState {
  /** Takes one delta about this vessel; returns the paths it changed. */
  apply(delta: SignalKDelta): string[];
  /** Marks every value stale (the connection is down) until its next reading. */
  stale(): void;
  /** Drops the values no pattern matches (the source now follows fewer paths). */
  keep(patterns: readonly string[]): void;
}

/** Whether a Signal K path pattern matches a path: * matches any run of characters, dots included, as the server does. */
export function matchPath(pattern: string, path: string): boolean {
  if (!pattern.includes("*")) return pattern === path;
  const body = pattern
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}$`).test(path);
}

/** The zone a value is in: the most severe of those that hold it, or undefined. */
export function zoneOf(value: unknown, zones: readonly Zone[] | undefined): Zone | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || !zones) return undefined;
  let found: Zone | undefined;
  for (const z of zones) {
    if ((z.lower ?? -Infinity) > value || (z.upper ?? Infinity) < value) continue;
    if (!found || ALARM_STATES.indexOf(z.state) > ALARM_STATES.indexOf(found.state)) found = z;
  }
  return found;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A value at the vessel's root (path ""), such as its name or MMSI, as one value per leaf path. */
function leaves(value: Record<string, unknown>, prefix = ""): [string, unknown][] {
  return Object.entries(value).flatMap(([k, v]): [string, unknown][] =>
    isPlainObject(v) ? leaves(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]],
  );
}

interface Entry {
  value: unknown;
  timestamp?: string;
  /** The timestamp as a time, when it reads as one. */
  at?: number;
  source?: string;
  stale: boolean;
}

export function vesselStore(): VesselStore {
  const values = new Map<string, Entry>();
  const metas = new Map<string, PathMeta>();
  const listeners = new Set<(changed: readonly string[]) => void>();
  // The stream's own clock: the newest timestamp any path has brought. A reading's age is measured against it and
  // not against this machine's clock, which may differ from the server's.
  let newest = -Infinity;
  const outlived = (e: Entry, meta: PathMeta | undefined): boolean =>
    typeof meta?.timeout === "number" && meta.timeout > 0 && e.at !== undefined && newest - e.at > meta.timeout * 1000;
  const tell = (changed: string[]) => {
    if (changed.length) for (const cb of listeners) cb(changed);
  };

  return {
    get(path) {
      const e = values.get(path);
      if (!e) return undefined;
      const meta = metas.get(path);
      return { path, value: e.value, units: meta?.units, meta, zone: zoneOf(e.value, meta?.zones), timestamp: e.timestamp, source: e.source, stale: e.stale || outlived(e, meta) };
    },
    meta: (path) => metas.get(path),
    paths: (pattern) => [...values.keys()].filter((p) => pattern === undefined || matchPath(pattern, p)).sort(),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    apply(delta) {
      const changed = new Set<string>();
      for (const u of delta.updates ?? []) {
        const time = typeof u.timestamp === "string" ? Date.parse(u.timestamp) : NaN;
        const at = Number.isFinite(time) ? time : undefined;
        if (at !== undefined && at > newest) newest = at;
        for (const m of u.meta ?? []) {
          if (typeof m.path !== "string" || !isPlainObject(m.value)) continue;
          metas.set(m.path, m.value);
          if (values.has(m.path)) changed.add(m.path);
        }
        for (const v of u.values ?? []) {
          if (typeof v.path !== "string") continue;
          const read: [string, unknown][] = v.path === "" && isPlainObject(v.value) ? leaves(v.value) : [[v.path, v.value]];
          for (const [path, value] of read) {
            const timedOut = v.state?.timedOut === true;
            const last = timedOut ? (v.state?.lastValue?.value ?? values.get(path)?.value ?? value) : value;
            values.set(path, { value: last, timestamp: u.timestamp, at, source: u.$source, stale: timedOut });
            changed.add(path);
          }
        }
      }
      const list = [...changed];
      tell(list);
      return list;
    },
    stale() {
      const changed: string[] = [];
      for (const [path, e] of values) {
        if (e.stale) continue;
        e.stale = true;
        changed.push(path);
      }
      tell(changed);
    },
    keep(patterns) {
      const changed: string[] = [];
      for (const path of values.keys()) {
        if (patterns.some((p) => matchPath(p, path))) continue;
        values.delete(path);
        changed.push(path);
      }
      tell(changed);
    },
  };
}
