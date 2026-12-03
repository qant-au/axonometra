import assert from "node:assert/strict";
import { test } from "node:test";
import type { GearSpec } from "../hull/gear.ts";
import { bottomPoint, type FoilSpec, type Vec3 } from "../hull/parts.ts";
import { sheerAt } from "../hull/sections.ts";
import { EXAMPLE_VESSELS } from "../plans/examples.ts";
import { gearCheck, rudderShares, RULES, tipGap, type GearFinding } from "./gear-check.ts";
import { vesselShells } from "./shell.ts";
import type { VesselSpec } from "./spec.ts";

// The 6.5 m plate boat, with a keel of her gear under her down to 0.81 m: her own bottom is her keel line otherwise.
// (A keel of her hull's own recipe would make her a sailing hull to the rules for her rudders.)
const boat = EXAMPLE_VESSELS["fishing-boat-6.5m"].spec;
const body = vesselShells(boat)[0].open.body;
const keel: FoilSpec = { root: [3.2, -0.36, 0], rootChord: 1.2, tipChord: 0.9, span: 0.45 };
const bottom = (x: number, off: number) => bottomPoint(body, x, off)!.point[1];
const propeller = { diameter: 0.34, blades: 3 };
// a propeller to port of her centre line is left-handed
const shaft = (z: number) => ({ hub: [0.45, -0.58, z] as Vec3, angle: 10, length: 1.8, diameter: 0.03, propeller: z < 0 ? { ...propeller, hand: "left" as const } : propeller });
const rudder = (z: number) => ({ root: [0.2, bottom(0.1, z), z] as Vec3, rootChord: 0.28, tipChord: 0.2, span: 0.4 });
const fin = (side: -1 | 1) => ({ root: [3.2, bottom(3, 0.55), side * 0.55] as Vec3, rootChord: 0.4, tipChord: 0.28, span: 0.3, direction: side * 60, travel: 25 });
const GEAR: GearSpec = {
  shafts: [shaft(-0.35), shaft(0.35)],
  rudders: [rudder(-0.35), rudder(0.35)],
  thrusters: [{ x: 4.6, y: -0.14, diameter: 0.125 }],
  fins: [fin(-1), fin(1)],
  fittings: [
    { kind: "intake", where: { x: 2.6, off: 0.4 }, diameter: 0.05 },
    { kind: "discharge", where: { x: 1, y: 0.25, side: 1 }, diameter: 0.04 },
    { kind: "transducer", where: { x: 1.3, off: 0 }, diameter: 0.07 },
  ],
  sonars: [{ x: 3.9, off: 0, diameter: 0.15, stroke: 0.3, trunk: 0.4 }],
  seaChests: [{ x: 2.4, off: -0.35, length: 0.3, width: 0.2, height: 0.15 }],
  windows: [{ x: 3, y: 0.5, side: 1, width: 0.6, height: 0.2 }, { x: 2, y: 0.5, side: -1, width: 0.2, height: 0.2, round: true }],
};
const check = (gear: GearSpec, more: Partial<VesselSpec> = {}) => gearCheck({ ...boat, gear: { keels: [keel], ...gear }, ...more });
const named = (fs: GearFinding[]) => fs.map((f) => `${f.group} ${f.index} ${f.problem}${f.other ? ` ${f.other.group} ${f.other.index}` : ""}`);
const near = (a: number | undefined, b: number, eps: number, what: string) => assert.ok(a !== undefined && Math.abs(a - b) <= eps, `${what}: ${a} against ${b}`);

test("gear check: gear that is where it can be has nothing said of it, and a vessel without gear nothing at all", () => {
  assert.deepEqual(gearCheck(boat), []);
  assert.deepEqual(check({}), []);
  assert.deepEqual(named(check(GEAR)), []);
});

