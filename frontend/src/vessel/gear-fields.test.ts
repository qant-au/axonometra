import assert from "node:assert/strict";
import { test } from "node:test";
import type { GearSpec } from "../hull/gear.ts";
import type { ModuleField } from "../modules.ts";
import { noDetails, type VesselDetails } from "../wizard/details.ts";
import { vesselDefaults, vesselPlan } from "../wizard/flow.ts";
import { designFloat } from "./check.ts";
import { draftFields, gearFields, lieFields, readFields } from "./gear-fields.ts";
import { drivesOf, enginesOf, propellerReport } from "./gear-fit.ts";
import { vesselFloat } from "./load.ts";
import { applyReading, readHerData } from "./place.ts";
import type { VesselSpec } from "./spec.ts";

type Select = Extract<ModuleField, { kind: "select" }>;
type Check = Extract<ModuleField, { kind: "check" }>;
/** A hull type's boat from the wizard, her fields in a language, and the gear a choice in them hands back; with other gear, or another recipe, where one is given. Her draft's rows are beside them, with no reading. */
function fields(hull: string, change: Partial<ReturnType<typeof vesselDefaults>> = {}, gear?: GearSpec, language = "en", recipe: Partial<VesselSpec> = {}) {
  const plan = vesselPlan({ ...vesselDefaults(hull), ...change });
  const spec = { ...plan.vessel, ...(gear ? { gear } : {}), ...recipe };
  const got: GearSpec[] = [];
  const rows = gearFields(plan, spec, language, (g) => got.push(g));
  const select = (label: string) => rows.find((f): f is Select => f.kind === "select" && f.label === label);
  const selects = rows.filter((f): f is Select => f.kind === "select").map((f) => f.label);
  const texts = rows.filter((f) => f.kind === "text").map((f) => f.text);
  const tilts: boolean[] = [];
  const draftRows = draftFields(plan, spec, {}, language, (g) => got.push(g), (up) => tilts.push(up));
  const draft = draftRows.filter((f) => f.kind === "text").map((f) => f.text);
  return { plan, spec, rows, got, select, selects, texts, draftRows, draft, tilts };
}
const kinds = (gear: GearSpec) => drivesOf(gear).map((d) => d.kind);

test("gear fields: how each inboard drives her and what she carries, each as the gear on her says", () => {
  const { rows, select, texts, draftRows, draft } = fields("planing-cruiser");
  assert.deepEqual(rows.map((f) => f.kind), ["heading", "select", "select", "select", "select", "check", "button", "text", "text"]);
  const port = select("Drive: Port Engine")!;
  assert.deepEqual([port.value, port.options.map((o) => o.label)], ["shaft", ["Shaft", "V-Drive", "Sterndrive", "Saildrive", "Pod", "Waterjet"]]);
  assert.equal(select("Drive: Starboard Engine")!.value, "shaft");
  assert.deepEqual([select("Thrusters")!.value, select("Stabiliser Fins")!.value], ["none", "0"]);
  assert.equal(rows.find((f) => f.kind === "check")!.value, false);
  // each propeller with its hand against its engine's power, and her rudders against her lateral plane
  assert.equal(texts[0], "Propeller 1: 406 mm, left-handed. Her 21 kW engine's is 406 mm. Propeller 2: 406 mm, right-handed. Her 21 kW engine's is 406 mm.");
  assert.equal(texts[1], "Rudder area: 0.29 m², 3.5 % of her lateral plane of 8.38 m². The least is 0.25 m².");
  // her draft has its own rows: nothing of her lowers or tilts, so it is her draft as drawn against the one her owner stated
  assert.deepEqual(draftRows.map((f) => f.kind), ["heading", "text"]);
  assert.deepEqual([(draftRows[0] as { text: string }).text, draft[0]], ["Draft", "Draft as drawn: 1.00 m, to her keel. Stated: 0.75 m. She is drawn 0.25 m deeper."]);
  // an engine is named by where it stands: one alone by nothing, three by their side, four by their side and their place on it
  assert.deepEqual(fields("planing-cruiser", { engines: 1 }).selects.slice(0, 1), ["Drive"]);
  assert.deepEqual(fields("planing-cruiser", { engines: 3 }).selects.slice(0, 3), ["Drive: Port Engine", "Drive: Centre Engine", "Drive: Starboard Engine"]);
  assert.deepEqual(fields("planing-cruiser", { engines: 4 }).selects.slice(0, 4), ["Drive: Outer Port Engine", "Drive: Inner Port Engine", "Drive: Inner Starboard Engine", "Drive: Outer Starboard Engine"]);
  assert.deepEqual(fields("planing-cruiser", { engines: 4 }, undefined, "de").selects.slice(0, 2), ["Antrieb: Äußerer Motor Backbord", "Antrieb: Innerer Motor Backbord"]);
});

