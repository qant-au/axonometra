// Axonometra: a vessel's gear in the editor's plan settings (in-editor.ts asks for it): how each of her inboards
// drives her and what she carries beyond what she would anyway, each choice proposing her gear again (gear-fit.ts);
// each propeller with its hand against what its engine's
// power asks; her rudders against her lateral plane; and what the gear check finds (gear-check.ts). Made here in the vessel bundle, so its texts load with the hull code and not with the
// editor. Lengths are in metres and millimetres, as the recipe's are. How she lies has its own rows (lieFields): her
// heel and her trim as her data measures them beside what her load gives, and the switch that draws them in 3D.
// So has her draft (draftFields): as what lowers or tilts of her has it now, against the one stated (draft.ts).

import type { FittingSpec, GearSpec } from "../hull/gear.ts";
import type { ModuleField } from "../modules.ts";
import { vesselDraft, vesselLowered, type Draft } from "./draft.ts";
import { gearCheck, rudderShares, RULES, type GearFinding, type GearRef } from "./gear-check.ts";
import { driveKinds, driving, enginesOf, gearWants, propellerReport, proposeGear, type Drive, type EngineAt, type GearWants } from "./gear-fit.ts";
import { vesselFloat, vesselLie, type VesselFloat } from "./load.ts";
import { herData } from "./pose.ts";
import { vesselShells } from "./shell.ts";
import { tiltedOn, uprightOn, type VesselSpec } from "./spec.ts";

const EN = {
  heading: "Gear",
  herDraft: {
    heading: "Draft",
    lowered: "Sonar lowered",
    tilted: "Outboards tilted up, where no reading says how far",
    now: "Draft now: {now} m, to her {part}.",
    state: "Now: {things}.",
    sonar: ["sonar up", "sonar down", "sonar {share} % down"],
    outboards: ["{boards} down", "{boards} tilted up", "{boards} tilted {share} % up"],
    boards: ["outboard", "outboards"],
    measured: "{thing} (measured)",
    up: "With everything up: {up} m, to her {part}.",
    down: "With everything down: {down} m.",
  },
  lie: {
    heading: "Heel And Trim",
    shown: "Show her heel and trim in 3D",
    heel: "Heel",
    trim: "Trim",
    port: "{deg}° to port",
    starboard: "{deg}° to starboard",
    bow: "{deg}° by the bow",
    stern: "{deg}° by the stern",
    upright: "upright",
    even: "level",
    both: "{what}: {measured}, measured. From her load: {expected}.",
    measured: "{what}: {measured}, measured.",
    load: "{what}: {expected}, from her load. Her data has no reading of it.",
    neither: "{what}: not known. Her data has no reading of it and masses are not calculated, so she is drawn {zero}.",
    depthLoad: "How deep she floats is not in her data: the water is drawn through the middle of her length, at the height her load puts it.",
    depthDesign: "How deep she floats is not in her data: the water is drawn at her design waterline.",
    capsizes: "Her load gives her no resting heel within 60°: from her load she is drawn upright.",
  },
  drive: "Drive",
  driveOf: "Drive: {engine}",
  engines: { only: "Her engine", port: "Port Engine", starboard: "Starboard Engine", centre: "Centre Engine", inner: "Inner {side}", outer: "Outer {side}", nth: "{side} {n}" },
  shaft: "Shaft",
  vee: "V-Drive",
  sterndrive: "Sterndrive",
  saildrive: "Saildrive",
  pod: "Pod",
  jet: "Waterjet",
  noDrive: "None",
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
  propeller: "Propeller {n}: {d} mm, {hand}. Her {kw} kW engine's is {a} mm.",
  propellerOnly: "Propeller {n}: {d} mm, {hand}.",
  hands: { right: "right-handed", left: "left-handed", both: "two turning opposite ways" },
  rudders: "Rudder area{on}: {area} m², {share} % of her lateral plane of {plane} m². The least is {least} m².",
  hulls: [" in her port hull", " in her starboard hull"],
  check: "Gear Check",
  undriven: "{engine} has no drive. Where proposing her gear again gives it none, her hull has no place there for any kind of drive",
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
  high: "{part}: its shaft is {measured} m above her waterline at rest; the water must reach it",
  rise: "{part}: her bottom rises {measured}° across its intake; {flat}° to {steep}° is recommended",
  ahead: "{part}: {other} stands {measured} m ahead of its intake; her bottom should be clear for {needs} m",
  hand: "{part} and {other} turn the same way; side by side they should turn opposite ways",
  small: "{part}: her rudders together are {measured} m², and the least for her lateral plane is {needs} m²",
  narrow: "{part} is {measured} times as deep as it is wide; more than {needs} is to be avoided",
  ownRudder: "Her own rudder",
  parts: { skin: "hull", keel: "keel", foil: "keel", bulb: "keel's bulb", propeller: "propeller", rudder: "rudder", strut: "shaft strut", saildrive: "saildrive", pod: "pod", leg: "sterndrive", fin: "fin", fitting: "fitting", tube: "tube", sonar: "sonar", outboard: "outboard", outboards: "outboards" } as Record<string, string>,
  groups: { shafts: "Shaft", pods: "Pod", legs: "Sterndrive", saildrives: "Saildrive", jets: "Waterjet", rudders: "Rudder", keels: "Keel", thrusters: "Thruster", fins: "Fin", sonars: "Sonar", seaChests: "Sea chest", windows: "Window", intake: "Intake", discharge: "Discharge", transducer: "Transducer" } as Record<string, string>,
};

