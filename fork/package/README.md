# @axonometra/editor

Axonometra is an open-source 3D planning engine for buildings and boats: floor plans, decks and hulls
drawn to true scale, with an editor and a 3D view you can orbit or walk through. This package puts the
whole planner into any web page, with no server and no Home Assistant behind it.

Source, issues and the Home Assistant integration: <https://github.com/qant-au/axonometra>.

## Install

```sh
npm install @axonometra/editor
```

The package has no runtime dependencies: lit and three.js are bundled into the engine, and three.js sits
in its own chunk, loaded when the 3D view opens.

## Embed

```js
import { mountAxonometra, browserStore } from "@axonometra/editor";

const planner = await mountAxonometra(document.querySelector("#plan"), {
  store: browserStore("my-plan"), // the plan is kept in this browser
});

// later
planner.destroy();
```

`mountAxonometra(target, options)` loads the engine, mounts an `<axonometra-panel>` element in `target` and
resolves to `{ element, destroy() }`. It rejects if the engine cannot be loaded or the store's `load()` fails.

The planner fills `target` and keeps to it: its menus, dialogs and the first-run wizard stay inside it, so
several planners can share a page. Give `target` a height (600 px or more reads well; below about 500 px the
side lists crowd). A target with no height of its own gets the full height of the window.