test("gear fields: a choice proposes her gear again with what is then asked, and the button with what she has", () => {
  const { rows, got, select, plan, spec } = fields("planing-cruiser");
  // one engine's drive is its own: a pod to port beside her starboard shaft, until the other is asked the same
  select("Drive: Port Engine")!.set("pod");
  assert.deepEqual(kinds(got[0]), ["shaft", "pod"]);
  const mixed = fields("planing-cruiser", {}, got[0]);
  assert.deepEqual([mixed.select("Drive: Port Engine")!.value, mixed.select("Drive: Starboard Engine")!.value], ["pod", "shaft"]);
  mixed.select("Drive: Starboard Engine")!.set("pod");
  assert.ok(mixed.got[0].pods?.length === 2 && !mixed.got[0].shafts);
  select("Thrusters")!.set("bow");
  assert.equal(got[1].thrusters?.length, 1);
  assert.equal(got[1].shafts?.length, 2, "what she had is kept: her shafts");
  select("Stabiliser Fins")!.set("4");
  assert.equal(got[2].fins?.length, 4);
  (rows.find((f) => f.kind === "check") as Check).set(true);
  assert.equal(got[3].sonars?.length, 1);
  (rows.find((f) => f.kind === "button") as Extract<ModuleField, { kind: "button" }>).onTap();
  assert.deepEqual(got[4], spec.gear, "proposed again, she has the gear the wizard gave her");
  // what was asked is read back from the gear, so the next choice keeps it; and taking one away takes it off her
  const next = gearFields(plan, { ...spec, gear: got[3] }, "en", (g) => got.push(g));
  assert.equal(next.find((f) => f.kind === "check")!.value, true);
  // her keel is deeper than her sonar reaches lowered, so her draft is her keel's either way; a boat with no keel under her draws more with it down
  assert.equal(fields("planing-cruiser", {}, got[3]).draft[0], "Draft now: 1.00 m, to her keel. Now: sonar up. With everything up: 1.00 m, to her keel. Stated: 0.75 m. She is drawn 0.25 m deeper. With everything down: 1.00 m.");
  const deep = fields("semi-displacement-cruiser", { engine: "inboard", engines: 1 });
  (deep.rows.find((f) => f.kind === "check") as Check).set(true);
  const fitted = fields("semi-displacement-cruiser", { engine: "inboard", engines: 1 }, deep.got[0]);
  assert.equal(fitted.draft[0], "Draft now: 1.20 m, to her hull. Now: sonar up. With everything up: 1.20 m, to her hull. That is the draft stated. With everything down: 1.45 m.");
  // her plan's switch lowers it: her recipe has it down, her draft now is to it, and proposing her gear again leaves it down
  assert.deepEqual(fitted.draftRows.map((f) => f.kind), ["heading", "check", "text"]);
  const lower = fitted.draftRows[1] as Check;
  assert.deepEqual([lower.label, lower.value], ["Sonar lowered", false]);
  lower.set(true);
  assert.deepEqual(fitted.got[0], { ...deep.got[0], sonars: [{ ...deep.got[0].sonars![0], deployed: 1 }] });
  const down = fields("semi-displacement-cruiser", { engine: "inboard", engines: 1 }, fitted.got[0]);
  assert.equal(down.draft[0], "Draft now: 1.45 m, to her sonar. Now: sonar down. With everything up: 1.20 m, to her hull. That is the draft stated. With everything down: 1.45 m.");
  assert.equal(fields("semi-displacement-cruiser", { engine: "inboard", engines: 1 }, fitted.got[0], "de").draft[0], "Tiefgang jetzt: 1.45 m, bis zum Sonar. Jetzt: Sonar unten. Alles oben: 1.20 m, bis zum Rumpf. Das ist der angegebene Tiefgang. Alles unten: 1.45 m.");
  (down.rows.find((f) => f.kind === "button") as Extract<ModuleField, { kind: "button" }>).onTap();
  assert.deepEqual(down.got[0], fitted.got[0]);
  const raise = down.draftRows[1] as Check;
  assert.equal(raise.value, true);
  raise.set(false);
  assert.deepEqual(down.got[1], deep.got[0], "raised again, her recipe says nothing of it");
  (next.find((f) => f.kind === "select" && f.label === "Thrusters") as Select).set("both");
  assert.ok(got[5].sonars?.length === 1 && got[5].thrusters!.length >= 1);
  (next.find((f) => f.kind === "check") as Check).set(false);
  assert.equal(got[6].sonars, undefined);
});

