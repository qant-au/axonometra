// Axonometra: what the marine library's items are, beyond their drawing (host/marine.ts): what kind of thing each is,
// how it is fixed in the boat, what it weighs and where a boat's data reports it. Kept by item type and apart from the
// pack, because each bundle has its own copy of the pack list and the vessel bundle has none.
//
// Every figure is its maker's published one, named beside it and read in December 2026, or follows from the item's
// box. No maker gives a centre of gravity, so an item weighs at the middle of its box.

import { ALUMINIUM } from "../hull/loads.ts";

/** The marine pack's id, and the start of its items' types in a plan. */
export const MARINE_PACK = "axonometra.marine";
export const MARINE = `pack:${MARINE_PACK}:`;

export type ComponentKind = "tank" | "engine" | "generator" | "battery" | "stabiliser" | "safety" | "deck";

export type Fluid = "diesel" | "petrol" | "freshWater" | "greyWater" | "blackWater";

export interface ComponentRecord {
  kind: ComponentKind;
  /**
   * How it is fixed, where that changes what the placement check holds it to (check.ts). Without one it stands on a
   * level like anything else: wholly inside the plating, and wholly under the sole when it is below it.
   * - `bed`: on bearers on her bottom, and free to stand up through the sole (an engine under its box);
   * - `transom`: an outboard, clamped on a mount outside the hull;
   * - `stem`: over the stemhead and reaching past it (an anchor on its roller): only its middle is held inside.
   */
  mount?: "bed" | "transom" | "stem";
  /** Its mass as the maker gives it (kg). A tank has none: it is weighed from its box (tankMass). */
  mass?: number;
  /** What a tank holds. */
  fluid?: Fluid;
  /** An outboard: where its bracket seats on the top of the transom's outside face, as shares of its box along it (from its aft end) and up it. */
  clamp?: [number, number];
  /** An outboard: the transom height its maker gives for its shaft (m). */
  transom?: number;
  /**
   * An engine, a generator or a battery: its box as it comes (m), its length, breadth and height. The pack takes it
   * from here, and so does a plan that is given what she carries (wizard/equipment.ts, place.ts).
   */
  size?: [number, number, number];
  /** A battery: what it holds as its maker rates it (J), its ampere-hours at its nominal voltage. */
  energy?: number;
  /** A gyro stabiliser: the heaviest boat its maker gives it (kg). */
  boat?: number;
  /** Where a boat's data reports it: the Signal K group its own key goes under. */
  path?: string;
}

/**
 * What a tank's contents weigh (kg/m³). Fuels: UK Government GHG Conversion Factors 2026, "Fuel properties" (100 %
 * mineral diesel 830.565, 100 % mineral petrol 746.269). Fresh water at 15 °C: ITTC Recommended Procedure
 * 7.5-02-01-03 (2011), table 1 (999.1026). Grey and black water have no published figure and are weighed as fresh.
 */
export const DENSITY: Record<Fluid, number> = { diesel: 830.6, petrol: 746.3, freshWater: 999.1, greyWater: 999.1, blackWater: 999.1 };

/**
 * The wall of a metal fuel tank (m): the least ISO 21487 allows an aluminium alloy tank, for diesel and for petrol
 * (clause 4.3.9, table 1: 2,0 mm; read from the 2006 edition's public preview). The tank is taken to be of the hull's
 * alloy. A water tank's wall has no published least, so a water tank is weighed by its contents alone.
 */
export const FUEL_TANK_WALL = 0.002;

/**
 * The slots of a marine item that a reading is linked to. The library gives each item its own (host/marine.ts), and a
 * placed item's `binds` names the signal for each: a tank's level, whether an engine or a generator runs, how far an
 * outboard is tilted, a battery's state of charge and whether it is charging.
 */
export const SLOT = { level: "level", running: "running", tilt: "tilt", charge: "charge", charging: "charging" } as const;

/** The slots an item takes readings on, by what it is; none for an item that takes no reading. */
export function slotsOf(r: ComponentRecord): string[] {
  if (r.kind === "tank") return [SLOT.level];
  if (r.kind === "engine") return r.mount === "transom" ? [SLOT.running, SLOT.tilt] : [SLOT.running];
  if (r.kind === "generator") return [SLOT.running];
  return r.kind === "battery" ? [SLOT.charge, SLOT.charging] : [];
}

