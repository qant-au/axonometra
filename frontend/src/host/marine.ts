// Axonometra: the marine library, a furniture pack the standalone host has built in: tanks, engines, generators,
// batteries, gyro stabilisers, safety gear and deck gear, as items the editor places, moves, turns and resizes like any other. It is
// data in the pack format (docs/packs.md) and nothing else; what each item is, beyond its drawing, is kept by its type
// in vessel/components.ts, where every size here has its source beside the item's mass.
//
// An item's box is the maker's overall size: its length along the boat, its breadth across her, its height. The parts
// inside the box are a plain drawing of the kind of thing it is; only the box and what the maker gives are measured.

import type { PackSlot } from "../live-parts.ts";
import type { FurniturePack, PackItem, PackPart } from "../packs.ts";
import { FLUID_COLOR, MARINE_PACK, RECORDS, SLOT, TANK_SIZE, type Fluid } from "../vessel/components.ts";

type More = Partial<PackPart>;
const part = (shape: PackPart["shape"]) => (x: number, z: number, w: number, d: number, y: number, h: number, color: string, more: More = {}): PackPart => ({ shape, x, z, w, d, y, h, color, ...more });
const box = part("box");
const cyl = part("cyl");
const loft = part("loft");

const STEEL = "#d0d4d9";
const RED = "#c62828";
const ORANGE = "#f08a24";

interface Entry {
  id: string;
  en: string;
  de: string;
  /** The chip of this one among its family's sizes, the same in both languages unless two are given. */
  variant?: string | [string, string];
  size: [number, number, number];
  parts: PackPart[];
  /** What of it a reading is linked to. */
  slots?: PackSlot[];
}

function family(name: string, group: string, tags: string[], entries: Entry[]): PackItem[] {
  return entries.map((e) => ({
    id: e.id,
    name: { en: e.en, de: e.de },
    size: e.size,
    parts: e.parts,
    group,
    room: [],
    tags: ["boat", "marine", ...tags],
    family: name,
    ...(e.slots ? { slots: e.slots } : {}),
    ...(e.variant ? { variant: typeof e.variant === "string" ? { en: e.variant, de: e.variant } : { en: e.variant[0], de: e.variant[1] } } : {}),
  }));
}

// ——— what moves with a reading: each item's slots, and the parts tied to them (live-parts.ts) ———

const slot = (id: string, en: string, de: string, ...domains: string[]): PackSlot => ({ id, name: { en, de }, domains });
const LEVEL = slot(SLOT.level, "Level", "Füllstand", "sensor");
const RUNNING = slot(SLOT.running, "Running", "Läuft", "binary_sensor");
const TILT = slot(SLOT.tilt, "Tilt", "Trimm", "sensor", "cover");
const CHARGE = slot(SLOT.charge, "State of charge", "Ladezustand", "sensor");
const CHARGING = slot(SLOT.charging, "Current", "Strom", "sensor");

/** A status light on its slot: green while its reading is on or above nothing, dark while it is off or nothing, red while the reading is lost. */
const light = (id: string): More => ({ bind: { slot: id, kind: "blink" } });

// ——— tanks: a frame to resize, its capacity the box's volume. The frame is open, so that what is in it shows: the 3D
// view glazes it and draws its contents from the tank's level (vessel/live.ts), to the top of the box when it is
// full. Posts and rails are in the colour of what it holds and its tray is dark, so that only its contents colour the
// inside of it. The tray, posts, rails and straps keep their thickness, the filler and the sender on the straps their
// size, and the sender's cap is the tank's status light. ———