const DE: typeof EN = {
  heading: "Ausrüstung am Rumpf",
  herDraft: {
    heading: "Tiefgang",
    lowered: "Sonar abgesenkt",
    tilted: "Außenborder hochgeklappt, wo kein Messwert sagt, wie weit",
    now: "Tiefgang jetzt: {now} m, bis {part}.",
    state: "Jetzt: {things}.",
    sonar: ["Sonar oben", "Sonar unten", "Sonar zu {share} % abgesenkt"],
    outboards: ["{boards} unten", "{boards} hochgeklappt", "{boards} zu {share} % hochgeklappt"],
    boards: ["Außenborder", "Außenborder"],
    measured: "{thing} (gemessen)",
    up: "Alles oben: {up} m, bis {part}.",
    down: "Alles unten: {down} m.",
  },
  lie: {
    heading: "Krängung und Trimm",
    shown: "Krängung und Trimm in 3D zeigen",
    heel: "Krängung",
    trim: "Trimm",
    port: "{deg}° nach Backbord",
    starboard: "{deg}° nach Steuerbord",
    bow: "{deg}° buglastig",
    stern: "{deg}° hecklastig",
    upright: "aufrecht",
    even: "eben",
    both: "{what}: {measured}, gemessen. Aus ihrer Beladung: {expected}.",
    measured: "{what}: {measured}, gemessen.",
    load: "{what}: {expected}, aus ihrer Beladung. Ihre Daten enthalten dazu keinen Messwert.",
    neither: "{what}: unbekannt. Ihre Daten enthalten dazu keinen Messwert und Massen werden nicht berechnet; sie wird {zero} gezeichnet.",
    depthLoad: "Wie tief sie eintaucht, steht nicht in ihren Daten: das Wasser wird auf halber Länge in der Höhe gezeichnet, die ihre Beladung ergibt.",
    depthDesign: "Wie tief sie eintaucht, steht nicht in ihren Daten: das Wasser wird auf ihrer Konstruktionswasserlinie gezeichnet.",
    capsizes: "Mit ihrer Beladung findet sie bis 60° keine Ruhelage: aus der Beladung wird sie aufrecht gezeichnet.",
  },
  drive: "Antrieb",
  driveOf: "Antrieb: {engine}",
  engines: { only: "Ihr Motor", port: "Motor Backbord", starboard: "Motor Steuerbord", centre: "Motor Mitte", inner: "Innerer {side}", outer: "Äußerer {side}", nth: "{side} {n}" },
  shaft: "Welle",
  vee: "V-Antrieb",
  sterndrive: "Z-Antrieb",
  saildrive: "Saildrive",
  pod: "Pod",
  jet: "Wasserstrahlantrieb",
  noDrive: "Keiner",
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
  propeller: "Propeller {n}: {d} mm, {hand}. Zu ihrem Motor mit {kw} kW gehören {a} mm.",
  propellerOnly: "Propeller {n}: {d} mm, {hand}.",
  hands: { right: "rechtsdrehend", left: "linksdrehend", both: "zwei gegenläufige" },
  rudders: "Ruderfläche{on}: {area} m², {share} % ihres Lateralplans von {plane} m². Mindestens nötig sind {least} m².",
  hulls: [" im Backbordrumpf", " im Steuerbordrumpf"],
  check: "Prüfung der Ausrüstung",
  undriven: "{engine} hat keinen Antrieb. Bleibt es nach einem neuen Vorschlag dabei, bietet ihr Rumpf dort für keine Antriebsart Platz",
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
  high: "{part}: die Welle liegt in Ruhe {measured} m über der Wasserlinie; das Wasser muss sie erreichen",
  rise: "{part}: ihr Boden steigt über dem Einlass um {measured}°; empfohlen sind {flat}° bis {steep}°",
  ahead: "{part}: {other} steht {measured} m vor dem Einlass; ihr Boden soll {needs} m weit frei sein",
  hand: "{part} und {other} drehen gleich herum; nebeneinander sollen sie gegenläufig drehen",
  small: "{part}: ihre Ruder haben zusammen {measured} m², für ihren Lateralplan sind mindestens {needs} m² nötig",
  narrow: "{part} ist {measured}-mal so tief wie breit; mehr als {needs} ist zu vermeiden",
  ownRudder: "Ihr eigenes Ruder",
  parts: { skin: "zum Rumpf", keel: "zum Kiel", foil: "zum Kiel", bulb: "zur Kielbombe", propeller: "zum Propeller", rudder: "zum Ruder", strut: "zum Wellenbock", saildrive: "zum Saildrive", pod: "zum Pod", leg: "zum Z-Antrieb", fin: "zur Flosse", fitting: "zum Borddurchlass", tube: "zum Schlauch", sonar: "zum Sonar", outboard: "zum Außenborder", outboards: "zu den Außenbordern" },
  groups: { shafts: "Welle", pods: "Pod", legs: "Z-Antrieb", saildrives: "Saildrive", jets: "Wasserstrahlantrieb", rudders: "Ruder", keels: "Kiel", thrusters: "Querstrahlruder", fins: "Flosse", sonars: "Sonar", seaChests: "Seekasten", windows: "Fenster", intake: "Seewassereinlass", discharge: "Auslass", transducer: "Geber" },
};

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
const m2 = (v: number) => (Math.round(v * 100) / 100).toFixed(2);
const mm = (v: number) => Math.round(v * 1000);
const one = (v: number) => (Math.round(v * 10) / 10).toFixed(1);