/**
 * Where under a thing of her data each slot's reading is, as Signal K names it (specification, schemas/groups). Whether
 * a thing runs is no path of hers: it is a signal the host makes on the thing's own key (host/vessel-signals.ts).
 */
export const SLOT_READING: Record<string, string> = { [SLOT.level]: ".currentLevel", [SLOT.running]: "", [SLOT.tilt]: ".drive.trimState", [SLOT.charge]: ".capacity.stateOfCharge", [SLOT.charging]: ".current" };

/**
 * How far an outboard tilts, from upright to fully up (degrees). Suzuki, whose outboards the library draws, publishes
 * no angle. Yamaha's specifications for its in-line four outboards give "Degree of Tilt 70°"
 * (yamahaoutboards.com/outboards/350-150-hp/in-line-4, read in December 2026).
 */
export const OUTBOARD_TILT = 70;

/** A tank as it comes from the library (m): 100 litres. It is resized to what it holds, and its capacity is its box's volume. */
export const TANK_SIZE: [number, number, number] = [1, 0.5, 0.2];

/** What a tank's contents are drawn in (sRGB): the colour its frame has in the library. */
export const FLUID_COLOR: Record<Fluid, number> = { diesel: 0xb03a2e, petrol: 0xd98a1f, freshWater: 0x2f7fc1, greyWater: 0x8a949e, blackWater: 0x3a3f45 };

/**
 * The records, by the item's id in the pack. An item's size is in the pack, from the same source as its mass here; an
 * engine's, a generator's and a battery's are here. Made in one call marked as free of side effects, so a bundle that
 * asks for none of it carries none of it.
 */