test("gear fields: a boat with no inboards is asked no drive, a catamaran neither thrusters, fins nor a sonar, and a unit with two propellers has no hand", () => {
  const outboards = fields("fishing-boat-6.5m");
  assert.deepEqual(outboards.rows.map((f) => f.kind), ["heading", "select", "select", "check", "button"]);
  assert.deepEqual(outboards.selects, ["Thrusters", "Stabiliser Fins"]);
  const cat = fields("catamaran");
  assert.deepEqual(cat.rows.map((f) => f.kind), ["heading", "select", "select", "button", "text", "text"]);
  assert.deepEqual([cat.select("Drive: Port Engine")!.value, cat.select("Drive: Starboard Engine")!.value], ["shaft", "shaft"]);
  assert.equal(cat.texts[1], "Rudder area in her port hull: 0.28 m², 3.5 % of her lateral plane of 7.87 m². The least is 0.24 m². Rudder area in her starboard hull: 0.28 m², 3.5 % of her lateral plane of 7.87 m². The least is 0.24 m².");
  // the plate boat's one inboard is on a V-drive; asked a sterndrive, its leg's two propellers and no rudder line, as it steers her
  const vee = fields("fishing-boat-6.5m", { engine: "inboard", engines: 1 });
  assert.equal(vee.select("Drive")!.value, "vee");
  vee.select("Drive")!.set("sterndrive");
  const stern = fields("fishing-boat-6.5m", { engine: "inboard", engines: 1 }, vee.got[0]);
  assert.equal(stern.select("Drive")!.value, "sterndrive");
  assert.deepEqual(stern.texts, ["Propeller 1: 406 mm, two turning opposite ways. Her 21 kW engine's is 406 mm."]);
  // a propeller no inboard of hers turns is said by its size alone
  const legs = stern.spec.gear!.legs!;
  const spare = { ...stern.spec, gear: { legs: [...legs, { ...legs[0], engine: undefined, propeller: { diameter: 0.3, blades: 3 } }] } };
  assert.deepEqual(propellerReport(spare, enginesOf(stern.plan)).map((p) => [p.diameter, p.hand, p.kw, p.asks]), [[0.406, "both", 21, 0.406], [0.3, "both", null, null]]);
  assert.match(fields("fishing-boat-6.5m", { engine: "inboard", engines: 1 }, spare.gear).texts[0], /Propeller 2: 300 mm, two turning opposite ways\.$/);
  // a sloop's own rudder is measured as a sailing hull's is
  const sloop = fields("fin-keel-sloop", { engine: "inboard", engines: 1 });
  assert.equal(sloop.select("Drive")!.value, "saildrive");
  assert.equal(sloop.texts[1], "Rudder area: 0.42 m², 9.9 % of her lateral plane of 4.28 m². The least is 0.30 m².");
  assert.equal(fields("fin-keel-sloop", { engine: "inboard", engines: 1 }, undefined, "de").texts[1], "Ruderfläche: 0.42 m², 9.9 % ihres Lateralplans von 4.28 m². Mindestens nötig sind 0.30 m².");
});

