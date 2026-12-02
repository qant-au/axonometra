// Axonometra: the Signal K direct adapter, against a stand-in for the server's WebSocket.

import assert from "node:assert/strict";
import { test } from "node:test";
import { signalK, streamUrl, type SignalKSocket } from "./signalk.ts";

const SELF = "vessels.urn:mrn:imo:mmsi:000000000";
const HELLO = { name: "signalk-server", version: "2.0.0", self: SELF, roles: ["master", "main"], timestamp: "2026-12-03T00:00:00.000Z" };

/** A server's end of each connection the adapter opens. */
function server() {
  const sockets: Socket[] = [];
  class Socket implements SignalKSocket {
    onopen: ((event: unknown) => void) | null = null;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onclose: ((event: unknown) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    url: string;
    sent: unknown[] = [];
    closed = false;
    constructor(url: string) {
      this.url = url;
      sockets.push(this);
    }
    send(data: string) {
      this.sent.push(JSON.parse(data));
    }
    close() {
      this.closed = true;
    }
    open() {
      this.onopen?.({});
      this.receive(HELLO);
    }
    receive(msg: unknown) {
      this.onmessage?.({ data: typeof msg === "string" ? msg : JSON.stringify(msg) });
    }
    drop() {
      this.onerror?.({});
      this.onclose?.({});
    }
  }
  return { WebSocket: Socket, sockets, last: () => sockets[sockets.length - 1] };
}

const value = (path: string, v: unknown, context = SELF) => ({ context, updates: [{ timestamp: "2026-12-03T00:00:01.000Z", $source: "sim.1", values: [{ path, value: v }] }] });
const meta = (path: string, m: Record<string, unknown>) => ({ context: SELF, updates: [{ meta: [{ path, value: m }] }] });

test("the stream URL: the server's delta stream, nothing subscribed until asked, with metadata", () => {
  assert.equal(streamUrl("http://127.0.0.1:3000"), "ws://127.0.0.1:3000/signalk/v1/stream?subscribe=none&sendMeta=all");
  assert.equal(streamUrl("https://boat.example/"), "wss://boat.example/signalk/v1/stream?subscribe=none&sendMeta=all");
  assert.equal(streamUrl("http://boat.example/sk/"), "ws://boat.example/sk/signalk/v1/stream?subscribe=none&sendMeta=all", "a server behind a path");
  assert.equal(
    streamUrl("ws://127.0.0.1:3000/signalk/v1/stream?subscribe=self", "abc"),
    "ws://127.0.0.1:3000/signalk/v1/stream?subscribe=none&sendMeta=all&token=abc",
  );
});

test("connecting: it subscribes to the paths it was given for this vessel, and says when it is open", () => {
  const s = server();
  const statuses: string[] = [];
  const boat = signalK({ url: "http://127.0.0.1:3000", paths: ["tanks.*", { path: "navigation.position", period: 5000, policy: "fixed" }], WebSocket: s.WebSocket });
  boat.onStatus((st) => statuses.push(st));
  assert.equal(boat.status(), "connecting");
  assert.equal(s.last().url, "ws://127.0.0.1:3000/signalk/v1/stream?subscribe=none&sendMeta=all");
  s.last().open();
  assert.equal(boat.status(), "open");
  assert.deepEqual(statuses, ["open"]);
  assert.deepEqual(s.last().sent, [{ context: "vessels.self", subscribe: [{ path: "tanks.*" }, { path: "navigation.position", period: 5000, policy: "fixed" }] }]);
  assert.equal(boat.self(), SELF, "from the server's hello");

  // with no paths given, everything about this vessel
  const all = server();
  signalK({ url: "http://127.0.0.1:3000", WebSocket: all.WebSocket });
  all.last().open();
  assert.deepEqual(all.last().sent, [{ context: "vessels.self", subscribe: [{ path: "*" }] }]);
});

test("deltas: this vessel's values with their metadata; other vessels and anything else on the stream passed over", () => {
  const s = server();
  const boat = signalK({ url: "http://127.0.0.1:3000", WebSocket: s.WebSocket });
  const seen: string[][] = [];
  boat.subscribe((changed) => seen.push([...changed]));
  const ws = s.last();
  ws.open();
  ws.receive(meta("propulsion.port.temperature", { units: "K", displayName: "Port engine temperature", zones: [{ lower: 368, state: "warn", message: "Running hot" }] }));
  ws.receive(value("propulsion.port.temperature", 370));
  ws.receive(value("propulsion.port.revolutions", 25, "vessels.self"));
  ws.receive(value("navigation.speedOverGround", 4, "vessels.urn:mrn:imo:mmsi:111111111"));
  ws.receive({ context: SELF, updates: [{ values: [{ path: "", value: { name: "Test Boat" } }] }] });
  ws.receive("not json");
  ws.receive({ errorMessage: "Only 'instant' and 'fixed' policies supported" });
  ws.receive(42);

  const t = boat.get("propulsion.port.temperature")!;
  assert.deepEqual([t.value, t.units, t.meta?.displayName, t.zone?.message, t.source, t.stale], [370, "K", "Port engine temperature", "Running hot", "sim.1", false]);
  assert.equal(boat.get("propulsion.port.revolutions")!.value, 25);
  assert.equal(boat.get("name")!.value, "Test Boat");
  assert.equal(boat.get("navigation.speedOverGround"), undefined, "another vessel's");
  assert.deepEqual(seen, [["propulsion.port.temperature"], ["propulsion.port.revolutions"], ["name"]]);
});

test("a dropped connection: values kept but stale, retried with a growing wait, subscribed again, fresh again", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const s = server();
  const statuses: string[] = [];
  const boat = signalK({ url: "http://127.0.0.1:3000", paths: ["tanks.*"], WebSocket: s.WebSocket });
  boat.onStatus((st) => statuses.push(st));
  s.last().open();
  s.last().receive(value("tanks.fuel.0.currentLevel", 0.6));

  s.last().drop();
  assert.equal(boat.status(), "connecting");
  assert.deepEqual([boat.get("tanks.fuel.0.currentLevel")!.value, boat.get("tanks.fuel.0.currentLevel")!.stale], [0.6, true]);
  assert.equal(s.sockets.length, 1);
  t.mock.timers.tick(999);
  assert.equal(s.sockets.length, 1, "not before the first wait");
  t.mock.timers.tick(1);
  assert.equal(s.sockets.length, 2);

  // the server is still down: each wait doubles
  s.last().drop();
  t.mock.timers.tick(1999);
  assert.equal(s.sockets.length, 2);
  t.mock.timers.tick(1);
  assert.equal(s.sockets.length, 3);
  s.last().drop();
  t.mock.timers.tick(4000);
  assert.equal(s.sockets.length, 4);

  // back: the same subscription, the cached value sent again
  s.last().open();
  assert.deepEqual(s.last().sent, [{ context: "vessels.self", subscribe: [{ path: "tanks.*" }] }]);
  s.last().receive(value("tanks.fuel.0.currentLevel", 0.58));
  assert.deepEqual([boat.get("tanks.fuel.0.currentLevel")!.value, boat.get("tanks.fuel.0.currentLevel")!.stale], [0.58, false]);
  assert.deepEqual(statuses, ["open", "connecting", "open"]);

  // once open, the wait starts again from the first
  s.last().drop();
  t.mock.timers.tick(1000);
  assert.equal(s.sockets.length, 5);
});