/**
 * A finding's own sentence: its part by its name and its place in its list, and what was measured: in millimetres
 * where the rule is one of a propeller's, to a tenth where it is an angle or a shape, else in metres.
 */
function sentence(t: typeof EN, gear: GearSpec, f: GearFinding): string {
  const name = (r: GearRef) => (r.index < 0 ? t.ownRudder : `${t.groups[r.group === "fittings" ? ((gear.fittings?.[r.index] as FittingSpec | undefined)?.kind ?? "intake") : r.group]} ${r.index + 1}`);
  const small = f.problem === "tips" || f.problem === "keel";
  const tenth = f.problem === "rise" || f.problem === "narrow";
  const inside = (f.measured ?? 0) < 0;
  const key = f.problem === "tips" && inside ? "tipsIn" : f.problem === "keel" && inside ? "keelUnder" : f.problem;
  const size = (v: number | undefined) => (v === undefined ? "" : small ? mm(Math.abs(v)) : tenth ? one(v) : m2(Math.abs(v)));
  return fill(t[key], { part: name(f), other: f.other ? name(f.other) : "", measured: size(f.measured), needs: size(f.needs), flat: RULES.jetRise[0], steep: RULES.jetRise[1] });
}

/**
 * Her driving inboards by where they stand: to port, to starboard or on her centre line, and where two stand on one
 * side the inner and the outer, or by their number from her centre line where there are more.
 */
function engineNames(t: typeof EN, engines: EngineAt[]): Map<string, string> {
  const side = (e: EngineAt) => (e.z < -1e-6 ? "port" : e.z > 1e-6 ? "starboard" : "centre");
  return new Map(
    engines.map((e) => {
      const beside = engines.filter((o) => side(o) === side(e)).sort((a, b) => Math.abs(a.z) - Math.abs(b.z));
      const n = beside.indexOf(e);
      const text = beside.length < 2 ? "{side}" : beside.length > 2 ? t.engines.nth : n ? t.engines.outer : t.engines.inner;
      return [e.id, fill(text, { side: t.engines[side(e)], n: n + 1 })];
    }),
  );
}

/**
 * The plan settings' rows for a vessel's gear. A choice, or the button, proposes her gear again from her hull, the
 * inboards on her plan and what is then asked, and hands it to `set`; the rest says what is drawn. A sonar that is
 * lowered stays so: where it is, is her plan's to say and no part of what is proposed.
 */