| Option | Meaning |
|---|---|
| `store` | Where the plan lives (required). See [Plan stores](#plan-stores). |
| `plans` | The saved plans the start page offers under "Open Existing". Absent: a file from disk only. See [Saved plans](#saved-plans). |
| `signals` | Live data for the plan. Absent: a plan with no live data. |
| `language` | BCP 47 language. English, German, Czech, Danish, Spanish, Finnish, French, Hungarian, Italian, Norwegian (Bokmål and Nynorsk), Dutch, Polish, Portuguese, Romanian, Slovenian, Swedish and Chinese are included. Default: the browser's. |
| `admin` | Whether the viewer may open the editor. Default `true`. |
| `location` | `{ latitude, longitude, timeZone? }` for the sun and the time of day. |
| `bundleUrl` | URL of the engine's main bundle, `axonometra.js`. Default: beside the package's `index.js`. |
| `narrow` | Phone layout. Default: decided from the target's width. |
| `homeAssistant` | Shows the parts that need a Home Assistant behind the host (Assist, time travel, devices). Default `false`; leave it off unless your host bridges to one. |

### With a bundler

The engine is a set of files that load each other at run time (`axonometra.js` and the chunks, fonts,
images and languages beside it), so a bundler cannot inline it. Serve the package folder as static files
and point `bundleUrl` at it:

```js
const planner = await mountAxonometra(target, {
  store: browserStore("my-plan"),
  bundleUrl: "/vendor/axonometra/axonometra.js", // a copy of node_modules/@axonometra/editor
});
```

Without a bundler, or from a CDN that serves the package as published, the default works as it is.

## Plan stores

A store is four async methods, so a plan can live anywhere:

```ts
interface PlanStore {
  load(): Promise<{ building: Building; revision: number } | null>;
  save(building: Building, revision: number): Promise<void>;
  loadImage(id: string): Promise<string | null>;
  saveImage(id: string, data: string): Promise<void>;
}
```

Two come with the package: `browserStore(name)` keeps the plan in the browser's IndexedDB, one database
per name, and `memoryStore(initial?)` keeps it for the session only (tests and demos).

## Saved Plans

A planner with an empty plan opens on a start page: a new plan, or an existing one. "Open Existing" always
takes a plan file from disk. Give `plans` and it also lists the plans your application keeps, so each person
is offered their own:

```ts
interface SavedPlans {
  list(): Promise<{ id: string; name: string }[]>;
  open(id: string): Promise<Building>;
}
```

The planner shows the plan `open` returns and saves it to the store, so make the store save to the plan
that was opened.

`browserPlans(current?, onCurrent?)` is both halves for a page with no server: `store` is the plan being
worked on (the one named `current`, or a new plan that is named and kept at its first save) and `plans` is
every plan saved in the browser. `onCurrent` hears the name whenever it changes: a new plan's once
the plan is kept under it.

```js
import { mountAxonometra, browserPlans } from "@axonometra/editor";

const params = new URLSearchParams(location.search);
const kept = browserPlans(params.get("plan"), (name) => history.replaceState(null, "", `?plan=${encodeURIComponent(name)}`));
await mountAxonometra(target, kept); // { store, plans }
```

## Live data

A signal source gives the plan its live states, one per signal id, and is told when the plan acts on one.
`staticSignals()` is the simplest: a map of states the page sets.

```js
import { mountAxonometra, memoryStore, staticSignals } from "@axonometra/editor";

const signals = staticSignals({ "sensor.fuel": { state: "62", attributes: { unit_of_measurement: "%" } } });
await mountAxonometra(target, { store: memoryStore(), signals });
signals.set("sensor.fuel", "61");
```

### A boat's Signal K server

`signalK({ url })` reads a Signal K server's delta stream directly and keeps the boat's live state by Signal K
path. Each value is in the SI units Signal K sends, with what the server's metadata says about the path: its
`units`, its `displayName` and the alert `zone` the value is in. A dropped connection is retried, waiting 1 s and
then twice as long each time up to 30 s (`retry: { first, longest }`); meanwhile the last values are kept and
marked `stale`.

```js
import { signalK } from "@axonometra/editor";

const boat = signalK({ url: "http://localhost:3000", paths: ["tanks.*", "propulsion.*"] });
boat.subscribe((changed) => {
  for (const path of changed) {
    const { value, units, zone, stale } = boat.get(path);
    console.log(path, value, units, zone?.state ?? "", stale ? "(stale)" : "");
  }
});
```

| Option | Meaning |
|---|---|
| `url` | The server, `http(s)://host:port` (or its stream's `ws(s)://` URL). |
| `paths` | The paths to follow: names or patterns (`*` matches any run of characters), or `{ path, period, minPeriod, policy }` rows as Signal K takes them. Default `["*"]`, everything about the boat. `scope(paths)` changes them later. |
| `token` | An access token, for a server with security on. |

`status()` is `"connecting"`, `"open"` or `"closed"` (after `close()`), and `onStatus(listener)` follows it.
`self()` is the boat's context on the server, from its hello. `vesselStore()` is the same state without a
connection, for a source of your own: give it Signal K deltas with `apply(delta)`.

### Her readings as the plan's live data

`vesselSignals(boat)` gives a vessel's state to the planner as its signal source. Each Signal K path is one
signal, named like an entity, so that a link from the plan to it is cleared by a shareable export as any
other link is.

```js
import { mountAxonometra, signalK, vesselSignals } from "@axonometra/editor";

const boat = signalK({ url: "http://localhost:3000" });
await mountAxonometra(target, { store, signals: vesselSignals(boat) });
```

| Her data | Its signal |
|---|---|
| `tanks.fuel.port.currentLevel` | `sensor.sk_tanks_fuel_port_current_level`, which is `signalId(path)` |
| `navigation.attitude`, an object | One for each plain part: `sensor.sk_navigation_attitude_roll` |
| A tank with a volume and a capacity and no level | Its level under the name above, worked out from the two |
| `propulsion.port.state`, or its `revolutions` where there is no state | `binary_sensor.sk_propulsion_port_running`, which is `runningId("propulsion.port")`: `on`, `off`, or `problem` for Signal K's "unusable" |
| Her notifications that stand | `sensor.sk_notifications`, which is `NOTIFICATIONS_ID`: how many there are, with the list in its `signalk_notifications` attribute |

A number's state is in the SI units Signal K sends, except a ratio, which is a percentage. A signal's
attributes carry `signalk_path`, `signalk_value` (the SI reading), `signalk_units`, `signalk_zone` (the
alarm state of the zone it is in) and `signalk_of`, the display name of the nearest path above it that has
one: "Port engine" for `propulsion.port.oilPressure` where her data names `propulsion.port`. Changes are
gathered and told at most four times a second, and a reading sent again unchanged tells nobody.

A notification stands while its state is above `normal` and it is not lost. Each one in the list is a
`StandingNotification`: its `path` under `notifications.`, its `state`, its `message` and `entity`, the
signal of its own state. The most severe comes first.

A reading that is lost has the state `unavailable` and no value: one the server has timed out, every reading
while the connection is down, and one older than the `timeout` its metadata gives. That age is measured
against the newest timestamp in the stream, so a browser whose clock differs from the server's reads the same.
A reading with no timeout in its metadata that stops arriving cannot be told from one that has not changed,
and keeps its last value.

Every path the planner reads of a boat, what each shows, what is shown without being measured and what is
in her data and not shown are listed in
[A Boat's Live Data](https://github.com/qant-au/axonometra/blob/main/docs/vessel-live.md).

## A host of your own

`mountAxonometra` is built on `createHass(options)`, which answers the engine's calls from a store and a signal
source in the shape the engine speaks. Most pages never need it; it is exported for hosts that mount the
`<axonometra-panel>` element themselves.

## Example plans

```js
import { memoryStore, mountAxonometra } from "@axonometra/editor";
import { examplePlan } from "@axonometra/editor/plans";

const { building } = examplePlan("family-home-two-storey");
await mountAxonometra(target, { store: memoryStore({ building }) });
```

Buildings: `family-home-two-storey`, `ranch-home-basement`, `acreage-home`, `peptide-lab`,
`real-estate-office`, `shed-workshop`. Vessels: `fishing-boat-6.5m` (twin outboards) and
`planing-cruiser-12m` (twin inboards on shafts, with her gear).

## The Marine Library

A furniture pack for a boat's plan: tanks, outboards, inboard diesels, generators, batteries, gyro
stabilisers, safety gear and deck gear, each the size and weight its maker publishes. Pass it as the host's packs and its items are in
the editor's library with everything else:

```js
import { mountAxonometra } from "@axonometra/editor";
import { MARINE_LIBRARY } from "@axonometra/editor/marine";

await mountAxonometra(target, { store, packs: () => [MARINE_LIBRARY] });
```

`packs` may return any packs in the pack format, and may be async, so a page can fetch them when the planner
first asks. A tank's capacity is the volume of its box, so resizing the tank changes it.

Its items take readings. Each has slots, linked to a signal in the editor under the item's live parts:

| Item | Slot | In 3D |
|---|---|---|
| Tank | Level | Glazed and filled to its level, in the colour of what it holds |
| Inboard, generator | Running | A status light |
| Outboard | Running, Tilt | A status light; it tilts about its bracket's seat, 70° at full |
| Battery, battery bank | State of charge, Current | A bar over it; a light that is green while it charges |

A status light is green while its reading is on or above nothing, dark while it is off or nothing, and red
while the reading is lost. Nothing is drawn at a value it does not have: a tank with no reading is its bare
frame, a battery with none has no bar, and an outboard with none stays down. The contents, the bar and the
tilt are drawn on a vessel plan.

On a vessel plan whose host has her readings (`vesselSignals`), the editor's furniture panel lists under
"Her Data" what they have for her items, and "Link Her Data" writes the links in one change. Each row
names the item and the thing of her data it would read (`tanks.fuel.0`, `propulsion.port`), and shows the
item in the plan, where its own pickers change or remove a link. Signal K gives her things no order and a
generator no group of its own, so the match is the planner's reading of their keys:

- A tank takes a tank of its fluid, a battery a battery, and an engine or a generator a key under
  `propulsion`: one that says "generator" or "genset" is a generator, one that says "thruster" is neither.
- A key that says "port" or "starboard" is taken by an item on that side, and never by one on the other.
- What is left of a kind is taken in the order of its keys, from her port side to her starboard and on a
  side from her bow aft.

A link already made is kept, and its item's other slots take the same thing's readings. An item her data
has nothing for is listed as such and left alone.

### Her Data Read Into Her Plan

Where the host's signal source has a boat's data behind it, the plan settings (House) have "Read Her
Data". It opens a report before anything changes: her measures as her data gives them beside her plan's
hull, the spaces her data names, what of hers is on her plan already, what is to be added and on which
level, each choice made where her data does not settle it, and what is left off. "Add To Her Plan" then
makes one change:

- Each tank, engine, generator and battery her data has and her plan has not becomes an item of the
  library, linked to its readings. A tank's box holds its capacity. An engine, a generator or a battery
  is the nearest to its stated figure, and with none the smallest of its kind.
- Each stands where the placement check has nothing to say: outboards on her transom's mounts, inboards
  where the wizard beds them, tanks under her sole and about her centre of buoyancy with a port and
  starboard pair abreast, generators and batteries near her engines. What has no place is left off and
  named.
- Her gear is proposed again, with a bow thruster, both thrusters or stabiliser fins where her data has
  them and she has not.

Read again, it adds nothing twice: a thing is on her plan already where an item is linked to it or an
earlier reading added it. Her hull is not changed to her data's measures.

`vesselSignals(boat)` answers for her data by itself. A signal source of your own offers the same by
giving `details()`, which returns a `VesselDetails`: her measures and her tanks, engines, generators,
batteries, thrusters, stabilisers and spaces, each with the path it is read from. With no `details`,
"Read Her Data" is not shown. The units, the choices and the order of placing are in
[A Boat's Live Data](https://github.com/qant-au/axonometra/blob/main/docs/vessel-live.md).

### Her Readings In 3D

The library has a module, which puts her readings over her items in the 3D view. A module is code the
engine loads from its host, so the host hands it over in `modules`:

```js
import { mountAxonometra, signalK, vesselSignals } from "@axonometra/editor";
import { MARINE_LIBRARY, MARINE_MODULE } from "@axonometra/editor/marine";

await mountAxonometra(target, {
  store,
  signals: vesselSignals(signalK({ url: "http://localhost:3000" })),
  packs: () => [MARINE_LIBRARY],
  modules: (pack) => (pack === MARINE_LIBRARY.id ? MARINE_MODULE : null),
});
```

`modules` is asked for a pack's code by the pack's id, and may be async. A pack whose code the host does
not have is passed on as a plain furniture pack, so the library works without its module.

A card stands over each item that is linked:

| Item | On its card |
|---|---|
| Tank | Its level, with its volume and its capacity |
| Inboard, outboard, generator | Running, stopped or fault; its revolutions and gear; coolant temperature, oil pressure, load and fuel rate |
| Battery, battery bank | Its state of charge; voltage and current; charging or discharging, by the sign of its current |

A card has the readings her data has and no others. One that is lost says "No data", and one in an alarm
zone of her data is in that zone's colour: red for an alarm or an emergency, amber for a warning or an
alert. Signal K sends SI units; a card shows revolutions a minute, degrees Celsius, kilopascals, litres,
litres an hour, volts and amperes. Its title is the item's own name, else what her data calls the thing
(`signalk_of`), else the thing's path. An engine or a generator that runs has a band of light round it.

A card's other readings are found beside the linked one by name, so they need the names `signalId` gives:
an engine linked to `binary_sensor.sk_propulsion_port_running` shows `sensor.sk_propulsion_port_revolutions`.
A link to a signal of any other name shows that signal as it says itself, and nothing beside it.

Her notifications that stand are banners over the view, the most severe first, in the same red and amber.
One on a path of a linked item's thing (`notifications.propulsion.port.coolantTemperature` for the engine
linked to `propulsion.port`) is on that item's card as well. Once its state is back to `normal` it is
gone from both. From under her hull the cards are not shown.

A new boat's engines are items of this library: the first-run wizard hangs her outboards on her transom's mounts
and beds her inboards on her bottom. The example vessel carries its items too. A host that does not pass the
library still opens such a plan, with each item drawn as a plain box of its size.

## A Boat's Gear

A vessel plan's recipe takes `gear`: what is fixed to her hull, from propellers on their shafts to the
windows in her sides. Each inboard has a drive of its own: a shaft, a V-drive, a sterndrive, a saildrive, a
pod or a waterjet, with propellers that turn outward on a twin. The first-run wizard proposes her gear for a
new boat, the house settings propose it again when a choice there changes, and a check measures each part
where it is drawn. Every size and clearance is a maker's or a published rule's, and each is listed beside
its source in [A Boat's Gear](https://github.com/qant-au/axonometra/blob/main/docs/vessel-gear.md), with
what is not drawn and not checked. A proposal is a starting point for a drawing, not a design.

### Her Gear With Her Data

In 3D what is fixed to her hull moves with her Signal K data, read through `vesselSignals`:

| Part | Reads | How It Moves |
|---|---|---|
| Propeller | `propulsion.<id>.revolutions` and `.transmission.gear`, of the engine its drive names | Turns by its hand: ahead in forward gear or where her data has no gear, astern in reverse, not at all in neutral or at fault |
| Rudder | `steering.rudderAngle` | Turned to that angle about its stock |
| Pod, sterndrive's leg, waterjet's nozzle | `propulsion.<id>.drive.thrustAngle`, else `steering.rudderAngle` | Its own angle where her data has one; else her rudder angle, as far as its maker lets it steer (a pod 30°, a leg 28°, a nozzle 27°) |
| Fin with travel | `navigation.attitude.roll` | Turned against her roll, degree for degree inside its travel |
| Thruster's tunnel | `propulsion.<id>`, where the key says "thruster" | Lit while it runs |

A propeller is drawn turning a thirtieth as fast as its engine, and never faster than one turn a second, so
that which way it turns can be seen. A drive that follows her rudder angle and a fin that is turned against
her roll are shown and not measured: her data reports neither angle. Which way a thruster pushes is not in
her data and is not drawn.

A propeller needs its engine linked on her plan, which is how the planner knows which engine of her data
it is. The rest read her data by its paths, linked or not. A part with no reading behind it stays as her
recipe draws it, and one whose reading is lost goes back there.

### How She Lies

In 3D she heels and trims in the picture and the sea stays level: the view is turned to the water, so the
labels, the cards and a tap on a deck work as they do upright. Her heel and her trim are each taken from the
first of these that is there:

| From | What |
|---|---|
| Her data | `navigation.attitude`: its `roll` is her heel, above nothing with a list to starboard; its `pitch` is her trim, above nothing with her bow up |
| Her load | With masses calculated: where the weights on her plan put her |
| Neither | She is level |

Her data does not say how deep she floats. The water is drawn through the middle of her length at the height
her load puts it, or at her design waterline with masses off. She is drawn no further over than 60°. What is
in a linked tank lies level with the sea: its box cut by a level plane, at the height that holds its volume.

The house settings say her heel and her trim as measured beside what her load gives, under "Heel And Trim".
"Show her heel and trim in 3D" there draws her upright when it is off, and the plan keeps that as
`settings.upright`. While she is walked through, the camera stays where the walk has it and the horizon is level.

### What Lowers Or Tilts

A sonar that lowers through her bottom and the outboards on her plan have one state: where each is now.

| Part | Where It Is Now | In 3D |
|---|---|---|
| Outboard | Its reading, where its Tilt is linked and has one: `propulsion.<id>.drive.trimState`, a ratio, 1 all the way up. Else her plan's switch, "Outboards tilted up, where no reading says how far" (`settings.outboards_up`) | Tilted about its bracket's seat by that share of 70° |
| Sonar | Her plan's switch, "Sonar lowered" (`deployed` on the sonar in her recipe). No path of her data reports it | Lowered by that share of its stroke. Changed while the view is open, it travels at 12.5 mm a second; a plan that is opened is drawn as it stands |

The house settings say it under "Draft", with both switches: her draft as that state has her now and the
part that reaches it, the state itself, her draft with everything up, which is the one set against the draft
stated, and her draft with everything down. An outboard is measured as it is drawn: to the foot of its skeg
when it is down. A boat with nothing that lowers or tilts has her draft as drawn there.

## Versions

Pre-1.0. Releases step the patch number (0.8.1, 0.8.2 and so on) until 1.0.0; anything that changes how a
page embeds the planner is called out in the [CHANGELOG](./CHANGELOG.md).

## Licence

MIT, copyright Adam Burgess. Axonometra is based on NeonPlan 3D by Mastershort (MIT); both copyright lines
are in [LICENSE](./LICENSE), and [NOTICE](./NOTICE) credits the other work it includes. The bundled fonts
carry their own licences beside them in `fonts/`.