test("gear check: a part put where she has no skin for it is named", () => {
  const off = check({
    pods: [{ x: 1, off: 5, drop: 0.3, length: 0.6, diameter: 0.16, propeller }],
    thrusters: [{ x: 4.5, y: -2, diameter: 0.11 }],
    fittings: [{ kind: "intake", where: { x: 2, off: 5 }, diameter: 0.05 }],
    sonars: [{ x: 9, off: 0, diameter: 0.15, stroke: 0.3, trunk: 0.4 }],
    seaChests: [{ x: 2.4, off: 5, length: 0.3, width: 0.2, height: 0.15 }],
    windows: [{ x: 9, y: 0.5, side: 1, width: 0.6, height: 0.2 }, { x: 3, y: 5, side: 1, width: 0.6, height: 0.2 }],
  });
  assert.deepEqual(named(off).filter((n) => n.endsWith("nowhere")), ["pods 0 nowhere", "thrusters 0 nowhere", "fittings 0 nowhere", "sonars 0 nowhere", "seaChests 0 nowhere", "windows 0 nowhere"]);
  // a window above her deck edge is said to be that; one past her bow has no side to be in
  assert.deepEqual(named(off).filter((n) => n.startsWith("windows")), ["windows 0 nowhere", "windows 1 deck"]);
});

test("gear check: a propeller's tips are measured from her bottom, across her sections", () => {
  const disc = (y: number, angle = 0) => ({ group: "shafts" as const, index: 0, hub: [1, y, 0.35] as Vec3, angle, diameter: 0.34 });
  const over = bottom(1, 0.35);
  // under a bottom that rises outboard, the nearest of her is inboard of the tip, and nearer than straight up
  const gap = tipGap(body, disc(over - 0.17 - 0.1));
  assert.ok(gap > 0.05 && gap <= 0.1 + 1e-9, `a tenth of a metre under her: ${gap}`);
  assert.ok(tipGap(body, disc(over - 0.17 - 0.2)) > gap, "further under, further off");
  assert.ok(tipGap(body, disc(over - 0.1)) < 0, "a tip inside her");
  assert.equal(tipGap(body, { ...disc(-0.5), hub: [-0.6, -0.5, 0.4] }), Infinity, "a sterndrive's, aft of her transom, has none of her over it");
  // touching her, or through her, is said; clear of her is not
  const at = (y: number) => named(check({ shafts: [{ ...shaft(0.35), hub: [0.45, y, 0.35] }] }));
  assert.deepEqual(at(bottom(0.45, 0.35) - 0.1), ["shafts 0 tips"]);
  assert.deepEqual(at(-0.58), []);
  const found = check({ shafts: [{ ...shaft(0.35), hub: [0.45, bottom(0.45, 0.35) - 0.1, 0.35] }] })[0];
  assert.ok(found.measured! < 0 && found.needs === 0.05, "a small propeller's tips are held 50 mm off her");
  // clear of her and still too near: a tenth of its diameter, and never under 50 mm
  const close = check({ shafts: [{ ...shaft(0.35), hub: [0.45, bottom(0.45, 0.35) - 0.17 - 0.04, 0.35] }] });
  assert.deepEqual(named(close), ["shafts 0 tips"]);
  assert.ok(close[0].measured! > 0 && close[0].measured! < 0.05);
  const large = { ...shaft(0.35), hub: [0.45, bottom(0.45, 0.35) - 0.35 - 0.065, 0.35] as Vec3, propeller: { diameter: 0.7, blades: 4 } };
  const under = gearCheck({ ...boat, foils: [{ ...keel, span: 1 }], gear: { shafts: [large] } });
  assert.deepEqual(named(under), ["shafts 0 tips"]);
  near(under[0].needs, RULES.tips * 0.7, 1e-9, "a large one's by its diameter");
});

