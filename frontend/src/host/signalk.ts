// Axonometra: the Signal K direct adapter. It reads a Signal K server's delta stream as any client does, with no
// Home Assistant in the path, and keeps this vessel's paths in a vessel state (vessel/state.ts): values in SI, with
// the units, names and zones from each path's metadata. It follows the server through drops and restarts.
//
//   const boat = signalK({ url: "http://localhost:3000", paths: ["tanks.*", "propulsion.*"] });
//   boat.subscribe((changed) => console.log(changed.map((p) => boat.get(p))));
//
// On the wire: ws(s)://<server>/signalk/v1/stream?subscribe=none&sendMeta=all, then a subscribe message naming the
// paths for vessels.self. The server answers with its hello (naming this vessel's context), the cached value of
// every subscribed path, then each change; sendMeta=all puts a path's metadata before its first value.

import { vesselStore, type SignalKDelta, type VesselState } from "../vessel/state.ts";

/** One subscribed path, with Signal K's own options for how often it is sent. */
export interface SignalKPath {
  /** A path or pattern: * matches any run of characters ("tanks.*", "propulsion.*.revolutions"). */
  path: string;
  /** Milliseconds between sends (policy "fixed"). */
  period?: number;
  /** The least milliseconds between sends (policy "instant"). */
  minPeriod?: number;
  policy?: "instant" | "fixed";
}

/** "connecting" before the first answer and while a dropped connection is retried; "closed" after close(). */
export type SignalKStatus = "connecting" | "open" | "closed";

/** The part of a WebSocket the adapter uses, so a test or a host can give its own. */
export interface SignalKSocket {
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
  send(data: string): void;
  close(): void;
}

export interface SignalKOptions {
  /** The server: http(s)://host:port, or the stream's own ws(s):// URL. */
  url: string;
  /** The subscription scope: the paths to follow. Default ["*"], everything the server has about this vessel. */
  paths?: readonly (string | SignalKPath)[];
  /** An access token, for a server with security on. */
  token?: string;
  /** Milliseconds before the first retry after a drop, doubling to the longest. Default 1 s and 30 s. */
  retry?: { first?: number; longest?: number };
  /** The WebSocket constructor. Default: the global one. */
  WebSocket?: new (url: string) => SignalKSocket;
}

export interface SignalKVessel extends VesselState {
  status(): SignalKStatus;
  /** Called on every change of status; returns the unsubscribe. */
  onStatus(listener: (status: SignalKStatus) => void): () => void;
  /** This vessel's context on the server (vessels.urn:mrn:...), from its hello; null until the first one. */
  self(): string | null;
  /** Follows these paths instead; values outside them are dropped. */
  scope(paths: readonly (string | SignalKPath)[]): void;
  /** Disconnects for good. */
  close(): void;
}

/** The stream URL for a server: its delta stream, subscribing to nothing until asked, with metadata. */
export function streamUrl(url: string, token?: string): string {
  const u = new URL(url);
  if (u.protocol === "http:") u.protocol = "ws:";
  else if (u.protocol === "https:") u.protocol = "wss:";
  if (!u.pathname.includes("/signalk/v1/stream")) u.pathname = `${u.pathname.replace(/\/$/, "")}/signalk/v1/stream`;
  u.searchParams.set("subscribe", "none");
  u.searchParams.set("sendMeta", "all");
  if (token) u.searchParams.set("token", token);
  return u.toString();
}

const rowsOf = (paths: readonly (string | SignalKPath)[]): SignalKPath[] => paths.map((p) => (typeof p === "string" ? { path: p } : { ...p }));

export function signalK(options: SignalKOptions): SignalKVessel {
  const store = vesselStore();
  const Socket = options.WebSocket ?? (globalThis.WebSocket as unknown as new (url: string) => SignalKSocket);
  const first = options.retry?.first ?? 1000;
  const longest = options.retry?.longest ?? 30_000;
  const statusListeners = new Set<(status: SignalKStatus) => void>();
  let rows = rowsOf(options.paths ?? ["*"]);
  let socket: SignalKSocket | null = null;
  let status: SignalKStatus = "connecting";
  let self: string | null = null;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const setStatus = (next: SignalKStatus) => {
    if (next === status) return;
    status = next;
    for (const cb of statusListeners) cb(next);
  };
  const subscribe = (ws: SignalKSocket) => ws.send(JSON.stringify({ context: "vessels.self", subscribe: rows }));

  function receive(data: unknown) {
    if (typeof data !== "string") return;
    let msg: unknown;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (typeof msg !== "object" || msg === null) return;
    const m = msg as { self?: unknown; context?: unknown; updates?: unknown };
    if (typeof m.self === "string") self = m.self;
    if (!Array.isArray(m.updates)) return;
    // only this vessel: the server names it by its own context, or as vessels.self
    if (m.context !== undefined && m.context !== self && m.context !== "vessels.self") return;
    store.apply(msg as SignalKDelta);
  }

  function connect() {
    timer = undefined;
    const ws = new Socket(streamUrl(options.url, options.token));
    socket = ws;
    ws.onopen = () => {
      attempt = 0;
      subscribe(ws);
      setStatus("open");
    };
    ws.onmessage = (event) => receive(event.data);
    // an error is followed by a close, which retries
    ws.onerror = () => undefined;
    ws.onclose = () => {
      if (socket !== ws) return;
      socket = null;
      // the values stay, as the last known, until the server sends them again
      store.stale();
      setStatus("connecting");
      timer = setTimeout(connect, Math.min(longest, first * 2 ** attempt));
      attempt += 1;
    };
  }

  connect();
  return {
    get: store.get,
    meta: store.meta,
    paths: store.paths,
    subscribe: store.subscribe,
    status: () => status,
    onStatus(listener) {
      statusListeners.add(listener);
      return () => void statusListeners.delete(listener);
    },
    self: () => self,
    scope(paths) {
      rows = rowsOf(paths);
      store.keep(rows.map((r) => r.path));
      if (!socket || status !== "open") return;
      // the server only unsubscribes everything at once, then takes the new list
      socket.send(JSON.stringify({ context: "*", unsubscribe: [{ path: "*" }] }));
      subscribe(socket);
    },
    close() {
      clearTimeout(timer);
      const ws = socket;
      socket = null;
      setStatus("closed");
      ws?.close();
    },
  };
}