export function gearFields(building: unknown, spec: VesselSpec, language: string, set: (gear: GearSpec) => void): ModuleField[] {
  const t = language.startsWith("de") ? DE : EN;
  const gear = spec.gear ?? {};
  const engines = enginesOf(building);
  const wants = gearWants(spec.gear);
  const propose = (change: GearWants = {}) => {
    const next = proposeGear({ ...spec, gear: undefined }, engines, { ...wants, ...change });
    next.sonars?.forEach((s, i) => {
      const down = gear.sonars?.[i]?.deployed;
      if (down) s.deployed = down;
    });
    set(next);
  };
  const out: ModuleField[] = [{ kind: "heading", text: t.heading }];

  // a drive for each inboard that should have one, by the engine it names; one her hull has no place to drive from has none
  const driven = driving(spec, engines);
  const names = engineNames(t, driven);
  const kinds = driveKinds(spec, engines);
  for (const e of driven) {
    const options = [...(["shaft", "vee", "sterndrive", "saildrive", "pod", "jet"] as const).map((id) => ({ id: id as string, label: t[id] })), ...(kinds[e.id] ? [] : [{ id: "none", label: t.noDrive }])];
    out.push({ kind: "select", label: driven.length > 1 ? fill(t.driveOf, { engine: names.get(e.id)! }) : t.drive, value: kinds[e.id] ?? "none", options, set: (v) => propose(v === "none" ? {} : { drive: undefined, drives: { ...kinds, [e.id]: v as Drive } }) });
  }
  // a catamaran carries neither thrusters nor fins, and a sonar is fitted on one hull's centre line
  if (vesselShells(spec).length === 1) {
    out.push({ kind: "select", label: t.thrusters, value: wants.thrusters ?? "none", options: (["none", "bow", "both"] as const).map((id) => ({ id, label: t[id] })), set: (v) => propose({ thrusters: v === "none" ? undefined : (v as "bow" | "both") }) });
    out.push({ kind: "select", label: t.fins, value: String(wants.fins ?? 0), options: [{ id: "0", label: t.none }, { id: "2", label: t.two }, { id: "4", label: t.four }], set: (v) => propose({ fins: v === "0" ? undefined : (Number(v) as 2 | 4) }) });
    out.push({ kind: "check", label: t.sonar, value: !!wants.sonar, set: (on) => propose({ sonar: on }) });
  }
  out.push({ kind: "button", label: t.again, onTap: () => propose() });

  const propellers = propellerReport(spec, engines);
  if (propellers.length) out.push({ kind: "text", text: propellers.map((p, i) => fill(p.asks === null ? t.propellerOnly : t.propeller, { n: i + 1, d: mm(p.diameter), hand: t.hands[p.hand], kw: p.kw ?? "", a: mm(p.asks ?? 0) })).join(" ") });

  const rudders = rudderShares(spec);
  if (rudders.length)
    out.push({ kind: "text", text: rudders.map((r) => fill(t.rudders, { on: vesselShells(spec).length > 1 ? t.hulls[r.hull] : "", area: m2(r.area), share: one((100 * r.area) / r.plane), plane: m2(r.plane), least: m2(r.least) })).join(" ") });

  const found = [...driven.filter((e) => !kinds[e.id]).map((e) => fill(t.undriven, { engine: driven.length > 1 ? names.get(e.id)! : t.engines.only })), ...gearCheck(spec).map((f) => sentence(t, gear, f))];
  if (found.length) out.push({ kind: "heading", text: t.check }, ...found.map((text): ModuleField => ({ kind: "text", text })));
  return out;
}

/** A plan's vessel as she floats with her load: worked out once for a plan, and again when the plan changes. */
const floats = new WeakMap<object, VesselFloat>();

/**
 * The plan settings' rows for how a vessel lies: the switch that draws her heel and trim in 3D, then each of the two as
 * her data measures it beside what her load gives, and what is assumed where her data says nothing. An angle is said
 * to a tenth of a degree, and one that rounds to nothing as upright or level.
 */