test("gear check: a shaft's propeller and a pod stay above her keel line; a sterndrive's leg is below her by its nature", () => {
  // without her keel her own bottom is her keel line, and any propeller under it is below that
  const bare = gearCheck({ ...boat, gear: { shafts: [shaft(0.35)] } });
  assert.deepEqual(named(bare), ["shafts 0 keel"]);
  near(bare[0].measured, -0.58 - 0.17 * Math.cos((10 * Math.PI) / 180) + 0.36, 2e-3, "how far above her keel line its lowest tip is: below it");
  assert.deepEqual(named(check({ shafts: [shaft(0.35)] })), [], "with her keel deeper than it");
  const pod = { x: 1.2, off: 0.5, drop: 0.25, length: 0.5, diameter: 0.14, propeller: { diameter: 0.26, blades: 4 } };
  assert.deepEqual(named(check({ pods: [pod] })), []);
  assert.deepEqual(named(check({ pods: [{ ...pod, drop: 0.5 }] })), ["pods 0 keel"], "a pod deeper than her keel");
  assert.deepEqual(named(gearCheck({ ...boat, gear: { legs: [{ at: [0, -0.1, 0.5], drop: 0.4, reach: 0.5, propeller }] } })), []);
  // a leg a recipe puts under her, forward of her transom, has her over it: it is held above her keel line as a shaft's propeller is
  const under = { at: [2.4, bottom(2.4, 0), 0] as Vec3, drop: 0.3, reach: 0.25, propeller };
  assert.deepEqual(named(gearCheck({ ...boat, gear: { legs: [under] } })), ["legs 0 keel"]);
  assert.deepEqual(named(check({ legs: [{ ...under, at: [2, bottom(2, 0.4), 0.4] }] })), []);
});

test("gear check: a fin stays inside her beam and above her keel line through the whole of its travel", () => {
  assert.deepEqual(named(check({ fins: [fin(1)] })), []);
  const long = check({ fins: [{ ...fin(1), span: 0.9 }] });
  assert.deepEqual(named(long), ["fins 0 beam"]);
  assert.ok(long[0].measured! > long[0].needs! && Math.abs(long[0].needs! - 1.225) < 1e-3, `past her beam: ${long[0].measured} against ${long[0].needs}`);
  // one that hangs straight down to just above her keel line reaches below it when it is turned: its trailing edge swings down
  const down = { ...fin(1), direction: 0, root: [3.2, bottom(3, 0.55), 0.55] as Vec3, span: 0.81 + bottom(3, 0.55) - 0.005 };
  assert.deepEqual(named(check({ fins: [{ ...down, travel: 0 }] })), []);
  assert.deepEqual(named(gearCheck({ ...boat, gear: { fins: [{ ...down, travel: 0 }] } })), ["fins 0 draft"], "without her keel it is below her");
  const swept = { ...down, direction: 20, span: (0.81 + bottom(3, 0.55) - 0.02) / Math.cos((20 * Math.PI) / 180) };
  assert.deepEqual(named(check({ fins: [{ ...swept, travel: 0 }] })), []);
  assert.deepEqual(named(check({ fins: [{ ...swept, travel: 40 }] })), ["fins 0 draft"]);
});

test("gear check: two parts that take some of the same space are named once, the later against the earlier", () => {
  // a rudder standing in its propeller's disc; a transducer where the sonar lowers; a fitting in a sea chest
  assert.deepEqual(named(check({ shafts: [shaft(0.35)], rudders: [{ ...rudder(0.35), root: [0.6, bottom(0.5, 0.35), 0.35] }] })), ["rudders 0 clash shafts 0"]);
  const sonar = { x: 3.9, off: 0, diameter: 0.15, stroke: 0.3, trunk: 0.4 };
  assert.deepEqual(named(check({ fittings: [{ kind: "intake", where: { x: 3.9, off: 0.05 }, diameter: 0.07 }], sonars: [sonar] })), ["sonars 0 clash fittings 0"]);
  assert.deepEqual(named(check({ fittings: [{ kind: "intake", where: { x: 2.4, off: -0.35 }, diameter: 0.05 }], seaChests: GEAR.seaChests })), ["seaChests 0 clash fittings 0"]);
  // a sonar takes the room of its whole travel: a fin's tip under it is clear of it up, and in its way down
  const under = { root: [4.1, bottom(3.9, 0) - 0.12, -0.3] as Vec3, rootChord: 0.4, tipChord: 0.4, span: 0.6, direction: 90 };
  assert.deepEqual(named(check({ sonars: [sonar], rudders: [under] })), ["sonars 0 clash rudders 0"]);
  assert.deepEqual(named(check({ sonars: [{ ...sonar, stroke: 0.05 }], rudders: [under] })), []);
  // a shaft is measured along its own line, not by a box round the whole of it: a fitting under its high end is clear
  assert.deepEqual(named(check({ shafts: [shaft(0.35)], fittings: [{ kind: "transducer", where: { x: 0.9, off: 0.35 }, diameter: 0.07 }] })), []);
});