const tank = (fluid: Fluid): PackPart[] => {
  const color = `#${FLUID_COLOR[fluid].toString(16).padStart(6, "0")}`;
  return [
    box(0, 0, 1, 1, 0, 0.04, "dark", { fix: "h", edges: true }),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(sx * 0.485, sz * 0.47, 0.03, 0.06, 0.04, 0.86, color, { fix: "wd" }))),
    ...[-1, 1].map((sz) => box(0, sz * 0.47, 1, 0.06, 0.9, 0.1, color, { fix: "dh", edges: true })),
    ...[-1, 1].map((sx) => box(sx * 0.485, 0, 0.03, 0.88, 0.9, 0.1, color, { fix: "wh" })),
    box(-0.3, 0, 0.04, 0.88, 0.9, 0.05, "metal", { fix: "wh" }),
    box(0.3, 0, 0.04, 0.88, 0.9, 0.05, "metal", { fix: "wh" }),
    cyl(0.3, 0.3, 0.05, 0.1, 0.95, 0.05, "metal", { fix: "wdh" }),
    cyl(-0.3, 0, 0.1, 0.2, 0.95, 0.05, "dark", { fix: "wdh", ...light(SLOT.level) }),
  ];
};
/** A tank as it comes from the library (vessel/components.ts). */
const TANK = TANK_SIZE;

// ——— engines ———

/**
 * An outboard, facing forward, from the three measures of its maker's drawing as shares of its box: the transom's face
 * along it (`face`, from its aft end), and up it the bracket's seat on the transom's top (`seat`) and the plate over
 * its propeller (`plate`). The cowl stands on the seat's height and is as long as the box; the leg hangs aft of the face.
 *
 * Everything but the bracket tilts with a reading of its trim, about the bracket's seat. The engine's own kinds turn a
 * part about its item's upright or its length, never across it, so a vessel plan's 3D view turns these parts itself
 * (viewer/vessel.ts) about the seat (vessel/live.ts). The kind named here links and eases them and moves nothing of
 * its own: a slide of no length. The light on the bracket says whether it runs.
 */
function outboard(face: number, seat: number, plate: number): PackPart[] {
  const x = face - 0.5;
  const tilts: More = { bind: { slot: SLOT.tilt, kind: "slide", amount: 0 } };
  return [
    box(x - 0.3, 0, 0.22, 0.05, 0, plate * 0.4, "dark", tilts),
    cyl(x - 0.3, 0, 0.5, 0.3, plate * 0.35, plate * 0.4, "dark", { axis: "x", ...tilts }),
    cyl(x - 0.57, 0, 0.04, 0.6, plate * 0.12, plate * 0.82, STEEL, { axis: "x", ...tilts }),
    box(x - 0.33, 0, 0.5, 0.45, plate, 0.012, "dark", tilts),
    box(x - 0.27, 0, 0.3, 0.32, plate, seat - plate, "dark", tilts),
    box(x - 0.02, 0, 0.14, 0.7, seat - 0.16, 0.16, "metal"),
    box(x - 0.02, 0.36, 0.06, 0.02, seat - 0.1, 0.05, "dark", light(SLOT.running)),
    loft(0, 0, 1, 1, seat, 1 - seat, "#2b2f36", { tw: 0.8, td: 0.85, top: "#3a4049", edges: true, ...tilts }),
  ];
}

/** An inboard diesel with its gear aft: sump, block and head, the flywheel housing and gearbox, belts and alternator forward, and on its head the light that says whether it runs. */
const INBOARD: PackPart[] = [
  cyl(0.3, 0, 0.06, 0.1, 0.82, 0.05, "dark", light(SLOT.running)),
  loft(0.08, 0, 0.5, 0.45, 0, 0.18, "dark", { tw: 0.6, td: 0.6 }),
  box(0.08, 0, 0.62, 0.7, 0.18, 0.42, "#5f6f7a", { edges: true }),
  box(0.08, 0, 0.58, 0.5, 0.6, 0.22, "#7b8a94"),
  box(0.08, 0, 0.3, 0.3, 0.82, 0.18, "dark"),
  cyl(-0.26, 0, 0.06, 0.9, 0.1, 0.62, "dark", { axis: "x" }),
  box(-0.39, 0, 0.2, 0.45, 0.1, 0.42, "metal"),
  cyl(-0.495, 0, 0.01, 0.25, 0.2, 0.22, STEEL, { axis: "x" }),
  cyl(0.42, 0, 0.04, 0.4, 0.2, 0.32, "dark", { axis: "x" }),
  cyl(0.32, 0.33, 0.16, 0.25, 0.55, 0.2, "metal", { axis: "x" }),
  box(-0.2, -0.32, 0.2, 0.2, 0.72, 0.28, "metal"),
  ...[-0.25, 0.3].flatMap((x) => [-0.44, 0.44].map((z) => box(x, z, 0.1, 0.12, 0.12, 0.08, "dark"))),
];