export function lieFields(building: unknown, spec: VesselSpec, states: Parameters<typeof herData>[1], language: string, show: (shown: boolean) => void): ModuleField[] {
  const t = (language.startsWith("de") ? DE : EN).lie;
  let float = floats.get(building as object);
  if (!float) floats.set(building as object, (float = vesselFloat(building, spec)));
  const lie = vesselLie(float, herData(building, states));
  const degrees = (v: number) => one((Math.abs(v) * 180) / Math.PI);
  const said = (v: number | null, low: string, high: string, zero: string) => (v === null ? "" : Number(degrees(v)) ? fill(v < 0 ? low : high, { deg: degrees(v) }) : zero);
  const line = (what: string, measured: number | null, expected: number | null, low: string, high: string, zero: string) =>
    fill(measured !== null ? (expected !== null ? t.both : t.measured) : expected !== null ? t.load : t.neither, { what, zero, measured: said(measured, low, high, zero), expected: said(expected, low, high, zero) });
  const lines = [line(t.heel, lie.measured.heel, lie.expected?.heel ?? null, t.port, t.starboard, t.upright), line(t.trim, lie.measured.trim, lie.expected?.trim ?? null, t.stern, t.bow, t.even)];
  const out: ModuleField[] = [{ kind: "heading", text: t.heading }, { kind: "check", label: t.shown, value: !uprightOn(building), set: show }, { kind: "text", text: lines.join(" ") }];
  if (lie.measured.heel !== null || lie.measured.trim !== null) out.push({ kind: "text", text: lie.expected ? t.depthLoad : t.depthDesign });
  if (float.capsizes) out.push({ kind: "text", text: t.capsizes });
  return out;
}

/** A plan's vessel's draft, measured once for each way what lowers or tilts of her is found. */
const drafts = new WeakMap<object, { key: string; draft: Draft }>();

/**
 * The plan settings' rows for a vessel's draft. Where something of her lowers or tilts: the switch that has her plan
 * lower her sonar (`set` is given her gear with it so) and the one that has it tilt up the outboards no reading
 * speaks for (`tilt`); then her draft as that one state has her now, the state itself, and beside them her draft with
 * everything up, set against the one stated, and with everything down. Where nothing does, her draft as drawn.
 */
export function draftFields(building: unknown, spec: VesselSpec, states: Parameters<typeof vesselLowered>[2], language: string, set: (gear: GearSpec) => void, tilt: (up: boolean) => void): ModuleField[] {
  const all = language.startsWith("de") ? DE : EN;
  const t = all.herDraft;
  const lowered = vesselLowered(building, spec, states);
  const key = JSON.stringify(lowered);
  let kept = drafts.get(building as object);
  if (kept?.key !== key) drafts.set(building as object, (kept = { key, draft: vesselDraft(spec, building, lowered) }));
  const draft = kept.draft;
  const hung = Object.values(lowered.outboards);
  const part = (name: string) => all.parts[name === "outboard" && hung.length > 1 ? "outboards" : name] ?? name;
  const stated = draft.stated === null ? [] : [draft.agrees ? all.agrees : fill(draft.up > draft.stated ? all.deeper : all.shallower, { stated: m2(draft.stated), by: m2(Math.abs(draft.up - draft.stated)) })];
  const out: ModuleField[] = [{ kind: "heading", text: t.heading }];
  if (!lowered.sonars.length && !hung.length) return [...out, { kind: "text", text: [fill(all.drawn, { up: m2(draft.up), part: part(draft.deepest) }), ...stated].join(" ") }];

  // one state: her sonar by the one furthest down, her outboards by the one least tilted, which is the one that reaches deepest
  const said = (texts: string[], share: number) => {
    const percent = Math.round(share * 100);
    return fill(texts[percent <= 0 ? 0 : percent >= 100 ? 1 : 2], { share: percent, boards: t.boards[hung.length > 1 ? 1 : 0] });
  };
  const things: string[] = [];
  if (lowered.sonars.length) {
    const down = Math.max(...lowered.sonars);
    out.push({ kind: "check", label: t.lowered, value: down > 0, set: (on) => set({ ...spec.gear, sonars: (spec.gear?.sonars ?? []).map(({ deployed: _, ...sonar }) => (on ? { ...sonar, deployed: 1 } : sonar)) }) });
    things.push(said(t.sonar, down));
  }
  if (hung.length) {
    const least = hung.reduce((a, b) => (b.up < a.up ? b : a));
    out.push({ kind: "check", label: t.tilted, value: tiltedOn(building), set: tilt });
    things.push(least.read ? fill(t.measured, { thing: said(t.outboards, least.up) }) : said(t.outboards, least.up));
  }
  const lines = [fill(t.now, { now: m2(draft.now), part: part(draft.reaches) }), fill(t.state, { things: things.join(", ") }), fill(t.up, { up: m2(draft.up), part: part(draft.deepest) }), ...stated, fill(t.down, { down: m2(draft.down) })];
  return [...out, { kind: "text", text: lines.join(" ") }];
}