test("gear check: intakes under water, discharges above it and aft of every intake and sea chest on their hull", () => {
  const side = (kind: "intake" | "discharge", x: number, y: number) => ({ kind, where: { x, y, side: 1 as const }, diameter: 0.04 });
  assert.deepEqual(named(check({ fittings: [side("intake", 2, 0.1)] })), ["fittings 0 dry"]);
  assert.deepEqual(named(check({ fittings: [side("intake", 2, -0.01)] })), ["fittings 0 dry"], "not wholly under");
  assert.deepEqual(named(check({ fittings: [side("intake", 2, -0.1)] })), []);
  assert.deepEqual(named(check({ fittings: [side("discharge", 1, -0.1)] })), ["fittings 0 wet"]);
  assert.deepEqual(named(check({ fittings: [side("discharge", 1, 0.01)] })), ["fittings 0 wet"], "not wholly above");
  assert.deepEqual(named(check({ fittings: [side("intake", 2, -0.1), side("discharge", 3, 0.2), side("discharge", 1, 0.2)] })), ["fittings 1 forward fittings 0"]);
  assert.deepEqual(named(check({ fittings: [side("discharge", 2.3, 0.2)], seaChests: GEAR.seaChests })), ["fittings 0 forward seaChests 0"], "forward of the sea chest's aft end");
  assert.deepEqual(named(check({ fittings: [side("discharge", 2.2, 0.2)], seaChests: GEAR.seaChests })), []);
  assert.deepEqual(named(check({ fittings: [{ kind: "transducer", where: { x: 2, y: 0.3, side: 1 }, diameter: 0.07 }] })), [], "a transducer is neither");
});

test("gear check: a window is above her waterline and below her deck edge", () => {
  const w = { x: 3, y: 0.5, side: 1 as const, width: 0.6, height: 0.2 };
  assert.deepEqual(named(check({ windows: [w] })), []);
  assert.deepEqual(named(check({ windows: [{ ...w, y: 0.05 }] })), ["windows 0 water"]);
  // above the water is not enough: its foot stands the least published height above it
  const low = check({ windows: [{ ...w, y: 0.25 }] });
  assert.deepEqual(named(low), ["windows 0 water"]);
  near(low[0].measured, 0.15, 1e-9, "its foot above her waterline");
  assert.equal(low[0].needs, RULES.windowWater);
  assert.deepEqual(named(check({ windows: [{ ...w, y: 0.1 + RULES.windowWater }] })), []);
  const sheer = Math.min(sheerAt(body, 2.7)!, sheerAt(body, 3.3)!);
  const high = check({ windows: [{ ...w, y: sheer - 0.1 + 0.001 }] });
  assert.deepEqual(named(high), ["windows 0 deck"], "its head at her deck edge where that is lowest over it");
  assert.deepEqual(named(check({ windows: [{ ...w, y: sheer - 0.1 - 0.02 }] })), []);
  assert.deepEqual(named(check({ windows: [{ ...w, round: true, width: 0.3, y: 0.1 }] })), ["windows 0 water"], "a porthole by its diameter");
});

test("gear check: a catamaran's parts are measured on the hull they are on", () => {
  const cat: VesselSpec = { hull: { parametric: { hull: "catamaran", length: 12, beam: 6.7, hullBeam: 1.5, draft: 0.7, freeboard: 0.9 } }, open: { plating: 0.005, sole: 0.15, transom: { height: 0.635, width: 0.7 } } };
  const hulls = vesselShells(cat);
  const under = bottomPoint(hulls[0].open.body, 6, 0)!.point[1];
  const window = { x: 6, y: 0.4, side: 1 as const, width: 0.5, height: 0.2 };
  const intake = { kind: "intake" as const, where: { x: 6, off: 0 }, diameter: 0.05 };
  const discharge = { kind: "discharge" as const, where: { x: 7, y: 0.3, side: 1 as const }, diameter: 0.04 };
  assert.ok(under < -0.5, `her hulls draw ${-under} amidships`);
  // the same place on each hull is two places: nothing clashes, and a discharge is held aft of the intakes on its own hull only
  assert.deepEqual(named(gearCheck({ ...cat, gear: { windows: [window, { ...window, hull: 1 }], fittings: [intake, { ...discharge, hull: 1 }] } })), []);
  assert.deepEqual(named(gearCheck({ ...cat, gear: { fittings: [intake, discharge] } })), ["fittings 1 forward fittings 0"]);
  assert.deepEqual(named(gearCheck({ ...cat, gear: { windows: [window, window] } })), ["windows 1 clash windows 0"]);
  // a fin on her starboard hull reaches to her beam overall, not to that hull's own
  const fin = { root: [6, under + 0.1, 0.5] as Vec3, rootChord: 0.5, tipChord: 0.4, span: 0.5, direction: 90, hull: 1 };
  assert.deepEqual(named(gearCheck({ ...cat, gear: { fins: [fin] } })), ["fins 0 beam"]);
  assert.deepEqual(named(gearCheck({ ...cat, gear: { fins: [{ ...fin, direction: -90, root: [6, under + 0.1, -0.5] }] } })), [], "inboard of it, between her hulls");
});