/** A generator set in its sound shield, on its base, with the light beside its panel that says whether it runs. */
const GENERATOR: PackPart[] = [
  box(0.36, 0.495, 0.08, 0.01, 0.7, 0.08, "dark", light(SLOT.running)),
  box(0, 0, 1, 1, 0, 0.06, "dark"),
  box(0, 0, 0.98, 0.98, 0.06, 0.9, "white", { edges: true }),
  loft(0, 0, 0.98, 0.98, 0.96, 0.04, "white", { tw: 0.9, td: 0.9 }),
  box(0, 0.495, 0.5, 0.01, 0.2, 0.6, STEEL),
  cyl(-0.49, 0.2, 0.02, 0.12, 0.15, 0.12, "metal", { axis: "x" }),
];

/** A gyro stabiliser: its frame on the bed, and between the two bearings it tilts on the sphere its flywheel turns in. */
const GYRO: PackPart[] = [
  box(0, 0, 1, 1, 0, 0.1, "dark"),
  box(0, -0.45, 0.3, 0.1, 0.1, 0.5, "metal"),
  box(0, 0.45, 0.3, 0.1, 0.1, 0.5, "metal"),
  ...([[0.5, 0.14, 0.1], [0.7, 0.24, 0.12], [0.8, 0.36, 0.26], [0.7, 0.62, 0.12], [0.5, 0.74, 0.1]] as const).map(([across, y, h]) => cyl(0, 0, across, across, y, h, "white")),
  cyl(0, 0, 0.2, 0.2, 0.84, 0.16, "dark"),
];

/**
 * Batteries side by side: `along` by `across` of them, each its case, its lid and its two terminals. The light in the
 * middle is green while current flows in, which Signal K sends as a current above nothing (its schema for
 * electrical.batteries: "Reversed for batteries (+ve = charging)"). Their state of charge is a bar the 3D view lays
 * over one long side (vessel/live.ts): a part of the pack's own would draw a lost reading as an empty battery.
 */
function batteries(along: number, across: number, color = "#2a2d33"): PackPart[] {
  const out: PackPart[] = [box(0, 0, 0.08, 0.14, 0.92, 0.05, "dark", light(SLOT.charging))];
  for (let i = 0; i < along; i++)
    for (let k = 0; k < across; k++) {
      const [x, z, w, d] = [(i + 0.5) / along - 0.5, (k + 0.5) / across - 0.5, 1 / along, 1 / across];
      out.push(box(x, z, w * 0.98, d * 0.98, 0, 0.86, color, { edges: true }), box(x, z, w * 0.98, d * 0.98, 0.86, 0.06, "#3b4048"));
      out.push(cyl(x - w * 0.35, z, w * 0.07, d * 0.13, 0.92, 0.08, RED), cyl(x + w * 0.35, z, w * 0.07, d * 0.13, 0.92, 0.08, "dark"));
    }
  return out;
}

// ——— safety gear ———

/** A life raft's canister in its cradle, strapped down. */
const RAFT: PackPart[] = [
  box(-0.3, 0, 0.06, 1, 0, 0.18, "metal"),
  box(0.3, 0, 0.06, 1, 0, 0.18, "metal"),
  loft(0, 0, 0.9, 0.86, 0.1, 0.42, "white", { tw: 1, td: 1 }),
  box(0, 0, 1, 1, 0.5, 0.04, STEEL),
  loft(0, 0, 1, 1, 0.54, 0.46, "white", { tw: 0.9, td: 0.86, edges: true }),
  box(-0.2, 0, 0.04, 1, 0.12, 0.88, ORANGE),
  box(0.2, 0, 0.04, 1, 0.12, 0.88, ORANGE),
];

