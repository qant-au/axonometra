// Gear for the catalogue's hulls and the example boat. Each recipe is what the planner proposes (vessel/gear-fit.ts)
// for that Ship-D example with the engines its comment names, kept here as data so the hull viewer and the example
// plans carry none of the fitting code. vessel/gear-fit.test.ts holds each to the proposal, so a rule changed there
// shows here as a failing test. A catalogue hull has no plan, so its drives name no engine; the example boat's do.

import type { GearSpec } from "./gear.ts";

/** The 14 m trawler with one 110 kW inboard, asked for thrusters, a pair of fins and a lowering sonar. */
export const TRAWLER_GEAR: GearSpec = {
  shafts: [
    { hub: [1.457, -0.748, 0], angle: 8, length: 1.481, diameter: 0.035, propeller: { diameter: 0.533, blades: 3 } },
  ],
  rudders: [
    { root: [1.324, -0.086, 0], rootChord: 0.625, tipChord: 0.511, span: 0.852, thickness: 0.1, stock: 0.17 },
  ],
  seaChests: [
    { x: 4.371, off: 0, length: 0.296, width: 0.222, height: 1.204 },
  ],
  fittings: [
    { kind: "transducer", where: { x: 6.833, off: 0.252 }, diameter: 0.084, name: "depth" },
    { kind: "discharge", where: { x: 2.112, y: 0.35, side: 1 }, diameter: 0.052, name: "bilge" },
  ],
  windows: [
    { x: 4.375, y: 0.7, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 4.375, y: 0.7, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 5.575, y: 0.7, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 5.575, y: 0.7, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 6.775, y: 0.7, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 6.775, y: 0.7, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 7.975, y: 0.7, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 7.975, y: 0.7, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 9.175, y: 0.7, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 9.175, y: 0.7, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 10.375, y: 0.7, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 10.375, y: 0.7, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 11.575, y: 0.7, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 11.575, y: 0.7, side: 1, width: 0.3, height: 0.3, round: true },
  ],
  thrusters: [
    { x: 12.95, y: -0.185, diameter: 0.185 },
  ],
  sonars: [
    { x: 9.333, off: 0, diameter: 0.152, stroke: 0.25, trunk: 1 },
  ],
  fins: [
    { root: [7, -0.66, -1.74], rootChord: 0.873, tipChord: 0.645, span: 0.369, direction: -43.8, travel: 45 },
    { root: [7, -0.66, 1.74], rootChord: 0.873, tipChord: 0.645, span: 0.369, direction: 43.8, travel: 45 },
  ],
};

/** The 11 m launch with two 235 kW inboards, asked for pods. */
export const LAUNCH_PODS: GearSpec = {
  pods: [
    { x: 1.283, off: -0.88, drop: 0.45, length: 0.8, diameter: 0.21, propeller: { diameter: 0.584, blades: 3 }, twin: true, ahead: true },
    { x: 1.283, off: 0.88, drop: 0.45, length: 0.8, diameter: 0.21, propeller: { diameter: 0.584, blades: 3 }, twin: true, ahead: true },
  ],
  keels: [
    { root: [5.491, -0.541, 0], rootChord: 3.3, tipChord: 3.3, span: 0.484, thickness: 0.04 },
  ],
  fittings: [
    { kind: "transducer", where: { x: 5.941, off: 0 }, diameter: 0.084, name: "depth" },
    { kind: "intake", where: { x: 2.753, off: -1.468 }, diameter: 0.074, name: "engine" },
    { kind: "intake", where: { x: 2.753, off: 1.468 }, diameter: 0.074, name: "engine" },
    { kind: "discharge", where: { x: 1.377, y: 0.35, side: 1 }, diameter: 0.052, name: "bilge" },
  ],
};

/** The 11 m launch with two 235 kW inboards, asked for waterjets. */
export const LAUNCH_JETS: GearSpec = {
  jets: [
    { at: [0.146, -0.002, -0.88], coupling: 0.4503, intake: 0.762, width: 0.386, aft: 0.609, height: 0.44, impeller: 0.215 },
    { at: [0.146, -0.002, 0.88], coupling: 0.4503, intake: 0.762, width: 0.386, aft: 0.609, height: 0.44, impeller: 0.215 },
  ],
  fittings: [
    { kind: "transducer", where: { x: 5.5, off: 0.084 }, diameter: 0.084, name: "depth" },
    { kind: "intake", where: { x: 2.753, off: -1.468 }, diameter: 0.074, name: "engine" },
    { kind: "intake", where: { x: 2.753, off: 1.468 }, diameter: 0.074, name: "engine" },
    { kind: "discharge", where: { x: 1.377, y: 0.35, side: 1 }, diameter: 0.052, name: "bilge" },
  ],
};

