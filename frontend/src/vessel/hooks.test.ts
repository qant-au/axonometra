// Axonometra: the vessel's hooks in upstream's files stay in place across upstream merges.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");

test("the 3D view draws a vessel plan's hull, and the build makes its bundle", () => {
  const viewer = read("../viewer/viewer3d.ts");
  for (const hook of ['import { VesselLayer } from "./vessel.ts";', "  readonly vessel = new VesselLayer(", "void this.vessel.set(building);", "this.vessel.dispose();"]) assert.ok(viewer.includes(hook), `viewer3d.ts: ${hook}`);
  const build = read("../../build.mjs");
  for (const hook of ['entryPoints: ["src/vessel/entry.ts"]', "viewerConfig.define.__FP3D_VESSEL_HASH__ = ", '"axonometra-vessel.js": ']) assert.ok(build.includes(hook), `build.mjs: ${hook}`);
});

test("a vessel plan's 3D view may turn under her hull", () => {
  assert.ok(read("../viewer/viewer3d.ts").includes("maxPhi: () => this.vessel.maxPhi,"), "viewer3d.ts: the vessel layer gives the view's lower limit");
  const controls = read("../viewer/controls.ts");
  assert.ok(controls.includes("maxPhi?(): number | undefined;"), "controls.ts: the limit is the owner's to give");
  assert.equal(controls.split("this.events.maxPhi?.() ?? MAX_PHI").length, 3, "controls.ts: a drag and its inertia are both held to it");
  assert.ok(controls.includes("(lean < 0 ? Math.min(-0.35, lean) : Math.max(0.35, lean))"), "controls.ts: a pan from under the horizon follows the pointer");
});

test("the 3D view shows no card over a vessel's item from under her", () => {
  const viewer = read("../viewer/viewer3d.ts");
  assert.ok(
    viewer.includes("        const facing = toCamera.normalize().dot(new Vector3(a.n[0], a.n[1], a.n[2])) >= 0;\n        // Axonometra: seen from under a vessel, a card over one of her items would show its back: it is not shown\n        if (!facing && a.n[1] === 1 && this.vessel.shown) return this.anchorCb!(i, 0, 0, false, 1, true);\n"),
    "viewer3d.ts: cards from under her",
  );
});

test("the 3D view hands a vessel plan's layer the host's states with every change, and steps it after its own live parts", () => {
  const viewer = read("../viewer/viewer3d.ts");
  const states = "    const hass = this.hass;\n    // Axonometra: a vessel's own parts take her data with every change of it, watched here or not (viewer/vessel.ts)\n    v.vessel.live(hass.states);\n    if (force || !this.openingLinks || this.linkedRegistry !== hass.entities) {\n";
  assert.ok(read("../components/view3d.ts").includes(states), "view3d.ts: the states reach the layer before the view asks whether anything it watches has changed");
  const step = "    const liveMoving = this.stepLive(now);\n    if (this.vessel.step(this.packLive, liveMoving, this.lowQuality, now, this.camera, this.controls)) this.labelsDirty = true;\n";
  assert.ok(viewer.includes(step), "viewer3d.ts: the layer poses what is its own after the engine has posed its parts, in the same frame");
  // the layer turns the camera to the water, except while she is walked through: it tells that by the walk's own update on the controls
  assert.ok(read("../viewer/walk.ts").includes("    v.controls.update = () => this.apply();\n"), "walk.ts: the walk puts its own update on the controls");
});

test("an empty planner opens the first-run wizard, and the build makes its bundle", () => {
  const panel = read("../panel.ts");
  for (const hook of ['import { firstRunLabel, loadWizard, savedPlans } from "./load-wizard.ts";', "if (b && !b.floors.length && this.isAdmin && !this.firstRunShown) {", "m.openFirstRun(", "this.renderRoot,", "this.hass ? savedPlans(this.hass) : null,","data-first-run @click=${() => this.openFirstRun()}"]) assert.ok(panel.includes(hook), `panel.ts: ${hook}`);
  const build = read("../../build.mjs");
  for (const hook of ['entryPoints: ["src/wizard/entry.ts"]', "__FP3D_WIZARD_HASH__: JSON.stringify(wizardHash)", "hashOf(wizardConfig.outfile)", '"axonometra-wizard.js": ']) assert.ok(build.includes(hook), `build.mjs: ${hook}`);
});

test("a vessel plan's floors stay stacked in 3D, and a level with no rooms shows the hull's lines in the editor", () => {
  assert.ok(read("../panel.ts").includes('import { vesselOf } from "./vessel/spec.ts";') && read("../panel.ts").includes(".explode=${this._explode && !vesselOf(b)}"), "panel.ts: floors stacked");
  assert.ok(read("../card.ts").includes('import { vesselOf } from "./vessel/spec.ts";') && read("../card.ts").includes(".explode=${explode && !vesselOf(b)}"), "card.ts: floors stacked");
  const editor = read("../components/editor.ts");
  for (const hook of ['import { vesselCheckFields, vesselGearFields, vesselLines } from "../vessel/in-editor.ts";', "${vesselLines(this._doc, floor, (p) => this.toScreen(p), () => this.requestUpdate())}"]) assert.ok(editor.includes(hook), `editor.ts: ${hook}`);
  // the placement check's findings, at the top of the furniture panel, and with them what her data has for her items
  assert.ok(editor.includes("        if (fix) this.updateFurniture(fix);\n      }, (edit) => this.change(edit));\n"), "editor.ts: a row of the panel may make one change of the plan");
  for (const hook of ["const found = vesselCheckFields(this._doc, this.hass, () => this.requestUpdate(), (on, id, fix) => {", "return html`${this.renderFields(found)} ${this.furnitureItem ? this.renderFurnitureForm(this.furnitureItem) : nothing}"]) assert.ok(editor.includes(hook), `editor.ts: ${hook}`);
  assert.ok(read("../../build.mjs").includes("__FP3D_VESSEL_HASH__: viewerConfig.define.__FP3D_VESSEL_HASH__,"), "build.mjs: the editor knows the vessel bundle's hash");
});

test("the editor shows the mass switch and an item's mass field, and draws a module's number field", () => {
  const editor = read("../components/editor.ts");
  for (const hook of ['import { massFields, massSettingFields } from "../vessel/mass.ts";', "this.renderFields(massFields(this._doc, f, ", "this.renderFields(massSettingFields(this._doc, ", 'case "number":', "f.set(numberField("]) assert.ok(editor.includes(hook), `editor.ts: ${hook}`);
  assert.ok(read("../modules.ts").includes('| { kind: "number"; label: string; value: number | null;'), "modules.ts: the number field");
});

test("the editor's plan settings show a vessel's gear, and a choice there writes the gear proposed for it", () => {
  const editor = read("../components/editor.ts");
  const hook = "${this.renderFields(vesselGearFields(this._doc, this.hass, () => this.requestUpdate(), (edit) => this.change(edit)), false)}";
  assert.ok(editor.includes(hook), `editor.ts: ${hook}`);
});