test("the wait between retries stops growing at the longest", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const s = server();
  signalK({ url: "http://127.0.0.1:3000", retry: { first: 1000, longest: 3000 }, WebSocket: s.WebSocket });
  for (const wait of [1000, 2000, 3000, 3000]) {
    const n = s.sockets.length;
    s.last().drop();
    t.mock.timers.tick(wait - 1);
    assert.equal(s.sockets.length, n);
    t.mock.timers.tick(1);
    assert.equal(s.sockets.length, n + 1, `after ${wait} ms`);
  }
});

test("scope: follows other paths from then on, dropping the values outside them", () => {
  const s = server();
  const boat = signalK({ url: "http://127.0.0.1:3000", paths: ["*"], WebSocket: s.WebSocket });
  const ws = s.last();
  ws.open();
  ws.receive(value("tanks.fuel.0.currentLevel", 0.6));
  ws.receive(value("navigation.speedOverGround", 3));
  boat.scope(["tanks.*", { path: "propulsion.*.revolutions", minPeriod: 500 }]);
  assert.deepEqual(boat.paths(), ["tanks.fuel.0.currentLevel"]);
  assert.deepEqual(ws.sent.slice(1), [
    { context: "*", unsubscribe: [{ path: "*" }] },
    { context: "vessels.self", subscribe: [{ path: "tanks.*" }, { path: "propulsion.*.revolutions", minPeriod: 500 }] },
  ]);
});

test("scope while connecting: nothing is sent until the connection opens, then the new paths", () => {
  const s = server();
  const boat = signalK({ url: "http://127.0.0.1:3000", WebSocket: s.WebSocket });
  boat.scope(["steering.rudderAngle"]);
  assert.deepEqual(s.last().sent, []);
  s.last().open();
  assert.deepEqual(s.last().sent, [{ context: "vessels.self", subscribe: [{ path: "steering.rudderAngle" }] }]);
});

test("close: disconnects for good, with no retry", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const s = server();
  const statuses: string[] = [];
  const boat = signalK({ url: "http://127.0.0.1:3000", WebSocket: s.WebSocket });
  boat.onStatus((st) => statuses.push(st));
  const ws = s.last();
  ws.open();
  boat.close();
  assert.ok(ws.closed);
  ws.drop();
  t.mock.timers.tick(60_000);
  assert.equal(s.sockets.length, 1);
  assert.equal(boat.status(), "closed");
  assert.deepEqual(statuses, ["open", "closed"]);

  // closed while waiting to retry: the retry is called off
  const again = server();
  const b2 = signalK({ url: "http://127.0.0.1:3000", WebSocket: again.WebSocket });
  again.last().drop();
  b2.close();
  t.mock.timers.tick(60_000);
  assert.equal(again.sockets.length, 1);
});