export const RECORDS: Record<string, ComponentRecord> = /* @__PURE__ */ (() => {
  const tank = (fluid: Fluid, path: string): ComponentRecord => ({ kind: "tank", fluid, path });
  const m = (mm: number) => Math.round(mm) / 1000;
  /**
   * An outboard from its maker's outline drawing (mm): how far it reaches forward and aft of the transom's face, its
   * breadth, its height, its cowl's top above the seat, and the transom height for its shaft.
   */
  const outboard = (mass: number, [fore, aft]: [number, number], breadth: number, height: number, cowl: number, transom: number): ComponentRecord => ({
    kind: "engine",
    mount: "transom",
    mass,
    clamp: [aft / (fore + aft), (height - cowl) / height],
    transom: m(transom),
    size: [m(fore + aft), m(breadth), m(height)],
    path: "propulsion",
  });
  /** An inboard with its gear, from its maker's overall length, breadth and height (mm). */
  const inboard = (mass: number, [length, breadth, height]: [number, number, number]): ComponentRecord => ({ kind: "engine", mount: "bed", mass, size: [m(length), m(breadth), m(height)], path: "propulsion" });
  type Size = [number, number, number];
  const generator = (mass: number, size: Size): ComponentRecord => ({ kind: "generator", mount: "bed", mass, size });
  /** A battery of so many ampere-hours at its nominal voltage. */
  const battery = (mass: number, size: Size, ah: number, volts = 12): ComponentRecord => ({ kind: "battery", mass, size, energy: ah * volts * 3600, path: "electrical.batteries" });
  /** A gyro stabiliser on its bed, and the boat weight its maker gives it in short tons of 2000 lb (907.18474 kg). */
  const gyro = (mass: number, tons: number): ComponentRecord => ({ kind: "stabiliser", mount: "bed", mass, boat: Math.round(tons * 907.18474) });
  const safety = (mass: number): ComponentRecord => ({ kind: "safety", mass });
  const deck = (mass: number): ComponentRecord => ({ kind: "deck", mass });

  return {
    fuel_tank_diesel: tank("diesel", "tanks.fuel"),
    fuel_tank_petrol: tank("petrol", "tanks.fuel"),
    fresh_water_tank: tank("freshWater", "tanks.freshWater"),
    grey_water_tank: tank("greyWater", "tanks.wasteWater"),
    black_water_tank: tank("blackWater", "tanks.blackWater"),

    // Outboards, from the outline drawings in Suzuki's product information sheets (assets.suzukimarine.com), the only
    // maker found to publish where the bracket seats. Each drawing is measured from the transom's top aft corner.
    // DF50AV, 36.8 kW, shaft L (DF50AV-60AV-Product-Info-Brochure.pdf): 114 kg without propeller and oil.
    // DF115BG, 84.6 kW, shaft L (DF115B-DF140B-Product-Info.pdf): 190 kg. Its breadth, which the sheet does not draw,
    // is Suzuki Japan's (www1.suzuki.co.jp/marine/lineup/df140bg_115bg).
    // DF200, 147.1 kW, shaft X (DF250_DF225_DF200_ProductInformation.pdf): 275 kg.
    // DF300AP, 220.7 kW, shaft X (Suzuki-DF300AP-DF250AP.pdf): 274 kg dry.
    outboard_37kw: outboard(114, [45, 597], 378, 1436, 525, 525),
    outboard_85kw: outboard(190, [188, 640], 520, 1624, 704, 534),
    outboard_147kw: outboard(275, [179.78, 719.73], 572, 1833.43, 763, 635),
    outboard_221kw: outboard(274, [154, 778], 564, 1889, 821, 635),

    // Inboard diesels, dry and with their gear: Yanmar's data sheets (yanmar.com/marine/product/engines/), which give
    // the length with the gear, the width and the height.
    // 3YM30AE, 21.3 kW, with KM2P-1: 137 kg. 4JH80, 58.8 kW, with KM4A2: 257.5 kg.
    // 4LV150, 110 kW, with KMH50A: 388 kg. 8LV320, 235 kW, with KMH50A: 487 kg.
    inboard_21kw: inboard(137, [715, 485, 545]),
    inboard_59kw: inboard(257.5, [909, 613, 675]),
    inboard_110kw: inboard(388, [1151, 755, 772]),
    inboard_235kw: inboard(487, [1340, 880, 766]),

    // Generator sets in their sound shields, by their output at 50 Hz, each with its maker's size in the shield.
    // Cummins Onan QD 4/5 kW (MDKBH), brochure of October 2021: 166 kg.
    // Northern Lights M773LW3GN (northern-lights.com/m773lw3g): 244 kg dry and 19.5 kg of enclosure.
    // Cummins Onan QD 17/21.5 kW (MDKDR), flyer of October 2021: 422 kg.
    generator_4kw: generator(166, [0.662, 0.511, 0.524]),
    generator_7kw: generator(263.5, [0.888, 0.559, 0.617]),
    generator_17kw: generator(422, [1.127, 0.602, 0.698]),

    // Gyro stabilisers, by the angular momentum of their flywheels: Seakeeper 1, 3, 6 and 10 (seakeeper.com, each
    // model's page and its "Technical Specifications"): 166, 249, 395 and 584 kg, and "Boat Weight: Up to" about 5.5,
    // 10.5, 24 and 36 tons. The pages give feet, pounds and dollars and do not say which ton: it is read as the short
    // ton, the lightest there is, so that no gyro is said to suit a boat it may not.
    gyro_1000nms: gyro(166, 5.5),
    gyro_3000nms: gyro(249, 10.5),
    gyro_6000nms: gyro(395, 24),
    gyro_10000nms: gyro(584, 36),

    // Batteries, 12 V. Lifeline GPL-31T, 105 Ah: 29 kg, and GPL-4DL, 210 Ah: 56.2 kg (lifelinebatteries.com).
    // Victron Lithium Smart 12,8 V 100 Ah: 14 kg (victronenergy.com, data sheet). A bank is that many of the 105 Ah
    // battery side by side; what holds them is not weighed. Each with its maker's size, and what it holds at its
    // nominal voltage: 12 V, the lithium battery 12.8 V.
    battery_agm_105ah: battery(29, [0.328, 0.171, 0.236], 105),
    battery_agm_210ah: battery(56.2, [0.527, 0.221, 0.22], 210),
    battery_lfp_100ah: battery(14, [0.321, 0.152, 0.197], 100, 12.8),
    battery_bank_2: battery(58, [0.328, 0.342, 0.236], 210),
    battery_bank_4: battery(116, [0.656, 0.342, 0.236], 420),

    // Life rafts packed in their canisters: Ocean Safety Ocean ISO, under 24 hours (data sheet V3): 30, 37 and 40.5 kg.
    life_raft_4: safety(30),
    life_raft_6: safety(37),
    life_raft_8: safety(40.5),
    // Ocean Signal EPIRB3 Pro in its automatic release housing (oceansignal.com/products/epirb3-pro): 1.252 kg.
    epirb: safety(1.252),
    // Dry powder extinguishers, filled: Jactone 1 kg ABC: 1.96 kg, and Jactone marine (MED) 2 kg ABC: 3.2 kg (jactone.com).
    extinguisher_1kg: safety(1.96),
    extinguisher_2kg: safety(3.2),
    // Automatic engine room units, by the space they protect: Fireboy-Xintex CG2 manual, revision J. The maker gives
    // their shipping weight: 6.4 kg for 2.8 m³, 24.8 kg for 14.1 m³.
    fire_suppression_3m3: safety(6.4),
    fire_suppression_14m3: safety(24.8),
    // ACR RapidDitch Express (acrartex.com), the bag empty: 0.68 kg.
    grab_bag: safety(0.68),

    // Anchors: Rocna, by their own mass (rocna.com/anchor-dimensions). The roller under one is drawn and not weighed:
    // its makers give a roller's weight for their own anchors only.
    anchor_6kg: { ...deck(6), mount: "stem", path: "navigation.anchor" },
    anchor_10kg: { ...deck(10), mount: "stem", path: "navigation.anchor" },
    anchor_15kg: { ...deck(15), mount: "stem", path: "navigation.anchor" },
    anchor_25kg: { ...deck(25), mount: "stem", path: "navigation.anchor" },
    anchor_40kg: { ...deck(40), mount: "stem", path: "navigation.anchor" },
    // Vertical windlasses with a gypsy only, by their greatest pull: Lewmar V700: 6.5 kg, V2: 19 kg, V4: 29 kg
    // (Lewmar's catalogue, pages 24 to 30). The weight is the whole unit's; only what stands above the deck is drawn.
    windlass_320kg: deck(6.5),
    windlass_850kg: deck(19),
    windlass_1250kg: deck(29),
    // Capstans, by their greatest pull: Lewmar C3: 12 kg, C4: 25 kg (the same catalogue, pages 46 and 47).
    capstan_750kg: deck(12),
    capstan_1250kg: deck(25),
    // Self-tailing winches in alloy: Lewmar Ocean 16ST: 2.9 kg, 40ST: 4.9 kg, 58ST: 14.3 kg (the same catalogue, page 226).
    winch_16: deck(2.9),
    winch_40: deck(4.9),
    winch_58: deck(14.3),
    // Stainless cleats: Suncor Herreshoff, 6, 10 and 12 inches long: 0.18, 0.67 and 1.00 kg (suncorstainless.com).
    cleat_150mm: deck(0.18),
    cleat_250mm: deck(0.67),
    cleat_300mm: deck(1),
  };
})();

/** What a plan's item is, when it is one of the marine library's; null for anything else. */
export function recordOf(type: string): ComponentRecord | null {
  return type.startsWith(MARINE) ? (RECORDS[type.slice(MARINE.length)] ?? null) : null;
}

type Sized = { type: string; w: number; d: number; h: number };

/** A tank's capacity (m³): the volume of its box. Null for anything but a tank. */
export function tankCapacity(item: Sized): number | null {
  return recordOf(item.type)?.kind === "tank" ? item.w * item.d * item.h : null;
}

/**
 * A marine item's mass (kg), or null for an item that is none: the maker's figure, and a tank's from its box, full:
 * its contents, and round a fuel tank its wall.
 */
export function componentMass(item: Sized): number | null {
  const r = recordOf(item.type);
  if (!r) return null;
  if (r.mass !== undefined) return r.mass;
  const wall = r.fluid === "diesel" || r.fluid === "petrol" ? 2 * (item.w * item.d + item.w * item.h + item.d * item.h) * FUEL_TANK_WALL * ALUMINIUM * 1000 : 0;
  return Math.round((item.w * item.d * item.h * DENSITY[r.fluid!] + wall) * 10) / 10;
}