test("gear check: a thruster's tunnel is a bore under her waterline and no longer than four bores", () => {
  const t = { x: 4.7, y: -0.15, diameter: 0.125 };
  assert.deepEqual(named(check({ thrusters: [t] })), []);
  const high = check({ thrusters: [{ ...t, y: -0.1 }] });
  assert.deepEqual(named(high), ["thrusters 0 shallow"]);
  near(high[0].measured, 0.1, 1e-9, "its centre under her waterline");
  near(high[0].needs, 0.125, 1e-9, "its bore");
  // further aft she is wider at its height: the tunnel is longer than its bore allows
  const long = check({ thrusters: [{ ...t, x: 4.3 }] });
  assert.deepEqual(named(long), ["thrusters 0 long"]);
  assert.ok(long[0].measured! > long[0].needs! && long[0].needs === 0.5, `${long[0].measured} against ${long[0].needs}`);
});

test("gear check: a sonar stands off the transducers of her other sounders", () => {
  const sonar = { x: 3.9, off: 0, diameter: 0.15, stroke: 0.3, trunk: 0.4 };
  const depth = (x: number) => ({ kind: "transducer" as const, where: { x, off: 0.2 }, diameter: 0.07 });
  const near2 = check({ fittings: [depth(1.3), depth(2)], sonars: [sonar] });
  assert.deepEqual(named(near2), ["sonars 0 near fittings 1"]);
  near(near2[0].measured, Math.hypot(1.9, 0.2), 1e-9, "from the nearer of them");
  assert.equal(near2[0].needs, RULES.sonarClear);
  assert.deepEqual(named(check({ fittings: [depth(1.3)], sonars: [sonar] })), []);
  // an intake is no sounder
  assert.deepEqual(named(check({ fittings: [{ ...depth(3), kind: "intake" }], sonars: [sonar] })), []);
});

test("gear check: two propellers abreast, one either side of her centre line, turn opposite ways", () => {
  const right = (z: number) => ({ ...shaft(z), propeller });
  assert.deepEqual(named(check({ shafts: [shaft(-0.35), shaft(0.35)] })), [], "the port one left-handed");
  assert.deepEqual(named(check({ shafts: [right(-0.35), right(0.35)] })), ["shafts 1 hand shafts 0"]);
  assert.deepEqual(named(check({ shafts: [shaft(-0.35), { ...right(0.35), propeller: { ...propeller, hand: "left" } }] })), ["shafts 1 hand shafts 0"], "both left-handed is the same fault");
  // one on her centre line is held to neither side, two on one side are not a pair, and nor are two of which one stands clear ahead
  assert.deepEqual(named(check({ shafts: [right(0), right(0.5)] })), []);
  assert.deepEqual(named(check({ shafts: [right(0.3), right(0.75)] })), []);
  assert.deepEqual(named(check({ shafts: [right(-0.35), { ...right(0.35), hub: [0.9, -0.58, 0.35] }] })), []);
  // a saildrive's beside a shaft's is a pair too; a unit with two propellers turns them against each other itself
  assert.deepEqual(named(check({ shafts: [right(-0.35)], saildrives: [{ x: 0.8, off: 0.35, drop: 0.25, propeller: { diameter: 0.3, blades: 3 } }] })), ["saildrives 0 hand shafts 0"]);
  const pod = (off: number, twin?: boolean) => ({ x: 1.2, off, drop: 0.25, length: 0.5, diameter: 0.14, propeller: { diameter: 0.26, blades: 4 }, twin });
  assert.deepEqual(named(check({ pods: [pod(-0.5), pod(0.5)] })), ["pods 1 hand pods 0"]);
  assert.deepEqual(named(check({ pods: [pod(-0.5, true), pod(0.5, true)] })), []);
});