const EPIRB: PackPart[] = [box(0, 0, 1, 1, 0, 1, "white", { edges: true }), box(0, 0.49, 0.7, 0.02, 0.2, 0.6, "#f2c200"), cyl(0.3, 0.2, 0.2, 0.3, 0.02, 0.15, "dark")];

/** A portable extinguisher: the cylinder, its valve and its handle. */
const EXTINGUISHER: PackPart[] = [cyl(0, 0, 1, 1, 0, 0.8, RED), cyl(0, 0, 0.6, 0.6, 0.8, 0.06, RED), box(0, 0, 0.5, 0.4, 0.86, 0.08, "dark"), box(0.15, 0, 0.7, 0.2, 0.94, 0.06, "dark")];

/** A fixed unit: the cylinder standing, its valve and its heat sensor. */
const SUPPRESSION: PackPart[] = [cyl(0, 0, 1, 1, 0, 0.82, RED), cyl(0, 0, 0.45, 0.45, 0.82, 0.1, "metal"), cyl(0, 0, 0.3, 0.3, 0.92, 0.08, STEEL)];

const GRAB_BAG: PackPart[] = [loft(0, 0, 1, 1, 0, 0.85, ORANGE, { tw: 0.95, td: 0.7 }), box(0, 0, 0.95, 0.7, 0.85, 0.05, "#d97a1c"), box(0, 0, 0.3, 0.15, 0.9, 0.1, "dark")];

// ——— deck gear ———

/**
 * An anchor stowed on its roller, the fluke forward. `line` is how far up its box the roller's line lies: the fluke
 * hangs below it and the roll bar stands above it, in the measures the maker gives either side of that line.
 */
function anchor(line: number): PackPart[] {
  return [
    box(-0.2, 0, 0.6, 0.25, line - 0.06, 0.06, "metal"),
    cyl(0.08, 0, 0.08, 0.25, line - 0.08, 0.08, "dark", { axis: "z" }),
    box(-0.1, 0, 0.78, 0.05, line, 0.1, STEEL),
    loft(0.45, 0, 0.08, 0.1, 0, line + 0.05, STEEL, { tx: 0.25, tw: 0.4, td: 1 }),
    box(0.2, -0.46, 0.04, 0.06, line, 0.94 - line, STEEL),
    box(0.2, 0.46, 0.04, 0.06, line, 0.94 - line, STEEL),
    box(0.2, 0, 0.04, 0.98, 0.94, 0.06, STEEL),
  ];
}

/** A vertical windlass: what stands above the deck, its gypsy under its cap, the chain's way down aft of it. */
const WINDLASS: PackPart[] = [box(0, 0, 1, 1, 0, 0.2, "metal"), cyl(0.12, 0, 0.6, 0.9, 0.2, 0.5, STEEL), cyl(0.12, 0, 0.45, 0.7, 0.7, 0.3, "metal"), box(-0.3, 0, 0.3, 0.4, 0.2, 0.25, "dark")];

/** A capstan or a winch on its base: the drum as wide as the maker gives it (a share of the base), a top over it. */
const capstan = (drum: number): PackPart[] => [cyl(0, 0, 1, 1, 0, 0.15, "metal"), cyl(0, 0, drum, drum, 0.15, 0.6, STEEL), cyl(0, 0, 0.7, 0.7, 0.75, 0.25, "metal")];
const winch = (drum: number): PackPart[] => [cyl(0, 0, 1, 1, 0, 0.25, "metal"), cyl(0, 0, drum, drum, 0.25, 0.45, STEEL), cyl(0, 0, 0.8, 0.8, 0.7, 0.15, "dark"), cyl(0, 0, 0.5, 0.5, 0.85, 0.15, "metal")];

