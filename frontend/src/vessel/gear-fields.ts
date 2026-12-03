// Axonometra: a vessel's gear in the editor's plan settings (in-editor.ts asks for it): how her inboards drive her and
// what she carries beyond what she would anyway, each choice proposing her gear again (gear-fit.ts); her draft as she
// is drawn against the one stated (draft.ts); each propeller against what its engine's power asks; and what the gear
// check finds (gear-check.ts). Made here in the vessel bundle, so its texts load with the hull code and not with the
// editor. Lengths are in metres and millimetres, as the recipe's are.

import type { FittingSpec, GearSpec } from "../hull/gear.ts";
import type { ModuleField } from "../modules.ts";
import { vesselDraft } from "./draft.ts";
import { gearCheck, type GearFinding, type GearRef } from "./gear-check.ts";
import { enginesOf, gearWants, propellerReport, proposeGear, type Drive, type GearWants } from "./gear-fit.ts";
import { vesselShells } from "./shell.ts";
import type { VesselSpec } from "./spec.ts";

const EN = {
  heading: "Gear",
  drive: "Drive",
  shaft: "Shaft",
  pod: "Pod",
  leg: "Sterndrive Or Saildrive",
  thrusters: "Thrusters",
  none: "None",
  bow: "Bow",
  both: "Bow And Stern",
  fins: "Stabiliser Fins",
  two: "Two",
  four: "Four",
  sonar: "Lowering Sonar",
  again: "Propose Her Gear Again",
  drawn: "Draft as drawn: {up} m, to her {part}.",
  agrees: "That is the draft stated.",
  deeper: "Stated: {stated} m. She is drawn {by} m deeper.",
  shallower: "Stated: {stated} m. She is drawn {by} m shallower.",
  down: "With her sonar down: {down} m.",
  propeller: "Propeller {n}: {d} mm. Her {kw} kW engine's is {a} mm.",
  propellerOnly: "Propeller {n}: {d} mm.",
  check: "Gear Check",
  nowhere: "{part} is where she has no skin to carry it",
  tips: "{part}: its propeller's tips are {measured} mm from her bottom, and need {needs} mm",
  tipsIn: "{part}: its propeller cuts into her bottom",
  keel: "{part} is {measured} mm above her keel line, and needs {needs} mm",
  keelUnder: "{part} reaches {measured} mm below her keel line",
  beam: "{part} reaches {measured} m from her centre line as it turns; her half beam is {needs} m",
  draft: "{part} reaches {measured} m down as it turns; her keel line is at {needs} m",
  clash: "{part} takes the space of {other}",
  dry: "{part} is not under her waterline",
  wet: "{part} is not above her waterline",
  forward: "{part} is forward of {other}",
  water: "{part}: its foot is {measured} m above her waterline, and needs {needs} m",
  deck: "{part} reaches above her deck edge",
  shallow: "{part}: its centre is {measured} m under her waterline, and needs {needs} m",
  long: "{part}: its tunnel is {measured} m long; its bore allows {needs} m",
  near: "{part} is {measured} m from {other}, and needs {needs} m",
  parts: { skin: "hull", keel: "keel", foil: "keel", bulb: "keel's bulb", propeller: "propeller", rudder: "rudder", strut: "shaft strut", fin: "fin", fitting: "fitting", tube: "tube" } as Record<string, string>,
  groups: { shafts: "Shaft", pods: "Pod", legs: "Leg", rudders: "Rudder", keels: "Keel", thrusters: "Thruster", fins: "Fin", sonars: "Sonar", seaChests: "Sea chest", windows: "Window", intake: "Intake", discharge: "Discharge", transducer: "Transducer" } as Record<string, string>,
};

const DE: typeof EN = {
  heading: "Ausrüstung am Rumpf",
  drive: "Antrieb",
  shaft: "Welle",
  pod: "Pod",
  leg: "Z-Antrieb oder Saildrive",
  thrusters: "Querstrahlruder",
  none: "Keine",
  bow: "Bug",
  both: "Bug und Heck",
  fins: "Stabilisatorflossen",
  two: "Zwei",
  four: "Vier",
  sonar: "Absenkbares Sonar",
  again: "Ausrüstung neu vorschlagen",
  drawn: "Tiefgang wie gezeichnet: {up} m, bis {part}.",
  agrees: "Das ist der angegebene Tiefgang.",
  deeper: "Angegeben: {stated} m. Gezeichnet ist sie {by} m tiefer.",
  shallower: "Angegeben: {stated} m. Gezeichnet ist sie {by} m flacher.",
  down: "Mit abgesenktem Sonar: {down} m.",
  propeller: "Propeller {n}: {d} mm. Zu ihrem Motor mit {kw} kW gehören {a} mm.",
  propellerOnly: "Propeller {n}: {d} mm.",
  check: "Prüfung der Ausrüstung",
  nowhere: "{part} liegt dort, wo sie keine Außenhaut hat",
  tips: "{part}: die Blattspitzen sind {measured} mm vom Rumpfboden entfernt, nötig sind {needs} mm",
  tipsIn: "{part}: der Propeller schneidet in den Rumpfboden",
  keel: "{part} liegt {measured} mm über der Kiellinie, nötig sind {needs} mm",
  keelUnder: "{part} reicht {measured} mm unter die Kiellinie",
  beam: "{part} reicht beim Schwenken {measured} m aus der Mitte; ihre halbe Breite ist {needs} m",
  draft: "{part} reicht beim Schwenken {measured} m tief; ihre Kiellinie liegt bei {needs} m",
  clash: "{part} steht im Platz von {other}",
  dry: "{part} liegt nicht unter der Wasserlinie",
  wet: "{part} liegt nicht über der Wasserlinie",
  forward: "{part} liegt vor {other}",
  water: "{part}: die Unterkante liegt {measured} m über der Wasserlinie, nötig sind {needs} m",
  deck: "{part} reicht über die Deckskante",
  shallow: "{part}: die Mitte liegt {measured} m unter der Wasserlinie, nötig sind {needs} m",
  long: "{part}: der Tunnel ist {measured} m lang; sein Durchmesser erlaubt {needs} m",
  near: "{part} ist {measured} m von {other} entfernt, nötig sind {needs} m",
  parts: { skin: "zum Rumpf", keel: "zum Kiel", foil: "zum Kiel", bulb: "zur Kielbombe", propeller: "zum Propeller", rudder: "zum Ruder", strut: "zum Wellenbock", fin: "zur Flosse", fitting: "zum Borddurchlass", tube: "zum Schlauch" },
  groups: { shafts: "Welle", pods: "Pod", legs: "Antriebsschenkel", rudders: "Ruder", keels: "Kiel", thrusters: "Querstrahlruder", fins: "Flosse", sonars: "Sonar", seaChests: "Seekasten", windows: "Fenster", intake: "Seewassereinlass", discharge: "Auslass", transducer: "Geber" },
};

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
const m2 = (v: number) => (Math.round(v * 100) / 100).toFixed(2);
const mm = (v: number) => Math.round(v * 1000);