/** The 12 m planing cruiser with two 235 kW inboards where the wizard beds them, asked for sterndrives and a bow thruster. */
export const CRUISER_STERNDRIVES: GearSpec = {
  legs: [
    { at: [0.136, -0.133, -0.88], drop: 0.607, reach: 0.665, propeller: { diameter: 0.406, blades: 3 }, twin: true },
    { at: [0.136, -0.133, 0.88], drop: 0.607, reach: 0.665, propeller: { diameter: 0.406, blades: 3 }, twin: true },
  ],
  fittings: [
    { kind: "transducer", where: { x: 6, off: 0.084 }, diameter: 0.084, name: "depth" },
    { kind: "intake", where: { x: 3.003, off: -1.468 }, diameter: 0.074, name: "engine" },
    { kind: "intake", where: { x: 3.003, off: 1.468 }, diameter: 0.074, name: "engine" },
    { kind: "discharge", where: { x: 1.502, y: 0.35, side: 1 }, diameter: 0.052, name: "bilge" },
  ],
  windows: [
    { x: 3.973, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 3.973, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 5.173, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 5.173, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 6.373, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 6.373, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 7.573, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 7.573, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 8.773, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 8.773, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 9.973, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 9.973, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
  ],
  thrusters: [
    { x: 10, y: -0.185, diameter: 0.185 },
  ],
};

/** The same cruiser and engines, asked for a bow thruster and no kind of drive: her bottom has no line for a shaft from engines so far aft, so they stand reversed on V-drives. */
export const CRUISER_VEES: GearSpec = {
  shafts: [
    { hub: [1.441, -0.853, -0.88], angle: 12, length: 2.282, diameter: 0.045, propeller: { diameter: 0.584, blades: 3, hand: "left" }, vee: { drop: 0.246, length: 0.37 } },
    { hub: [1.441, -0.853, 0.88], angle: 12, length: 2.282, diameter: 0.045, propeller: { diameter: 0.584, blades: 3 }, vee: { drop: 0.246, length: 0.37 } },
  ],
  keels: [
    { root: [5.286, -0.642, 0], rootChord: 3.6, tipChord: 3.6, span: 0.522, thickness: 0.04 },
  ],
  rudders: [
    { root: [1.295, -0.437, -0.88], rootChord: 0.352, tipChord: 0.288, span: 0.48, thickness: 0.1, stock: 0.17 },
    { root: [1.295, -0.437, 0.88], rootChord: 0.352, tipChord: 0.288, span: 0.48, thickness: 0.1, stock: 0.17 },
  ],
  fittings: [
    { kind: "transducer", where: { x: 5.736, off: 0 }, diameter: 0.084, name: "depth" },
    { kind: "intake", where: { x: 3.003, off: -1.468 }, diameter: 0.074, name: "engine" },
    { kind: "intake", where: { x: 3.003, off: 1.468 }, diameter: 0.074, name: "engine" },
    { kind: "discharge", where: { x: 1.502, y: 0.35, side: 1 }, diameter: 0.052, name: "bilge" },
  ],
  windows: [
    { x: 3.973, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 3.973, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 5.173, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 5.173, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 6.373, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 6.373, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 7.573, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 7.573, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 8.773, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 8.773, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 9.973, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 9.973, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
  ],
  thrusters: [
    { x: 10, y: -0.185, diameter: 0.185 },
  ],
};

/** The 10 m sailing yacht with her fin keel and spade rudder and one 21 kW inboard: a saildrive, and her own rudder serves. */
export const SLOOP_SAILDRIVE: GearSpec = {
  saildrives: [
    { x: 2.137, off: 0, drop: 0.328, propeller: { diameter: 0.406, blades: 3 } },
  ],
  fittings: [
    { kind: "transducer", where: { x: 6.05, off: 0 }, diameter: 0.084, name: "depth" },
    { kind: "intake", where: { x: 2.494, off: 0.325 }, diameter: 0.041, name: "engine" },
    { kind: "discharge", where: { x: 1.247, y: 0.35, side: 1 }, diameter: 0.052, name: "bilge" },
  ],
  windows: [
    { x: 3.152, y: 0.575, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 3.152, y: 0.575, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 4.352, y: 0.575, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 4.352, y: 0.575, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 5.552, y: 0.575, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 5.552, y: 0.575, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 6.752, y: 0.575, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 6.752, y: 0.575, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 7.951, y: 0.575, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 7.951, y: 0.575, side: 1, width: 0.3, height: 0.3, round: true },
  ],
};

/** The example cruiser (plans/examples.ts), her two 235 kW inboards 4.5 m from her stern, asked for a bow thruster: her drives name her plan's engines. */
export const CRUISER_SHAFTS: GearSpec = {
  shafts: [
    { hub: [0.621, -0.835, -0.88], angle: 11.5, length: 3.275, diameter: 0.045, propeller: { diameter: 0.584, blades: 3, hand: "left" }, engine: "furniture_1" },
    { hub: [0.621, -0.835, 0.88], angle: 11.5, length: 3.275, diameter: 0.045, propeller: { diameter: 0.584, blades: 3 }, engine: "furniture_2" },
  ],
  keels: [
    { root: [4.466, -0.589, 0], rootChord: 3.6, tipChord: 3.6, span: 0.558, thickness: 0.04 },
  ],
  rudders: [
    { root: [0.475, -0.361, -0.88], rootChord: 0.354, tipChord: 0.29, span: 0.483, thickness: 0.1, stock: 0.17 },
    { root: [0.475, -0.361, 0.88], rootChord: 0.354, tipChord: 0.29, span: 0.483, thickness: 0.1, stock: 0.17 },
  ],
  fittings: [
    { kind: "transducer", where: { x: 4.916, off: 0 }, diameter: 0.084, name: "depth" },
    { kind: "intake", where: { x: 4.5, off: -1.468 }, diameter: 0.074, name: "engine" },
    { kind: "intake", where: { x: 4.5, off: 1.468 }, diameter: 0.074, name: "engine" },
    { kind: "discharge", where: { x: 2.25, y: 0.35, side: 1 }, diameter: 0.052, name: "bilge" },
  ],
  windows: [
    { x: 5.47, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 5.47, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 6.67, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 6.67, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 7.87, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 7.87, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 9.07, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 9.07, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
    { x: 10.27, y: 0.675, side: -1, width: 0.3, height: 0.3, round: true },
    { x: 10.27, y: 0.675, side: 1, width: 0.3, height: 0.3, round: true },
  ],
  thrusters: [
    { x: 10, y: -0.185, diameter: 0.185 },
  ],
};