test("gear check: a saildrive's propeller is held off her bottom and above her keel line, and one she has no bottom for is nowhere", () => {
  const saildrive = (drop: number, off = 0.2) => ({ x: 2, off, drop, propeller: { diameter: 0.4, blades: 3 } });
  assert.deepEqual(named(check({ saildrives: [saildrive(0.28)] })), []);
  const close = check({ saildrives: [saildrive(0.25)] });
  assert.deepEqual(named(close), ["saildrives 0 tips"]);
  assert.ok(close[0].measured! > 0 && close[0].measured! < 0.05 && close[0].needs === 0.05, `its tips ${close[0].measured} from her`);
  const deep = check({ saildrives: [saildrive(0.4)] });
  assert.deepEqual(named(deep), ["saildrives 0 keel"]);
  near(deep[0].needs, RULES.keel * 0.4, 1e-9, "above her keel line by its propeller's diameter");
  assert.deepEqual(named(check({ saildrives: [saildrive(0.28, 5)] })), ["saildrives 0 nowhere"]);
});

test("gear check: her rudders together are a share of her lateral plane, and none is deeper than its chord allows", () => {
  // her plane is her profile under water with her keel; a power boat's rudders are held to 3 % of it
  const [share] = rudderShares({ ...boat, gear: { keels: [keel], rudders: [rudder(0.35)] } });
  near(share.plane, 1.7362 + 1.05 * 0.45, 1e-3, "her profile and her keel");
  near(share.area, 0.24 * 0.4, 1e-9, "its mean chord by its span");
  near(share.least, RULES.rudder * share.plane, 1e-12, "the least");
  assert.deepEqual(named(check({ rudders: [rudder(0.35)] })), []);
  const small = check({ rudders: [{ ...rudder(0.35), span: 0.25 }] });
  assert.deepEqual(named(small), ["rudders 0 small"]);
  near(small[0].measured, 0.06, 1e-9, "what she has");
  near(small[0].needs, share.least, 1e-12, "what she needs");
  assert.deepEqual(named(check({ rudders: [{ ...rudder(-0.35), span: 0.25 }, { ...rudder(0.35), span: 0.25 }] })), [], "two are measured together");
  // a hull with foils of her own is a sailing hull's: 7 %, and the aftmost of them is her own rudder, named by no place in her gear
  const own: FoilSpec = { root: [0.4, bottom(0.4, 0), 0], rootChord: 0.3, tipChord: 0.2, span: 0.5 };
  const sloop = (gear: GearSpec) => gearCheck({ ...boat, foils: [keel, own], gear });
  const hers = sloop({});
  assert.deepEqual(named(hers), ["rudders -1 small"]);
  near(hers[0].measured, 0.125, 1e-9, "her own rudder");
  near(hers[0].needs, RULES.rudderSail * share.plane, 1e-9, "her plane has her keel and not her rudder");
  assert.deepEqual(named(sloop({ rudders: [rudder(0.35)] })), [], "with one of her gear beside it");
  assert.deepEqual(rudderShares({ ...boat, foils: [keel], gear: {} }), [], "a keel alone is no rudder");
  // deeper than 2.4 times its mean chord is narrow; a sailing hull's may be 3.5 times
  assert.deepEqual(named(check({ rudders: [{ ...rudder(0.35), span: 0.57 }] })), []);
  const narrow = check({ rudders: [{ ...rudder(0.35), span: 0.6 }] });
  assert.deepEqual(named(narrow), ["rudders 0 narrow"]);
  near(narrow[0].measured, 2.5, 1e-9, "its span over its mean chord");
  assert.equal(narrow[0].needs, RULES.rudderShape);
  const tall = (span: number): GearSpec => ({ rudders: [{ ...rudder(0.35), rootChord: 0.5, tipChord: 0.4, span }] });
  assert.deepEqual(named(gearCheck({ ...boat, foils: [keel], gear: tall(1.2) })), []);
  assert.deepEqual(named(gearCheck({ ...boat, foils: [keel], gear: tall(1.6) })), ["rudders 0 narrow"]);
});