/** A finding's own sentence: its part by its name and its place in its list, and what was measured, in millimetres where the rule is one of a propeller's. */
function sentence(t: typeof EN, gear: GearSpec, f: GearFinding): string {
  const name = (r: GearRef) => `${t.groups[r.group === "fittings" ? ((gear.fittings?.[r.index] as FittingSpec | undefined)?.kind ?? "intake") : r.group]} ${r.index + 1}`;
  const small = f.problem === "tips" || f.problem === "keel";
  const inside = (f.measured ?? 0) < 0;
  const key = f.problem === "tips" && inside ? "tipsIn" : f.problem === "keel" && inside ? "keelUnder" : f.problem;
  const size = (v: number | undefined) => (v === undefined ? "" : small ? mm(Math.abs(v)) : m2(Math.abs(v)));
  return fill(t[key], { part: name(f), other: f.other ? name(f.other) : "", measured: size(f.measured), needs: size(f.needs) });
}

/**
 * The plan settings' rows for a vessel's gear. A choice, or the button, proposes her gear again from her hull, the
 * inboards on her plan and what is then asked, and hands it to `set`; the rest says what is drawn.
 */
export function gearFields(building: unknown, spec: VesselSpec, language: string, set: (gear: GearSpec) => void): ModuleField[] {
  const t = language.startsWith("de") ? DE : EN;
  const gear = spec.gear ?? {};
  const engines = enginesOf(building);
  const wants = gearWants(spec.gear);
  const propose = (change: GearWants = {}) => set(proposeGear({ ...spec, gear: undefined }, engines, { ...wants, ...change }));
  const out: ModuleField[] = [{ kind: "heading", text: t.heading }];

  if (engines.length)
    out.push({ kind: "select", label: t.drive, value: wants.drive ?? "shaft", options: (["shaft", "pod", "leg"] as const).map((id) => ({ id, label: t[id] })), set: (v) => propose({ drive: v as Drive }) });
  // a catamaran carries neither thrusters nor fins, and a sonar is fitted on one hull's centre line
  if (vesselShells(spec).length === 1) {
    out.push({ kind: "select", label: t.thrusters, value: wants.thrusters ?? "none", options: (["none", "bow", "both"] as const).map((id) => ({ id, label: t[id] })), set: (v) => propose({ thrusters: v === "none" ? undefined : (v as "bow" | "both") }) });
    out.push({ kind: "select", label: t.fins, value: String(wants.fins ?? 0), options: [{ id: "0", label: t.none }, { id: "2", label: t.two }, { id: "4", label: t.four }], set: (v) => propose({ fins: v === "0" ? undefined : (Number(v) as 2 | 4) }) });
    out.push({ kind: "check", label: t.sonar, value: !!wants.sonar, set: (on) => propose({ sonar: on }) });
  }
  out.push({ kind: "button", label: t.again, onTap: () => propose() });

  const draft = vesselDraft(spec);
  const lines = [fill(t.drawn, { up: m2(draft.up), part: t.parts[draft.deepest] ?? draft.deepest })];
  if (draft.stated !== null) lines.push(draft.agrees ? t.agrees : fill(draft.up > draft.stated ? t.deeper : t.shallower, { stated: m2(draft.stated), by: m2(Math.abs(draft.up - draft.stated)) }));
  if (draft.down > draft.up) lines.push(fill(t.down, { down: m2(draft.down) }));
  out.push({ kind: "text", text: lines.join(" ") });

  const propellers = propellerReport(spec, engines);
  if (propellers.length) out.push({ kind: "text", text: propellers.map((p, i) => fill(p.asks === null ? t.propellerOnly : t.propeller, { n: i + 1, d: mm(p.diameter), kw: p.kw ?? "", a: mm(p.asks ?? 0) })).join(" ") });

  const found = gearCheck(spec);
  if (found.length) out.push({ kind: "heading", text: t.check }, ...found.map((f): ModuleField => ({ kind: "text", text: sentence(t, gear, f) })));
  return out;
}