test("gear fields: what the gear check finds, each in a sentence of its own, in English or German", () => {
  const gear: GearSpec = {
    shafts: [{ hub: [1, -0.5, 0], angle: 10, length: 1.5, diameter: 0.03, propeller: { diameter: 0.4, blades: 3 } }],
    fittings: [
      { kind: "intake", where: { x: 6, off: 0.3 }, diameter: 0.05 },
      { kind: "discharge", where: { x: 8, y: -0.1, side: 1 }, diameter: 0.05 },
    ],
    windows: [{ x: 6, y: 0.25, side: 1, width: 0.3, height: 0.3, round: true }],
  };
  const { rows, texts, select } = fields("planing-cruiser", {}, gear);
  assert.equal(rows.filter((f) => f.kind === "heading").map((f) => f.text)[1], "Gear Check");
  // her one shaft names no engine: it is taken to be the first's, and the other has no drive, which comes before what the check finds
  const port = select("Drive: Starboard Engine")!;
  assert.deepEqual([select("Drive: Port Engine")!.value, port.value, port.options.at(-1)], ["shaft", "none", { id: "none", label: "None" }]);
  const found = texts.slice(1);
  assert.equal(found[0], "Starboard Engine has no drive. Where proposing her gear again gives it none, her hull has no place there for any kind of drive");
  assert.match(found[1], /^Shaft 1: its propeller's tips are \d+ mm from her bottom, and need 50 mm$|^Shaft 1: its propeller cuts into her bottom$/);
  assert.ok(found.includes("Discharge 2 is not above her waterline"), found.join(" | "));
  assert.ok(found.includes("Discharge 2 is forward of Intake 1"), found.join(" | "));
  assert.ok(found.includes("Window 1: its foot is 0.10 m above her waterline, and needs 0.20 m"), found.join(" | "));
  const de = fields("planing-cruiser", {}, gear, "de-AT");
  assert.deepEqual(de.rows.filter((f) => f.kind === "heading").map((f) => f.text), ["Ausrüstung am Rumpf", "Prüfung der Ausrüstung"]);
  assert.ok(de.texts.includes("Auslass 2 liegt vor Seewassereinlass 1") && de.texts.includes("Fenster 1: die Unterkante liegt 0.10 m über der Wasserlinie, nötig sind 0.20 m"), de.texts.join(" | "));
  assert.ok(de.texts.includes("Motor Steuerbord hat keinen Antrieb. Bleibt es nach einem neuen Vorschlag dabei, bietet ihr Rumpf dort für keine Antriebsart Platz"), de.texts.join(" | "));
  // with this gear nothing reaches below her hull
  assert.deepEqual([(de.draftRows[0] as { text: string }).text, de.draft[0]], ["Tiefgang", "Tiefgang wie gezeichnet: 0.75 m, bis zum Rumpf. Das ist der angegebene Tiefgang."]);
  assert.equal(fields("planing-cruiser", {}, undefined, "de").draft[0], "Tiefgang wie gezeichnet: 1.00 m, bis zum Kiel. Angegeben: 0.75 m. Gezeichnet ist sie 0.25 m tiefer.");
  // one engine alone is named by nothing
  assert.equal(fields("planing-cruiser", { engines: 1 }, { fittings: gear.fittings }).texts.find((t) => t.includes("no drive")), "Her engine has no drive. Where proposing her gear again gives it none, her hull has no place there for any kind of drive");
});

test("gear fields: hands, rudders and waterjets in the gear check's sentences", () => {
  const propeller = { diameter: 0.4, blades: 3 };
  const shaft = (z: number) => ({ hub: [1, -0.85, z] as [number, number, number], angle: 10, length: 1.5, diameter: 0.03, propeller });
  const jet = { at: [0.1, 0.05, 0] as [number, number, number], coupling: 0.45, intake: 0.762, width: 0.386, aft: 0.609, height: 0.44, impeller: 0.215 };
  const gear: GearSpec = {
    shafts: [shaft(-0.6), shaft(0.6)],
    rudders: [{ root: [0.6, -0.45, 0.6], rootChord: 0.1, tipChord: 0.1, span: 0.5 }],
    jets: [jet],
    fittings: [{ kind: "transducer", where: { x: 2, off: 0 }, diameter: 0.07 }],
  };
  const en = fields("planing-cruiser", {}, gear).texts;
  const has = (texts: (string | undefined)[], pattern: RegExp) => assert.ok(texts.some((t) => pattern.test(t ?? "")), `${pattern}: ${texts.join(" | ")}`);
  has(en, /^Shaft 2 and Shaft 1 turn the same way; side by side they should turn opposite ways$/);
  has(en, /^Rudder 1: her rudders together are 0\.05 m², and the least for her lateral plane is 0\.\d\d m²$/);
  has(en, /^Rudder 1 is 5\.0 times as deep as it is wide; more than 2\.4 is to be avoided$/);
  has(en, /^Waterjet 1: its shaft is 0\.05 m above her waterline at rest; the water must reach it$/);
  has(en, /^Waterjet 1: her bottom rises \d\.\d° across its intake; 10° to 25° is recommended$/);
  has(en, /^Waterjet 1: Transducer 1 stands 1\.\d\d m ahead of its intake; her bottom should be clear for 2\.00 m$/);
  const de = fields("planing-cruiser", {}, gear, "de").texts;
  has(de, /^Welle 2 und Welle 1 drehen gleich herum; nebeneinander sollen sie gegenläufig drehen$/);
  has(de, /^Ruder 1: ihre Ruder haben zusammen 0\.05 m², für ihren Lateralplan sind mindestens 0\.\d\d m² nötig$/);
  has(de, /^Ruder 1 ist 5\.0-mal so tief wie breit; mehr als 2\.4 ist zu vermeiden$/);
  has(de, /^Wasserstrahlantrieb 1: die Welle liegt in Ruhe 0\.05 m über der Wasserlinie; das Wasser muss sie erreichen$/);
  has(de, /^Wasserstrahlantrieb 1: ihr Boden steigt über dem Einlass um \d\.\d°; empfohlen sind 10° bis 25°$/);
  has(de, /^Wasserstrahlantrieb 1: Geber 1 steht 1\.\d\d m vor dem Einlass; ihr Boden soll 2\.00 m weit frei sein$/);
  // a hull's own rudder is no part of her gear: it is named as hers
  const keel = { root: [5.6, -0.5, 0] as [number, number, number], rootChord: 1.1, tipChord: 0.75, span: 1.2 };
  const small = { root: [1.4, -0.35, 0] as [number, number, number], rootChord: 0.2, tipChord: 0.2, span: 0.4 };
  const own = fields("fin-keel-sloop", { engine: "inboard", engines: 1 }, undefined, "en", { foils: [keel, small] }).texts;
  has(own, /^Her own rudder: her rudders together are 0\.08 m², and the least for her lateral plane is 0\.\d\d m²$/);
  has(fields("fin-keel-sloop", { engine: "inboard", engines: 1 }, undefined, "de", { foils: [keel, small] }).texts, /^Ihr eigenes Ruder: ihre Ruder haben zusammen 0\.08 m²/);
});

test("lie fields: her heel and her trim as measured beside what her load gives, and the switch that draws them", () => {
  const plan = vesselPlan(vesselDefaults("planing-cruiser"));
  const spec = plan.vessel as VesselSpec;
  const states = (readings: Record<string, number>) => Object.fromEntries(Object.entries(readings).map(([path, value], i) => [`sensor.s${i}`, { attributes: { signalk_path: path, signalk_value: value } }]));
  const shown: boolean[] = [];
  const rows = (b: unknown, readings: Record<string, number> = {}, language = "en") => lieFields(b, spec, states(readings), language, (on) => shown.push(on));
  const texts = (r: ModuleField[]) => r.filter((f) => f.kind === "text").map((f) => f.text);

  // masses off and nothing measured: neither is known, and she is drawn level
  let r = rows(plan);
  assert.deepEqual(r.map((f) => f.kind), ["heading", "check", "text"]);
  const check = r[1] as Check;
  assert.deepEqual([(r[0] as { text: string }).text, check.label, check.value], ["Heel And Trim", "Show her heel and trim in 3D", true]);
  assert.deepEqual(texts(r), ["Heel: not known. Her data has no reading of it and masses are not calculated, so she is drawn upright. Trim: not known. Her data has no reading of it and masses are not calculated, so she is drawn level."]);
  check.set(false);
  assert.deepEqual(shown, [false]);
  // measured: a list of 3.2 degrees to starboard, her bow up by 0.8; how deep she floats is said to be assumed
  r = rows(plan, { "navigation.attitude.roll": 0.0559, "navigation.attitude.pitch": 0.014 });
  assert.deepEqual(texts(r), ["Heel: 3.2° to starboard, measured. Trim: 0.8° by the stern, measured.", "How deep she floats is not in her data: the water is drawn at her design waterline."]);
  assert.deepEqual(texts(rows(plan, { "navigation.attitude.roll": -0.0559, "navigation.attitude.pitch": -0.014 }))[0], "Heel: 3.2° to port, measured. Trim: 0.8° by the bow, measured.");
  // an angle that rounds to nothing is upright, or level; one of the two measured alone
  assert.deepEqual(texts(rows(plan, { "navigation.attitude.roll": 0.0004, "navigation.attitude.pitch": -0.0004 }))[0], "Heel: upright, measured. Trim: level, measured.");
  assert.deepEqual(texts(rows(plan, { "navigation.attitude.roll": 0.1 }))[0], "Heel: 5.7° to starboard, measured. Trim: not known. Her data has no reading of it and masses are not calculated, so she is drawn level.");

  // masses on: what her load gives beside what is measured, and by itself where nothing is
  const loaded = { ...plan, settings: { ...plan.settings, mass: true } };
  const { attitude } = vesselFloat(loaded, spec);
  const degrees = (v: number) => (Math.round(((Math.abs(v) * 180) / Math.PI) * 10) / 10).toFixed(1);
  const heel = Number(degrees(attitude.heel)) ? `${degrees(attitude.heel)}° to ${attitude.heel < 0 ? "port" : "starboard"}` : "upright";
  const trim = Number(degrees(attitude.trim)) ? `${degrees(attitude.trim)}° by the ${attitude.trim < 0 ? "stern" : "bow"}` : "level";
  assert.deepEqual(texts(rows(loaded)), [`Heel: ${heel}, from her load. Her data has no reading of it. Trim: ${trim}, from her load. Her data has no reading of it.`]);
  assert.deepEqual(texts(rows(loaded, { "navigation.attitude.roll": 0.0559, "navigation.attitude.pitch": 0.014 })), [
    `Heel: 3.2° to starboard, measured. From her load: ${heel}. Trim: 0.8° by the stern, measured. From her load: ${trim}.`,
    "How deep she floats is not in her data: the water is drawn through the middle of her length, at the height her load puts it.",
  ]);
  // the plan's switch off: the box is unticked, and what is read is still told
  r = rows({ ...plan, settings: { ...plan.settings, upright: true } }, { "navigation.attitude.roll": 0.0559 });
  assert.deepEqual([(r[1] as Check).value, texts(r)[0].startsWith("Heel: 3.2° to starboard, measured.")], [false, true]);
  // in German
  r = rows(plan, { "navigation.attitude.roll": 0.0559, "navigation.attitude.pitch": 0.014 }, "de");
  assert.deepEqual([(r[0] as { text: string }).text, (r[1] as Check).label, ...texts(r)], ["Krängung und Trimm", "Krängung und Trimm in 3D zeigen", "Krängung: 3.2° nach Steuerbord, gemessen. Trimm: 0.8° hecklastig, gemessen.", "Wie tief sie eintaucht, steht nicht in ihren Daten: das Wasser wird auf ihrer Konstruktionswasserlinie gezeichnet."]);
});

test("draft fields: her draft follows her outboards, down or tilted, by their reading or her plan's switch", () => {
  const plan = vesselPlan(vesselDefaults("fishing-boat-6.5m"));
  const spec = plan.vessel as VesselSpec;
  const tilts: boolean[] = [];
  const rows = (b: unknown, states: Parameters<typeof draftFields>[2] = {}, language = "en") => draftFields(b, spec, states, language, () => assert.fail("she has no sonar"), (up) => tilts.push(up));
  const text = (r: ModuleField[]) => r.filter((f) => f.kind === "text").map((f) => f.text)[0];

  // her two outboards are down: she draws to their skegs, and with them up to her hull, which is the draft stated
  let r = rows(plan);
  assert.deepEqual(r.map((f) => f.kind), ["heading", "check", "text"]);
  const check = r[1] as Check;
  assert.deepEqual([check.label, check.value], ["Outboards tilted up, where no reading says how far", false]);
  assert.equal(text(r), "Draft now: 0.80 m, to her outboards. Now: outboards down. With everything up: 0.36 m, to her hull. That is the draft stated. With everything down: 0.80 m.");
  check.set(true);
  assert.deepEqual(tilts, [true]);
  // her plan's switch tilts them up
  const up = { ...plan, settings: { ...plan.settings, outboards_up: true } };
  r = rows(up);
  assert.equal((r[1] as Check).value, true);
  assert.equal(text(r), "Draft now: 0.36 m, to her hull. Now: outboards tilted up. With everything up: 0.36 m, to her hull. That is the draft stated. With everything down: 0.80 m.");
  assert.equal(text(rows(up, {}, "de")), "Tiefgang jetzt: 0.36 m, bis zum Rumpf. Jetzt: Außenborder hochgeklappt. Alles oben: 0.36 m, bis zum Rumpf. Das ist der angegebene Tiefgang. Alles unten: 0.80 m.");
  assert.equal(text(rows(plan, {}, "de")), "Tiefgang jetzt: 0.80 m, bis zu den Außenbordern. Jetzt: Außenborder unten. Alles oben: 0.36 m, bis zum Rumpf. Das ist der angegebene Tiefgang. Alles unten: 0.80 m.");

  // a reading of each one's tilt rules over the switch: the one least tilted is the one she draws to
  const ids = plan.floors.flatMap((f) => f.furniture.filter((i) => i.type.includes("outboard")).map((i) => i.id));
  const linked = { ...up, floors: plan.floors.map((f) => ({ ...f, furniture: f.furniture.map((i) => (ids.includes(i.id) ? { ...i, binds: { tilt: `sensor.sk_trim_${ids.indexOf(i.id)}` } } : i)) })) };
  const trim = (...shares: (number | null)[]) => Object.fromEntries(shares.map((share, k) => [`sensor.sk_trim_${k}`, share === null ? { state: "unavailable", attributes: {} } : { state: String(share * 100), attributes: { signalk_value: share } }]));
  assert.match(text(rows(linked, trim(0.25, 0.5)))!, /^Draft now: 0\.69 m, to her outboards\. Now: outboards tilted 25 % up \(measured\)\. With everything up: 0\.36 m, to her hull\./);
  assert.match(text(rows(linked, trim(0, 0)))!, /^Draft now: 0\.80 m, to her outboards\. Now: outboards down \(measured\)\./);
  assert.match(text(rows(linked, trim(1, 1)))!, /^Draft now: 0\.36 m, to her hull\. Now: outboards tilted up \(measured\)\./);
  // one whose reading is lost is as her plan has it: up here, so the other, read at a quarter, is the one she draws to
  assert.match(text(rows(linked, trim(null, 0.25)))!, /Now: outboards tilted 25 % up \(measured\)\./);
  assert.match(text(rows(linked, trim(null, null)))!, /^Draft now: 0\.36 m, to her hull\. Now: outboards tilted up\. /);
  // one outboard alone is said as one
  const one = vesselPlan({ ...vesselDefaults("fishing-boat-6.5m"), engines: 1 });
  assert.match(draftFields(one, one.vessel as VesselSpec, {}, "en", () => {}, () => {}).find((f) => f.kind === "text")!.text as string, /^Draft now: 0\.80 m, to her outboard\. Now: outboard down\. /);
});

test("read fields: the button that asks; then the report of a reading before anything changes, and the button that makes the change only where there is one", () => {
  const plan = vesselPlan({ ...vesselDefaults("planing-cruiser"), engines: 0 });
  const taps: string[] = [];
  const on = { read: () => taps.push("read"), apply: () => taps.push("apply"), close: () => taps.push("close"), gallon: (to: string) => taps.push(to) };
  const name = (type: string) => `<${type.split(":").pop()}>`;
  const tap = (rows: ModuleField[], label: string) => rows.flatMap((f) => (f.kind === "button" && f.label === label ? [f] : []))[0].onTap();
  const texts = (rows: ModuleField[]) => rows.flatMap((f) => (f.kind === "text" ? [f.text] : []));

  const closed = readFields(null, plan, plan.vessel, "en", name, on);
  assert.deepEqual(closed.map((f) => [f.kind, f.kind === "heading" ? f.text : f.kind === "button" ? f.label : ""]), [["heading", "Her Data"], ["button", "Read Her Data"]]);
  tap(closed, "Read Her Data");
  assert.deepEqual(readFields(null, plan, plan.vessel, "de", name, on).map((f) => (f.kind === "heading" ? f.text : f.kind === "button" ? f.label : "")), ["Bootsdaten", "Bootsdaten einlesen"]);

  // a made-up boat: tanks in gallons that do not say which, a tank too large for cubic metres, a well, engines that say nothing
  const details: VesselDetails = {
    ...noDetails(),
    length: 12.4,
    beam: 3.9,
    displacement: 9000,
    zones: [{ id: "saloon" }, { id: "engineRoom", name: "Engine Room" }],
    tanks: [
      { id: "fuel.port", fluid: "fuel", path: "tanks.fuel.port", name: "Port Fuel", capacity: 100, units: "gal" },
      { id: "fuel.starboard", fluid: "fuel", path: "tanks.fuel.starboard", capacity: 100, units: "gal" },
      { id: "freshWater.main", fluid: "freshWater", path: "tanks.freshWater.main", capacity: 300 },
      { id: "liveWell.well", fluid: "liveWell", path: "tanks.liveWell.well", capacity: 0.1 },
    ],
    engines: [{ id: "port", path: "propulsion.port" }, { id: "starboard", path: "propulsion.starboard" }],
    generators: [{ id: "generator1", path: "propulsion.generator1", power: 9000 }],
    batteries: [{ id: "house", path: "electrical.batteries.house" }],
    thrusters: [{ id: "bowThruster", path: "propulsion.bowThruster", at: "bow" }],
    stabilisers: [{ id: "gyro", kind: "gyro", name: "Gyro Aft" }],
  };
  const reading = readHerData(plan, plan.vessel, details, {});
  const rows = readFields(reading, plan, plan.vessel, "en", name, on);
  const said = texts(rows);
  assert.equal(said[0], `From her data: length 12.40 m, beam 3.90 m, displacement 9.0 t. Her plan's hull is 12.00 m long and displaces ${designFloat(plan.vessel).displacement.toFixed(1)} t as drawn; it is not changed to her data.`);
  assert.deepEqual(said.slice(1, 10), [
    "Spaces her data names, listed and not drawn: saloon, Engine Room.",
    "To be added:",
    "propulsion.port: <inboard_21kw>, on Bilge.",
    "propulsion.starboard: <inboard_21kw>, on Bilge.",
    "Port Fuel: <fuel_tank_diesel> for 379 L, on Bilge.",
    "tanks.fuel.starboard: <fuel_tank_diesel> for 379 L, on Bilge.",
    "tanks.freshWater.main: <fresh_water_tank> for 300 L, on Bilge.",
    "propulsion.generator1: <generator_7kw>, on Bilge.",
    "electrical.batteries.house: <battery_agm_105ah>, on Bilge.",
  ]);
  assert.deepEqual(said.slice(10), [
    "Capacity too large to be cubic metres, read as litres: tanks.freshWater.main.",
    "Capacity in gallons that do not say which: Port Fuel, tanks.fuel.starboard.",
    "Her data does not say which fuel; taken as diesel, or petrol where all her engines are outboards: Port Fuel, tanks.fuel.starboard.",
    "Not said to be an outboard, so an inboard: propulsion.port, propulsion.starboard.",
    "No power or capacity in her data, so the smallest of its kind: propulsion.port, propulsion.starboard, electrical.batteries.house.",
    "Nothing in the library for it, left off: tanks.liveWell.well.",
    "Her data has a thruster: her gear is proposed with one at her bow.",
    "In her data and not drawn: Gyro Aft.",
    "Her gear is proposed again for what she then carries.",
  ]);
  // the gallon is chosen under the line that names the tanks in gallons, and the change is made by the one primary button
  const gallon = rows.flatMap((f) => (f.kind === "select" ? [f] : []));
  assert.deepEqual(gallon.map((f) => [f.label, f.value, f.options.map((o) => o.label)]), [["A Gallon Is", "us", ["The US Gallon", "The Imperial Gallon"]]]);
  assert.equal(texts(rows.slice(0, rows.indexOf(gallon[0]))).at(-1), "Capacity in gallons that do not say which: Port Fuel, tanks.fuel.starboard.");
  gallon[0].set("imperial");
  assert.deepEqual(rows.flatMap((f) => (f.kind === "button" ? [[f.label, !!f.primary]] : [])), [["Add To Her Plan", true], ["Close", false]]);
  tap(rows, "Add To Her Plan");
  tap(rows, "Close");
  assert.deepEqual(taps, ["read", "imperial", "apply", "close"]);
  // read as imperial gallons, the same tanks hold more
  const imperial = readFields(readHerData(plan, plan.vessel, details, {}, "imperial"), plan, plan.vessel, "en", name, on, "imperial");
  assert.ok(texts(imperial).includes("Port Fuel: <fuel_tank_diesel> for 455 L, on Bilge."));
  assert.equal(imperial.flatMap((f) => (f.kind === "select" ? [f.value] : []))[0], "imperial");

  // once it is on her plan: what is there already, what is still left off, and nothing to do
  const next = structuredClone(plan);
  applyReading(next, reading);
  const after = readFields(readHerData(next, next.vessel, details, {}), next, next.vessel, "en", name, on);
  assert.deepEqual(texts(after).slice(2), [
    "On her plan already: Port Fuel, tanks.fuel.starboard, tanks.freshWater.main, propulsion.port, propulsion.starboard, propulsion.generator1, electrical.batteries.house.",
    "Nothing in the library for it, left off: tanks.liveWell.well.",
    "In her data and not drawn: Gyro Aft.",
    "Nothing to add or to link.",
  ]);
  assert.deepEqual(after.flatMap((f) => (f.kind === "button" ? [f.label] : [])), ["Close"]);

  // in German the same rows, every one filled
  const german = readFields(reading, plan, plan.vessel, "de", name, on);
  assert.deepEqual(german.map((f) => f.kind), rows.map((f) => f.kind));
  assert.ok(texts(german).includes("Port Fuel: <fuel_tank_diesel> für 379 L, auf Bilge."));
  for (const text of [...said, ...texts(german), ...texts(after)]) assert.ok(!/[{}]/.test(text), text);

  // a boat whose data names nothing she carries, and none of her measures
  const none = texts(readFields(readHerData(plan, plan.vessel, noDetails(), {}), plan, plan.vessel, "en", name, on));
  assert.ok(none[0].startsWith("Her data gives none of her measures. Her plan's hull is 12.00 m long"));
  assert.deepEqual(none.slice(1), ["Her data names no tank, engine, generator or battery.", "Nothing to add or to link."]);

  // outboards that move over for one more, and links for what is on her plan
  const open = vesselPlan({ ...vesselDefaults("fishing-boat-6.5m"), engines: 1 });
  const one = { ...noDetails(), engines: [{ id: "port", path: "propulsion.port", kind: "outboard" as const }, { id: "starboard", path: "propulsion.starboard", kind: "outboard" as const }] };
  const more = texts(readFields(readHerData(open, open.vessel, one, { "binary_sensor.sk_propulsion_port_running": { attributes: { signalk_path: "propulsion.port" } } }), open, open.vessel, "en", name, on));
  assert.ok(more.includes("On her plan already: propulsion.port."));
  assert.ok(more.includes("Her outboards move along her transom to share it."));
  assert.ok(more.includes("Her data's readings are linked to the items on her plan that are hers."));
});
