// Axonometra: the vessel state seam: values by Signal K path, with units, names and zones from the metadata.

import assert from "node:assert/strict";
import { test } from "node:test";
import { matchPath, vesselStore, zoneOf, type Zone } from "./state.ts";

test("path patterns: * matches any run of characters, dots included, as the server does", () => {
  assert.ok(matchPath("navigation.position", "navigation.position"));
  assert.ok(!matchPath("navigation.position", "navigation.positionX"));
  assert.ok(matchPath("*", "tanks.fuel.0.currentLevel"));
  assert.ok(matchPath("*", ""), "everything, the vessel's root values included");
  assert.ok(matchPath("tanks.*", "tanks.fuel.0.currentLevel"));
  assert.ok(!matchPath("tanks.*", "tanksX"));
  assert.ok(matchPath("propulsion.*.revolutions", "propulsion.port.revolutions"));
  assert.ok(!matchPath("propulsion.*.revolutions", "propulsion.port.oilPressure"));
  assert.ok(!matchPath("a+b.*", "aab.c"), "the rest of a pattern is taken literally");
});

test("zones: the one the value is in, the most severe where they overlap; none for no number", () => {
  const zones: Zone[] = [
    { upper: 0.1, state: "alarm", message: "Fuel very low" },
    { lower: 0.1, upper: 0.25, state: "warn", message: "Fuel low" },
    { upper: 0.25, state: "alert" },
    { lower: 0.25, state: "normal" },
  ];
  assert.equal(zoneOf(0.05, zones)?.message, "Fuel very low");
  assert.equal(zoneOf(0.2, zones)?.state, "warn");
  assert.equal(zoneOf(0.1, zones)?.state, "alarm", "on a shared bound, the more severe");
  assert.equal(zoneOf(0.8, zones)?.state, "normal");
  assert.equal(zoneOf(0.8, [{ upper: 0.5, state: "warn" }]), undefined);
  assert.equal(zoneOf("0.05", zones), undefined);
  assert.equal(zoneOf(Number.NaN, zones), undefined);
  assert.equal(zoneOf(0.05, undefined), undefined);
});

test("a value takes its units, name and zone from the path's metadata, whichever arrives first", () => {
  const s = vesselStore();
  const seen: string[][] = [];
  s.subscribe((changed) => seen.push([...changed]));
  const meta = { units: "ratio", displayName: "Fuel", zones: [{ upper: 0.1, state: "alarm" as const }] };

  s.apply({ updates: [{ meta: [{ path: "tanks.fuel.0.currentLevel", value: meta }] }] });
  assert.equal(s.get("tanks.fuel.0.currentLevel"), undefined, "metadata alone is no value");
  assert.deepEqual(seen, [], "nor a change to anything that has one");
  s.apply({ updates: [{ timestamp: "2026-12-03T00:00:00.000Z", $source: "sim.1", values: [{ path: "tanks.fuel.0.currentLevel", value: 0.05 }] }] });
  const fuel = s.get("tanks.fuel.0.currentLevel")!;
  assert.deepEqual(
    { value: fuel.value, units: fuel.units, name: fuel.meta?.displayName, zone: fuel.zone?.state, at: fuel.timestamp, source: fuel.source, stale: fuel.stale },
    { value: 0.05, units: "ratio", name: "Fuel", zone: "alarm", at: "2026-12-03T00:00:00.000Z", source: "sim.1", stale: false },
  );

  // the other order: the value first, then its metadata, which changes how it reads
  s.apply({ updates: [{ values: [{ path: "propulsion.port.temperature", value: 360 }] }] });
  assert.equal(s.get("propulsion.port.temperature")!.units, undefined);
  s.apply({ updates: [{ meta: [{ path: "propulsion.port.temperature", value: { units: "K" } }, { path: "propulsion.port", value: { displayName: "Port engine" } }] }] });
  assert.equal(s.get("propulsion.port.temperature")!.units, "K");
  assert.equal(s.meta("propulsion.port")?.displayName, "Port engine", "a parent's metadata, with no value of its own");
  assert.deepEqual(seen, [["tanks.fuel.0.currentLevel"], ["propulsion.port.temperature"], ["propulsion.port.temperature"]]);
});

