// Gear for the catalogue's hulls and the example boat. Each recipe is what the planner proposes (vessel/gear-fit.ts)
// for that Ship-D example with the engines its comment names, kept here as data so the hull viewer and the example
// plans carry none of the fitting code. vessel/gear-fit.test.ts holds each to the proposal, so a rule changed there
// shows here as a failing test.

import type { GearSpec } from "./gear.ts";

/** The 14 m trawler with one 110 kW inboard, asked for thrusters, a pair of fins and a lowering sonar. */
export const TRAWLER_GEAR: GearSpec = {
  shafts: [
    { hub: [1.457, -0.748, 0], angle: 8, length: 1.481, diameter: 0.035, propeller: { diameter: 0.533, blades: 3 } },
  ],
  rudders: [
    { root: [1.324, -0.191, 0], rootChord: 0.393, tipChord: 0.321, span: 0.824 },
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

/** The 11 m launch with two 235 kW inboards on pods. */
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

/** The 12 m planing cruiser with two 235 kW inboards a quarter of her length from her stern: too far aft for shafts, so legs on her transom. */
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

/** The same cruiser with her engines 4.5 m from her stern: shafts, a rudder behind each and a keel deeper than both. The example boat's. */
export const CRUISER_SHAFTS: GearSpec = {
  shafts: [
    { hub: [0.503, -0.799, -0.88], angle: 10.5, length: 3.384, diameter: 0.045, propeller: { diameter: 0.584, blades: 3 } },
    { hub: [0.503, -0.799, 0.88], angle: 10.5, length: 3.384, diameter: 0.045, propeller: { diameter: 0.584, blades: 3 } },
  ],
  rudders: [
    { root: [0.357, -0.38, -0.88], rootChord: 0.122, tipChord: 0.1, span: 0.711 },
    { root: [0.357, -0.38, 0.88], rootChord: 0.122, tipChord: 0.1, span: 0.711 },
  ],
  keels: [
    { root: [4.348, -0.581, 0], rootChord: 3.6, tipChord: 3.6, span: 0.531, thickness: 0.04 },
  ],
  fittings: [
    { kind: "transducer", where: { x: 4.798, off: 0 }, diameter: 0.084, name: "depth" },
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
