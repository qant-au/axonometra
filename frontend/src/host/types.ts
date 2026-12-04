// Axonometra: what a host gives the engine. Home Assistant is one host (the integration); the standalone
// host here is another, and a Signal K host will be a third. The engine itself only ever sees the
// HomeAssistant-shaped object that createHass() builds from these.

import type { Building } from "../model.ts";
import type { FurniturePack } from "../packs.ts";
import type { HassEntity } from "../types.ts";
import type { VesselDetails } from "../wizard/details.ts";

/** Where the plan and its pictures live. */
export interface PlanStore {
  /** The saved plan and its revision, or null when nothing has been saved yet. */
  load(): Promise<{ building: Building; revision: number } | null>;
  save(building: Building, revision: number): Promise<void>;
  loadImage(id: string): Promise<string | null>;
  saveImage(id: string, data: string): Promise<void>;
}

/** A saved plan, as the start page lists it under "Open Existing". */
export interface SavedPlan {
  id: string;
  name: string;
}

/**
 * The saved plans a person may open from the start page, besides a file from disk. The embedding application
 * decides whose they are, so different people are offered different plans.
 */
export interface SavedPlans {
  /** In the order they are shown. */
  list(): Promise<SavedPlan[]>;
  /** The plan with this id. The planner shows it and saves it to the store, so the store is where it is kept from then on. */
  open(id: string): Promise<Building>;
}

/**
 * The outside world the plan reacts to: one state per signal, in Home Assistant's entity shape so the
 * engine's device bindings work unchanged. A Signal K source maps paths to signals; a simulator invents them.
 */
export interface SignalSource {
  /** The current states, keyed by signal id. */
  states(): Record<string, HassEntity>;
  /** Called after any state changes; returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** A command from the plan (a tap on a light, a slider). Absent: the source is read-only. */
  act?(domain: string, service: string, data: Record<string, unknown>): Promise<void>;
  /**
   * What the source's boat says of herself: her measures and what she carries (vessel-details.ts), for the editor
   * to read into her plan. Absent: the source is no boat's data, and the editor does not offer to read it.
   */
  details?(): VesselDetails;
}

export interface HostOptions {
  store: PlanStore;
  /** The saved plans the start page offers under "Open Existing". Absent: a file from disk only. */
  plans?: SavedPlans;
  /** Absent: a plan with no live data (pure planning). */
  signals?: SignalSource;
  /** The furniture packs this host has built in, such as the marine library (marine.ts). Absent: the built-in furniture only. */
  packs?: () => FurniturePack[] | Promise<FurniturePack[]>;
  /**
   * The code of a built-in pack's module (the engine's modules.ts), by the pack's id: one JavaScript module that
   * imports nothing, such as the marine library's MARINE_MODULE. The engine loads and runs it as the page's own
   * code. Absent, or null for a pack: that pack is handed to the engine as plain furniture.
   */
  modules?: (packId: string) => string | null | Promise<string | null>;
  /** BCP 47 language: English and German are built in, 16 more load from lang/ when chosen; others fall back to English. Default: the browser's. */
  language?: string;
  /** Whether the viewer may open the editor. Default true. */
  admin?: boolean;
  /** For the sun and the time of day: the site's position. */
  location?: { latitude: number; longitude: number; timeZone?: string };
  /**
   * Whether the planner shows its Home Assistant-only parts (Assist, the room device panel, time travel, cameras,
   * weather, services, the energy dashboard, Home Assistant areas and devices). Default false: a host turns it on
   * only when it bridges to a Home Assistant.
   */
  homeAssistant?: boolean;
}