test("the vessel's root values arrive as one object and are kept by their own paths", () => {
  const s = vesselStore();
  const changed = s.apply({ updates: [{ values: [{ path: "", value: { name: "Test Boat", mmsi: "000000000", communication: { callsignVhf: "TEST1" } } }] }] });
  assert.deepEqual(changed, ["name", "mmsi", "communication.callsignVhf"]);
  assert.equal(s.get("name")!.value, "Test Boat");
  assert.equal(s.get("communication.callsignVhf")!.value, "TEST1");
  // an object value elsewhere stays one value
  s.apply({ updates: [{ values: [{ path: "navigation.position", value: { latitude: -27.4, longitude: 153.1 } }] }] });
  assert.deepEqual(s.get("navigation.position")!.value, { latitude: -27.4, longitude: 153.1 });
  assert.deepEqual(s.paths(), ["communication.callsignVhf", "mmsi", "name", "navigation.position"]);
  assert.deepEqual(s.paths("n*"), ["name", "navigation.position"]);
});

test("stale: a source the server timed out keeps its last value; a dropped connection marks every value until it is sent again", () => {
  const s = vesselStore();
  s.apply({ updates: [{ values: [{ path: "a", value: 1 }, { path: "b", value: 2 }] }] });
  s.apply({ updates: [{ values: [{ path: "a", value: null, state: { timedOut: true, lastValue: { value: 1.5 } } }] }] });
  assert.deepEqual([s.get("a")!.value, s.get("a")!.stale], [1.5, true]);
  s.apply({ updates: [{ values: [{ path: "b", value: null, state: { timedOut: true } }] }] });
  assert.deepEqual([s.get("b")!.value, s.get("b")!.stale], [2, true], "no last value sent: the one already held");

  s.apply({ updates: [{ values: [{ path: "a", value: 3 }, { path: "c", value: 4 }] }] });
  assert.equal(s.get("a")!.stale, false, "a fresh reading");
  const seen: string[][] = [];
  s.subscribe((changed) => seen.push([...changed]));
  s.stale();
  assert.deepEqual(seen, [["a", "c"]], "only those that were current change");
  assert.ok(s.paths().every((p) => s.get(p)!.stale));
  s.stale();
  assert.equal(seen.length, 1, "nothing left to mark");
});

test("stale: a reading that has outlived its metadata's timeout, by the stream's own clock", () => {
  const s = vesselStore();
  const at = (seconds: number) => new Date(Date.UTC(2020, 0, 1, 0, 0, seconds)).toISOString();
  s.apply({ updates: [{ timestamp: at(0), meta: [{ path: "a", value: { timeout: 2 } }], values: [{ path: "a", value: 1 }, { path: "b", value: 2 }] }] });
  assert.equal(s.get("a")!.stale, false, "just read");
  s.apply({ updates: [{ timestamp: at(2), values: [{ path: "c", value: 3 }] }] });
  assert.equal(s.get("a")!.stale, false, "at its timeout, not past it");
  s.apply({ updates: [{ timestamp: at(5), values: [{ path: "c", value: 3 }] }] });
  assert.equal(s.get("a")!.stale, true, "the stream has moved on 5 s and it has not");
  assert.equal(s.get("a")!.value, 1, "its last value is kept");
  assert.equal(s.get("b")!.stale, false, "no timeout in its metadata: its age says nothing");
  s.apply({ updates: [{ timestamp: at(6), values: [{ path: "a", value: 4 }] }] });
  assert.equal(s.get("a")!.stale, false, "read again");
  s.apply({ updates: [{ timestamp: at(1), values: [{ path: "a", value: 5 }] }] });
  assert.equal(s.get("a")!.stale, true, "a reading that arrives already older than its timeout");
  s.apply({ updates: [{ values: [{ path: "a", value: 6 }] }] });
  assert.equal(s.get("a")!.stale, false, "a reading with no timestamp has no age");
});

test("keep: values outside the patterns are dropped, and the listeners told", () => {
  const s = vesselStore();
  s.apply({ updates: [{ values: [{ path: "tanks.fuel.0.currentLevel", value: 0.5 }, { path: "navigation.speedOverGround", value: 3 }, { path: "propulsion.port.revolutions", value: 30 }] }] });
  const seen: string[][] = [];
  const stop = s.subscribe((changed) => seen.push([...changed]));
  s.keep(["tanks.*", "propulsion.*.revolutions"]);
  assert.deepEqual(s.paths(), ["propulsion.port.revolutions", "tanks.fuel.0.currentLevel"]);
  assert.deepEqual(seen, [["navigation.speedOverGround"]]);
  stop();
  s.keep([]);
  assert.deepEqual(s.paths(), []);
  assert.equal(seen.length, 1, "unsubscribed");
});

test("deltas that are not this store's shape are passed over, not thrown on", () => {
  const s = vesselStore();
  const bad = { updates: [{ values: [{ path: 3, value: 1 }], meta: [{ path: "x", value: "units" }] }] } as unknown as Parameters<typeof s.apply>[0];
  assert.deepEqual(s.apply(bad), []);
  assert.deepEqual(s.apply({}), []);
  assert.equal(s.meta("x"), undefined);
});
