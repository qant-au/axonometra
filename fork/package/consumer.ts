// Axonometra: a consumer of the npm package's type declarations, compiled by fork/build-package.mjs against
// dist/npm/types with skipLibCheck off, so a declaration that does not resolve or does not type-check fails the
// build. It only has to compile; nothing runs it.

import { browserPlans, browserStore, memoryStore, mountAxonometra, runningId, signalId, signalK, staticSignals, vesselSignals, vesselStore, zoneOf } from "@axonometra/editor";
import type { HostOptions, MountOptions, PathState, PlanStore, Planner, SavedPlan, SavedPlans, SignalKStatus, SignalKVessel, SignalSource, VesselState } from "@axonometra/editor";
import { MARINE_LIBRARY, MARINE_MODULE } from "@axonometra/editor/marine";
import { EXAMPLE_PLANS, examplePlan } from "@axonometra/editor/plans";

// a host's own store, written against the interface
const serverStore: PlanStore = {
  async load() {
    return null;
  },
  async save(_building, _revision) {},
  async loadImage(_id) {
    return null;
  },
  async saveImage(_id, _data) {},
};

const signals = staticSignals({ "sensor.fuel": { state: "62", attributes: { unit_of_measurement: "%" } } });
signals.set("sensor.fuel", "61");
const source: SignalSource = signals;

// a host's own saved plans for the start page, and the browser's
const mine: SavedPlan[] = [{ id: "b1", name: "Sea Breeze" }];
const serverPlans: SavedPlans = {
  list: async () => mine,
  open: async (id) => examplePlan(id).building,
};
const kept: { store: PlanStore; plans: SavedPlans } = browserPlans(null, (name) => name.trim());

// the marine library, with whatever packs of its own a host has, and the code of its module, which shows her readings
const code: string = MARINE_MODULE;
const host: HostOptions = { store: serverStore, plans: serverPlans, signals: source, packs: () => [MARINE_LIBRARY], modules: (pack) => (pack === MARINE_LIBRARY.id ? code : null), language: "en", admin: true };
const options: MountOptions = { ...host, store: browserStore("my-boat"), narrow: false };

export async function mount(target: HTMLElement): Promise<Planner> {
  const name = Object.keys(EXAMPLE_PLANS)[0] ?? "family-home-two-storey";
  const store = memoryStore({ building: examplePlan(name).building });
  const planner = await mountAxonometra(target, { ...options, ...kept, store });
  const element: HTMLElement = planner.element;
  element.dataset.mounted = "yes";
  return planner;
}

// a boat's Signal K server, read through the vessel state seam
export function follow(url: string): SignalKVessel {
  const boat = signalK({ url, paths: ["tanks.*", { path: "navigation.position", period: 1000, policy: "fixed" }], retry: { first: 500 } });
  const state: VesselState = boat;
  state.subscribe((changed) => {
    const fuel: PathState | undefined = state.get(changed[0] ?? "");
    if (fuel && zoneOf(fuel.value, fuel.meta?.zones)?.state === "alarm") boat.scope(["tanks.*"]);
  });
  const status: SignalKStatus = boat.status();
  if (status === "closed") vesselStore().apply({ updates: [{ values: [{ path: "name", value: "Test" }] }] });
  return boat;
}

// her readings as the planner's live data
export function live(boat: SignalKVessel): SignalSource {
  const signals: SignalSource = vesselSignals(boat);
  const fuel = signals.states()[signalId("tanks.fuel.port.currentLevel")];
  const running = signals.states()[runningId("propulsion.port")];
  if (fuel?.state === "unavailable" && running?.state === "on") signals.subscribe(() => undefined)();
  return signals;
}