const CLEAT: PackPart[] = [box(-0.2, 0, 0.2, 1, 0, 0.15, "metal"), box(0.2, 0, 0.2, 1, 0, 0.15, "metal"), box(-0.2, 0, 0.12, 0.6, 0.15, 0.45, "metal"), box(0.2, 0, 0.12, 0.6, 0.15, 0.45, "metal"), box(0, 0, 1, 0.45, 0.6, 0.4, "metal")];

const items: PackItem[] = [
  ...family("fuel_tank", "tech", ["tank", "fuel", "diesel", "petrol"], [
    { id: "fuel_tank_diesel", en: "Fuel Tank", de: "Kraftstofftank", variant: "Diesel", size: TANK, parts: tank("diesel"), slots: [LEVEL] },
    { id: "fuel_tank_petrol", en: "Fuel Tank", de: "Kraftstofftank", variant: ["Petrol", "Benzin"], size: TANK, parts: tank("petrol"), slots: [LEVEL] },
  ]),
  ...family("fresh_water_tank", "tech", ["tank", "water"], [{ id: "fresh_water_tank", en: "Fresh Water Tank", de: "Frischwassertank", size: TANK, parts: tank("freshWater"), slots: [LEVEL] }]),
  ...family("grey_water_tank", "tech", ["tank", "water", "waste"], [{ id: "grey_water_tank", en: "Grey Water Tank", de: "Grauwassertank", size: TANK, parts: tank("greyWater"), slots: [LEVEL] }]),
  ...family("black_water_tank", "tech", ["tank", "waste", "holding"], [{ id: "black_water_tank", en: "Black Water Tank", de: "Fäkalientank", size: TANK, parts: tank("blackWater"), slots: [LEVEL] }]),

  // The box from the maker's drawing (vessel/components.ts): the cowl's reach forward and aft of the transom's face,
  // twice its half breadth, and its height from the skeg to the cowl's top. The plate over the propeller is drawn the
  // transom height below the seat.
  ...family(
    "outboard",
    "tech",
    ["engine", "motor", "outboard"],
    ["37", "85", "147", "221"].map((kw): Entry => {
      const id = `outboard_${kw}kw`;
      const { clamp, transom, size } = RECORDS[id];
      const [face, seat] = clamp!;
      return { id, en: "Outboard", de: "Außenborder", variant: `${kw} kW`, size: size!, parts: outboard(face, seat, seat - transom! / size![2]), slots: [RUNNING, TILT] };
    }),
  ),
  // Their boxes are the maker's overall sizes with the gear (vessel/components.ts).
  ...family(
    "inboard",
    "tech",
    ["engine", "motor", "diesel", "inboard"],
    ["21", "59", "110", "235"].map((kw): Entry => ({ id: `inboard_${kw}kw`, en: "Inboard Diesel", de: "Einbaudiesel", variant: `${kw} kW`, size: RECORDS[`inboard_${kw}kw`].size!, parts: INBOARD, slots: [RUNNING] })),
  ),
  // Their boxes are the makers' sizes in the shield (vessel/components.ts).
  ...family("generator", "energy", ["generator", "genset", "power"], [
    { id: "generator_4kw", en: "Generator", de: "Generator", variant: "4 kW", size: RECORDS.generator_4kw.size!, parts: GENERATOR, slots: [RUNNING] },
    { id: "generator_7kw", en: "Generator", de: "Generator", variant: "7 kW", size: RECORDS.generator_7kw.size!, parts: GENERATOR, slots: [RUNNING] },
    { id: "generator_17kw", en: "Generator", de: "Generator", variant: "17 kW", size: RECORDS.generator_17kw.size!, parts: GENERATOR, slots: [RUNNING] },
  ]),
  ...family(
    "gyro",
    "tech",
    ["stabiliser", "stabilizer", "gyro", "roll"],
    (
      [
        ["1000", [0.582, 0.598, 0.403]],
        ["3000", [0.68, 0.688, 0.587]],
        ["6000", [0.764, 0.755, 0.621]],
        ["10000", [0.786, 0.886, 0.604]],
      ] as const
    ).map(([nms, size]): Entry => ({ id: `gyro_${nms}nms`, en: "Gyro Stabiliser", de: "Kreiselstabilisator", variant: `${nms} N·m·s`, size: [...size], parts: GYRO })),
  ),
  ...family("battery", "energy", ["battery", "power", "12 V"], [
    { id: "battery_agm_105ah", en: "Battery", de: "Batterie", size: RECORDS.battery_agm_105ah.size!, variant: "AGM 105 Ah", parts: batteries(1, 1), slots: [CHARGE, CHARGING] },
    { id: "battery_agm_210ah", en: "Battery", de: "Batterie", size: RECORDS.battery_agm_210ah.size!, variant: "AGM 210 Ah", parts: batteries(1, 1), slots: [CHARGE, CHARGING] },
    { id: "battery_lfp_100ah", en: "Battery", de: "Batterie", size: RECORDS.battery_lfp_100ah.size!, variant: "LiFePO4 100 Ah", parts: batteries(1, 1, "#1f5fa8"), slots: [CHARGE, CHARGING] },
  ]),
  ...family("battery_bank", "energy", ["battery", "bank", "power", "12 V"], [
    { id: "battery_bank_2", en: "Battery Bank", de: "Batteriebank", size: RECORDS.battery_bank_2.size!, variant: "2 × 105 Ah", parts: batteries(1, 2), slots: [CHARGE, CHARGING] },
    { id: "battery_bank_4", en: "Battery Bank", de: "Batteriebank", size: RECORDS.battery_bank_4.size!, variant: "4 × 105 Ah", parts: batteries(2, 2), slots: [CHARGE, CHARGING] },
  ]),

  ...family("life_raft", "household", ["safety", "life raft", "liferaft"], [
    { id: "life_raft_4", en: "Life Raft", de: "Rettungsinsel", variant: ["4 Persons", "4 Personen"], size: [0.71, 0.49, 0.24], parts: RAFT },
    { id: "life_raft_6", en: "Life Raft", de: "Rettungsinsel", variant: ["6 Persons", "6 Personen"], size: [0.71, 0.49, 0.28], parts: RAFT },
    { id: "life_raft_8", en: "Life Raft", de: "Rettungsinsel", variant: ["8 Persons", "8 Personen"], size: [0.8, 0.52, 0.28], parts: RAFT },
  ]),
  ...family("epirb", "household", ["safety", "beacon", "distress"], [{ id: "epirb", en: "EPIRB", de: "EPIRB", size: [0.191, 0.121, 0.237], parts: EPIRB }]),
  ...family("extinguisher", "household", ["safety", "fire"], [
    { id: "extinguisher_1kg", en: "Fire Extinguisher", de: "Feuerlöscher", variant: "1 kg", size: [0.085, 0.085, 0.33], parts: EXTINGUISHER },
    { id: "extinguisher_2kg", en: "Fire Extinguisher", de: "Feuerlöscher", variant: "2 kg", size: [0.108, 0.108, 0.391], parts: EXTINGUISHER },
  ]),
  ...family("fire_suppression", "household", ["safety", "fire", "engine room"], [
    { id: "fire_suppression_3m3", en: "Engine Room Fire Suppression", de: "Löschanlage Motorraum", variant: "2.8 m³", size: [0.11, 0.11, 0.396], parts: SUPPRESSION },
    { id: "fire_suppression_14m3", en: "Engine Room Fire Suppression", de: "Löschanlage Motorraum", variant: "14.1 m³", size: [0.18, 0.18, 0.696], parts: SUPPRESSION },
  ]),
  ...family("grab_bag", "household", ["safety", "ditch bag"], [{ id: "grab_bag", en: "Grab Bag", de: "Notfalltasche", size: [0.533, 0.152, 0.368], parts: GRAB_BAG }]),

  // Rocna's dimensions: length and width overall; the height is the roll bar's above the roller's line and the fluke's below it.
  ...family(
    "anchor",
    "outdoor",
    ["anchor", "bow roller", "ground tackle"],
    (
      [
        ["anchor_6kg", "6 kg", [0.63, 0.315], 0.15, 0.123],
        ["anchor_10kg", "10 kg", [0.724, 0.365], 0.174, 0.133],
        ["anchor_15kg", "15 kg", [0.83, 0.415], 0.205, 0.156],
        ["anchor_25kg", "25 kg", [0.971, 0.485], 0.233, 0.184],
        ["anchor_40kg", "40 kg", [1.142, 0.57], 0.278, 0.224],
      ] as [string, string, [number, number], number, number][]
    ).map(([id, variant, [length, width], above, below]): Entry => ({ id, en: "Anchor on Bow Roller", de: "Anker auf Bugrolle", variant, size: [length, width, Math.round((above + below) * 1000) / 1000], parts: anchor(below / (above + below)) })),
  ),
  // Lewmar's catalogue: the footprint on deck and the height above it.
  ...family("windlass", "outdoor", ["anchor", "windlass", "winch"], [
    { id: "windlass_320kg", en: "Windlass", de: "Ankerwinde", variant: "320 kg", size: [0.196, 0.128, 0.069], parts: WINDLASS },
    { id: "windlass_850kg", en: "Windlass", de: "Ankerwinde", variant: "850 kg", size: [0.221, 0.157, 0.092], parts: WINDLASS },
    { id: "windlass_1250kg", en: "Windlass", de: "Ankerwinde", variant: "1250 kg", size: [0.277, 0.188, 0.107], parts: WINDLASS },
  ]),
  // The base's diameter, the height above the deck and the drum's diameter.
  ...family("capstan", "outdoor", ["capstan", "mooring", "warping"], [
    { id: "capstan_750kg", en: "Capstan", de: "Spill", variant: "750 kg", size: [0.165, 0.165, 0.137], parts: capstan(90 / 165) },
    { id: "capstan_1250kg", en: "Capstan", de: "Spill", variant: "1250 kg", size: [0.215, 0.215, 0.196], parts: capstan(108 / 215) },
  ]),
  ...family("winch", "outdoor", ["winch", "sheet", "halyard", "sailing"], [
    { id: "winch_16", en: "Sheet Winch", de: "Schotwinsch", variant: ["Size 16", "Größe 16"], size: [0.121, 0.121, 0.146], parts: winch(65.7 / 121) },
    { id: "winch_40", en: "Sheet Winch", de: "Schotwinsch", variant: ["Size 40", "Größe 40"], size: [0.148, 0.148, 0.173], parts: winch(74 / 148) },
    { id: "winch_58", en: "Sheet Winch", de: "Schotwinsch", variant: ["Size 58", "Größe 58"], size: [0.228, 0.228, 0.266], parts: winch(118 / 228) },
  ]),
  // Suncor's lengths, base widths and heights, published in inches.
  ...family("cleat", "outdoor", ["cleat", "mooring"], [
    { id: "cleat_150mm", en: "Cleat", de: "Klampe", variant: "150 mm", size: [0.152, 0.045, 0.032], parts: CLEAT },
    { id: "cleat_250mm", en: "Cleat", de: "Klampe", variant: "250 mm", size: [0.251, 0.069, 0.048], parts: CLEAT },
    { id: "cleat_300mm", en: "Cleat", de: "Klampe", variant: "300 mm", size: [0.305, 0.071, 0.056], parts: CLEAT },
  ]),
];

/**
 * The marine library, as the host hands it to the engine with its other packs. It says it has a module, the one that
 * shows her readings (marine-module.ts); the host tells the engine so only where it is given that module's code.
 */
export const MARINE_LIBRARY: FurniturePack = {
  id: MARINE_PACK,
  release: 1,
  module: { api: 1, kind: "readings", approved: true },
  name: "Marine",
  publisher: "Axonometra",
  licensee: null,
  description: "Tanks, engines, generators, batteries, gyro stabilisers, safety gear and deck gear for a plan drawn in a vessel.",
  items,
};

export { MARINE_MODULE } from "./marine-module.ts";