test("gear check: a waterjet has the water at rest up to its mainshaft, a bottom that rises as its maker recommends, and nothing on her bottom ahead of its intake", () => {
  const jet = (z: number, y = -0.14) => ({ at: [0, y, z] as Vec3, coupling: 0.45, intake: 0.762, width: 0.386, aft: 0.609, height: 0.44, impeller: 0.215 });
  const bare = (gear: GearSpec) => gearCheck({ ...boat, gear });
  // the plate boat's bottom rises 18° everywhere
  assert.deepEqual(named(bare({ jets: [jet(-0.4), jet(0.4)] })), []);
  const high = bare({ jets: [jet(0.4, 0.05)] });
  assert.deepEqual(named(high), ["jets 0 high"]);
  assert.deepEqual([high[0].measured, high[0].needs], [0.05, 0]);
  assert.deepEqual(named(bare({ jets: [jet(5)] })), ["jets 0 nowhere"], "one she has no bottom for is said to be that, and nothing more");
  // her keel ends 1.238 m ahead of an intake on her centre line; one further forward, or a jet off her centre line, is clear of it
  const ahead = check({ jets: [jet(0)] });
  assert.deepEqual(named(ahead), ["jets 0 ahead keels 0"]);
  near(ahead[0].measured, 2 - 0.762, 1e-3, "her keel's trailing edge ahead of the intake");
  assert.equal(ahead[0].needs, RULES.jetAhead);
  assert.deepEqual(named(bare({ keels: [{ ...keel, root: [5, -0.36, 0] }], jets: [jet(0)] })), []);
  assert.deepEqual(named(check({ jets: [jet(0.4)] })), []);
  // a skin fitting ahead of it in the intake's own breadth is in its way; one beside that lane is not
  const intake = (off: number) => ({ kind: "intake" as const, where: { x: 1.5, off }, diameter: 0.05 });
  const fitting = check({ jets: [jet(0.4)], fittings: [intake(0.4)] });
  assert.deepEqual(named(fitting), ["jets 0 ahead fittings 0"]);
  assert.ok(fitting[0].measured! > 0.69 && fitting[0].measured! < 1.5 - 0.762, `to the fitting's head: ${fitting[0].measured}`);
  assert.deepEqual(named(check({ jets: [jet(0.4)], fittings: [intake(0.8)] })), []);
  // a catamaran's hull rises 20° from her centre line and more further out: an intake off it is on too steep a bottom, on either hull
  const cat: VesselSpec = { hull: { parametric: { hull: "catamaran", length: 12, beam: 6.7, hullBeam: 1.5, draft: 0.7, freeboard: 0.9 } }, open: { plating: 0.005, sole: 0.15, transom: { height: 0.635, width: 0.7 } } };
  assert.deepEqual(named(gearCheck({ ...cat, gear: { jets: [jet(0, -0.2), { ...jet(0, -0.2), hull: 1 }] } })), []);
  const steep = gearCheck({ ...cat, gear: { jets: [{ ...jet(0.3, -0.2), hull: 1 }] } });
  assert.deepEqual(named(steep), ["jets 0 rise"]);
  assert.ok(steep[0].measured! > 35 && steep[0].needs === RULES.jetRise[1], `${steep[0].measured}°`);
  // the example cruiser's floor is nearly flat at her centre line: too little, by the lower figure
  const flat = gearCheck({ ...EXAMPLE_VESSELS["planing-cruiser-12m"].spec, gear: { jets: [{ ...jet(0, -0.3), at: [0.1, -0.3, 0] }] } });
  assert.deepEqual(named(flat).filter((n) => n.includes("rise")), ["jets 0 rise"]);
  assert.ok(flat.find((f) => f.problem === "rise")!.measured! < 5 && flat.find((f) => f.problem === "rise")!.needs === RULES.jetRise[0]);
});
