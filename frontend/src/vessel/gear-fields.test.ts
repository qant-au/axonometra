import assert from "node:assert/strict";
import { test } from "node:test";
import type { GearSpec } from "../hull/gear.ts";
import type { ModuleField } from "../modules.ts";
import { vesselDefaults, vesselPlan } from "../wizard/flow.ts";
import { gearFields } from "./gear-fields.ts";
import { enginesOf, propellerReport } from "./gear-fit.ts";

type Select = Extract<ModuleField, { kind: "select" }>;
/** A hull type's boat from the wizard, her fields in a language, and the gear a choice in them hands back. */
function fields(hull: string, change: Partial<ReturnType<typeof vesselDefaults>> = {}, gear?: GearSpec, language = "en") {
  const plan = vesselPlan({ ...vesselDefaults(hull), ...change });
  const spec = gear ? { ...plan.vessel, gear } : plan.vessel;
  const got: GearSpec[] = [];
  const rows = gearFields(plan, spec, language, (g) => got.push(g));
  const select = (label: string) => rows.find((f): f is Select => f.kind === "select" && f.label === label);
  const texts = rows.filter((f) => f.kind === "text").map((f) => f.text);
  return { plan, spec, rows, got, select, texts };
}

test("gear fields: how she is driven and what she carries, each as the gear on her says", () => {
  const { rows, select, texts } = fields("planing-cruiser");
  assert.deepEqual(rows.map((f) => f.kind), ["heading", "select", "select", "select", "check", "button", "text", "text"]);
  assert.deepEqual([select("Drive")!.value, select("Drive")!.options.map((o) => o.label)], ["shaft", ["Shaft", "Pod", "Sterndrive Or Saildrive"]]);
  assert.deepEqual([select("Thrusters")!.value, select("Stabiliser Fins")!.value], ["none", "0"]);
  assert.equal(rows.find((f) => f.kind === "check")!.value, false);
  // her draft as drawn against the one her owner stated, and each propeller against its engine's power
  assert.equal(texts[0], "Draft as drawn: 0.98 m, to her keel. Stated: 0.75 m. She is drawn 0.23 m deeper.");
  assert.equal(texts[1], "Propeller 1: 406 mm. Her 21 kW engine's is 406 mm. Propeller 2: 406 mm. Her 21 kW engine's is 406 mm.");
});

test("gear fields: a choice proposes her gear again with what is then asked, and the button with what she has", () => {
  const { rows, got, select, plan, spec } = fields("planing-cruiser");
  select("Drive")!.set("pod");
  assert.ok(got[0].pods?.length === 2 && !got[0].shafts);
  select("Thrusters")!.set("bow");
  assert.equal(got[1].thrusters?.length, 1);
  assert.equal(got[1].shafts?.length, 2, "what she had is kept: her shafts");
  select("Stabiliser Fins")!.set("4");
  assert.equal(got[2].fins?.length, 4);
  (rows.find((f) => f.kind === "check") as Extract<ModuleField, { kind: "check" }>).set(true);
  assert.equal(got[3].sonars?.length, 1);
  (rows.find((f) => f.kind === "button") as Extract<ModuleField, { kind: "button" }>).onTap();
  assert.deepEqual(got[4], spec.gear, "proposed again, she has the gear the wizard gave her");
  // what was asked is read back from the gear, so the next choice keeps it; and taking one away takes it off her
  const next = gearFields(plan, { ...spec, gear: got[3] }, "en", (g) => got.push(g));
  assert.equal(next.find((f) => f.kind === "check")!.value, true);
  assert.match(next.filter((f) => f.kind === "text")[0].text as string, /She is drawn 0\.23 m deeper\. With her sonar down: 0\.99 m\.$/);
  (next.find((f) => f.kind === "select" && f.label === "Thrusters") as Select).set("both");
  assert.ok(got[5].sonars?.length === 1 && got[5].thrusters!.length >= 1);
  (next.find((f) => f.kind === "check") as Extract<ModuleField, { kind: "check" }>).set(false);
  assert.equal(got[6].sonars, undefined);
});

test("gear fields: a boat with no inboards is asked no drive, and a catamaran neither thrusters, fins nor a sonar", () => {
  const outboards = fields("fishing-boat-6.5m");
  assert.deepEqual(outboards.rows.map((f) => f.kind), ["heading", "select", "select", "check", "button", "text"]);
  assert.equal(outboards.select("Drive"), undefined);
  assert.equal(outboards.texts[0], "Draft as drawn: 0.36 m, to her hull. That is the draft stated.");
  const cat = fields("catamaran");
  assert.deepEqual(cat.rows.map((f) => f.kind), ["heading", "select", "button", "text", "text"]);
  assert.equal(cat.select("Drive")!.value, "shaft");
  // a sterndrive's propellers against the largest its leg takes
  const stern = fields("fishing-boat-6.5m", { engine: "inboard", engines: 1 });
  assert.equal(stern.select("Drive")!.value, "leg");
  assert.equal(stern.texts[1], "Propeller 1: 406 mm. Her 21 kW engine's is 406 mm.");
  // a propeller no inboard of hers turns is said by its size alone
  assert.deepEqual(propellerReport({ ...stern.spec, gear: { legs: [...stern.spec.gear!.legs!, { ...stern.spec.gear!.legs![0], propeller: { diameter: 0.3, blades: 3 } }] } }, enginesOf(stern.plan)).map((p) => [p.diameter, p.kw, p.asks]), [[0.406, 21, 0.406], [0.3, null, null]]);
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
  const { rows, texts } = fields("planing-cruiser", {}, gear);
  assert.equal(rows.filter((f) => f.kind === "heading").map((f) => f.text)[1], "Gear Check");
  const found = texts.slice(2);
  assert.match(found[0], /^Shaft 1: its propeller's tips are \d+ mm from her bottom, and need 50 mm$|^Shaft 1: its propeller cuts into her bottom$/);
  assert.ok(found.includes("Discharge 2 is not above her waterline"), found.join(" | "));
  assert.ok(found.includes("Discharge 2 is forward of Intake 1"), found.join(" | "));
  assert.ok(found.includes("Window 1: its foot is 0.10 m above her waterline, and needs 0.20 m"), found.join(" | "));
  const de = fields("planing-cruiser", {}, gear, "de-AT");
  assert.deepEqual(de.rows.filter((f) => f.kind === "heading").map((f) => f.text), ["Ausrüstung am Rumpf", "Prüfung der Ausrüstung"]);
  assert.ok(de.texts.includes("Auslass 2 liegt vor Seewassereinlass 1") && de.texts.includes("Fenster 1: die Unterkante liegt 0.10 m über der Wasserlinie, nötig sind 0.20 m"), de.texts.join(" | "));
  // with this gear nothing reaches below her hull
  assert.equal(de.texts[0], "Tiefgang wie gezeichnet: 0.75 m, bis zum Rumpf. Das ist der angegebene Tiefgang.");
  assert.equal(fields("planing-cruiser", {}, undefined, "de").texts[0], "Tiefgang wie gezeichnet: 0.98 m, bis zum Kiel. Angegeben: 0.75 m. Gezeichnet ist sie 0.23 m tiefer.");
});
