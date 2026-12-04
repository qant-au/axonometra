# Changelog: @axonometra/editor

Releases of the npm package. The engine's upstream history (NeonPlan 3D) is in the repository's own
CHANGELOG.md. Pre-1.0, releases step the patch number: 0.8.1, 0.8.2 and so on.

## Unreleased

- The marine library, `MARINE_LIBRARY` in `@axonometra/editor/marine`: a furniture pack of tanks (fuel, fresh,
  grey and black water), outboards, inboard diesels, generators, batteries, safety gear and deck gear, each
  the size and weight its maker publishes. A host passes it in the new `packs` option
  (`() => FurniturePack[]`, or async), and its items are in the editor's library.
- On a vessel plan a tank's form shows its capacity, the volume of its box. With masses on, a marine item
  counts with its maker's weight, and a tank with its contents.
- On a vessel plan the editor's furniture panel lists every marine item that does not stand where it is:
  one through the hull or up through the sole, two that take some of the same space, and an outboard
  outside the hull that hangs on no transom mount. Each is measured against the hull itself, at the item's
  own heights and as it is turned. A row shows its item in the plan; where something clears it, a button
  stands the item on her bottom or hangs the outboard on its mount.
- In 3D a marine item under the sole stands on plates cut to her bottom: two saddles across a tank, two
  bearers along an engine or a generator. They follow the item as it is moved, turned, resized or lifted.
- A new boat's engines are items of the marine library on her plan, in place of boxes in her recipe: the
  first-run wizard hangs her outboards on her transom's mounts, as their maker draws them, and beds her
  inboards on her bottom a quarter of her length from her stern, each where the placement check has nothing
  to say. It asks no power, so it takes the smallest engine of the kind, and of the outboards the smallest on
  the shaft her transom is cut for.
- The example vessel `fishing-boat-6.5m` carries items of the marine library: twin 147 kW outboards, 200
  litres of petrol in a tank under her sole, and a battery. A recipe's own `components` are still read.
  A host without the library draws each item as a plain box of its size.
- A vessel's recipe takes `gear`, what is fixed to her hull, and the 3D view draws it with her: propellers
  on their shafts with a strut, V-drives, saildrives, pod drives, sterndrive legs, waterjets with their
  nozzle and reversing bucket, rudders, thruster tunnels, stabiliser fins, through-hull fittings with their
  seacocks, transducers, a sonar that lowers through the bottom, sea chests, and windows and portholes in
  her sides. Each is a plain drawing at the sizes the recipe gives; a catamaran's parts say which hull they
  are on. A drive names the engine it belongs to, and a propeller has a hand: its blades are set the other
  way when it is left-handed.
- A new boat carries the gear such a boat would. The first-run wizard gives each inboard a drive of the
  first kind her hull has a place for: a propeller on a shaft, a V-drive with the engine reversed, a
  sterndrive on her transom, a saildrive; a sailing hull is tried for a saildrive first. An engine no drive
  fits has none. Twin propellers turn outward, the port one left-handed. Behind each propeller that does not
  steer her itself stands a rudder, all of them together a published share of her lateral plane and each
  1.5 times as deep as it is wide. She has a keel deeper than her propellers, so that it takes the ground
  first; a depth transducer; an intake beside each engine, or a sea chest from 12 m; a bilge discharge above
  her waterline; and portholes in a cabin boat's sides. A catamaran has a propeller, a rudder and a keel
  under each hull. Each size is a maker's or a published rule's, named beside its figure in the source.
- On a vessel plan the house settings have her gear: a drive for each inboard, named by its side (shaft,
  V-drive, sterndrive, saildrive, pod or waterjet), thrusters, stabiliser fins and a lowering sonar, each
  choice proposing her gear again. Under them: her draft as she is drawn, to the part that reaches it,
  against the draft stated and with her sonar down; each propeller with its hand, against the size its
  engine's power asks; her rudders' area against her lateral plane and the least it should be; and what the
  gear check finds. The check names an engine with no drive, propeller tips too near her bottom, a drive
  below her keel line, two propellers abreast that turn the same way, rudders too small for her or too deep
  for their chord, a waterjet whose mainshaft is above the water, whose intake has something ahead of it or
  where her bottom is too flat or too steep, a fin past her beam or her keel line as it turns, parts in each
  other's space, an intake that is not under the water, a discharge that is not above it or is forward of an
  intake, a window too near the water or over her deck edge, a thruster's tunnel too shallow or too long,
  and a sonar too near another sounder.
- The marine library has gyro stabilisers in four sizes, each with its maker's box and weight. The
  placement list says when a boat's gyros, with no fins beside them, are together given lighter boats
  than she displaces at her drawn waterline.
- A second example vessel, `planing-cruiser-12m`: a 12 m planing cruiser with twin 235 kW inboards on
  shafts, 720 litres of diesel and a battery bank under her cabin sole, and the gear the planner proposes
  for her. The hull viewer shows seven hulls with gear: the cruiser on shafts, on V-drives and on
  sterndrives, the launch on pods and on waterjets, the sailing yacht on a saildrive, and the trawler with
  a thruster, fins, a sonar and a sea chest.
- Every gear rule is listed beside the place its figure is published, with what is not drawn and what is
  not checked, in `docs/vessel-gear.md`.
- On a vessel plan the 3D view turns under her hull, to just short of straight up from below, so that her
  gear can be seen where it is, and a pan from under her follows the pointer. A building's view stays above
  its ground.
- `vesselSignals(boat)`: a vessel's Signal K state as the planner's live data. Each path is one signal,
  named like an entity (`tanks.fuel.port.currentLevel` is `sensor.sk_tanks_fuel_port_current_level`,
  `signalId(path)`), so a plan's link to it is cleared by a shareable export. An object's plain parts are
  signals of their own; a tank with a volume and a capacity and no level has its level worked out; an engine,
  a generator or a thruster has `binary_sensor.sk_propulsion_<id>_running` (`runningId(stem)`). A ratio is told
  as a percentage, and a reading that is lost is `unavailable`, never a number.
- A reading is stale once it is older than the `timeout` its Signal K metadata gives, measured against the
  newest timestamp in the stream and not against the browser's clock.
- The standalone page takes `?signalk=<server>` and follows that server's stream.
- The marine library's items take readings, each linked in the editor under the item's live parts: a tank
  its level, an engine or a generator whether it runs, an outboard its tilt as well, a battery its state of
  charge and its current. Each has a status light in 3D: green while its reading is on or above nothing,
  dark while it is off or nothing, red while the reading is lost.
- A tank in the library is an open frame in the colour of what it holds. On a vessel plan the 3D view
  glazes it and fills it to its level while that is read. With no reading the frame stays bare, which is
  not the same as empty: an empty tank that is read is glazed.
- On a vessel plan a battery's state of charge is a bar over it in 3D, drawn only while it is read, and an
  outboard tilts about its bracket's seat with its reading, 70° at full. The 3D view draws its own frames
  while such a part moves.
- On a vessel plan the editor's furniture panel offers what her data has for her items, under "Her Data":
  each item with the tank, engine or battery it would read, and the items her data has nothing for. "Link
  Her Data" writes the links as one change. A link already made is kept. `proposeLinks(building, states)`
  in the vessel bundle gives the same proposal.
- The marine library has a module, `MARINE_MODULE` in `@axonometra/editor/marine`, which shows her readings
  in 3D. A host hands its code over in the new `modules` option (`(packId) => string | null`, or async); a
  host that passes the library without it has the library as before. A card stands over each linked item:
  a tank's level with its volume and capacity; an engine's or a generator's state, revolutions and gear,
  then its coolant temperature, oil pressure, load and fuel rate; a battery's state of charge, voltage and
  current, and whether it charges. A reading in an alarm zone of her data is in that zone's colour, one
  that is lost says "No data", and one her data does not have is not on the card. An engine or a generator
  that runs has a band of light round it. The standalone page hands the module over.
- Her Signal K notifications that stand are banners over the 3D view, the most severe first: red for an
  alarm or an emergency, amber for a warning or an alert. One on a path of a linked item's thing is on that
  item's card as well. A notification that is cleared is gone from both.
- `vesselSignals`: a signal's attributes gain `signalk_of`, what her data calls the thing it is a reading of,
  and her notifications that stand are one signal, `sensor.sk_notifications` (`NOTIFICATIONS_ID`), with the
  list in its attributes.
- From under a vessel's hull the cards over her items are not shown, where they would show their backs.
- On a vessel plan what is fixed to her hull moves with her data in 3D. A propeller turns with the
  revolutions of the engine its drive names, by its hand: ahead in forward gear, astern in reverse, not at
  all in neutral. Her rudders are turned to `steering.rudderAngle` about their stocks. A pod, a sterndrive's
  leg and a waterjet's nozzle take their own `drive.thrustAngle`, else they follow her rudder angle as far
  as their maker lets them steer. A fin with travel is turned against her roll, and a thruster's tunnel is
  lit while it runs. A part with no reading behind it stays as her recipe draws it.
- On a vessel plan she heels and trims in the 3D picture, and the sea stays level. Her heel and her trim are
  her data's where `navigation.attitude` measures them, else as her load puts her with masses calculated,
  else she is level. What is in a linked tank lies level with the sea. The house settings say both beside
  each other under "Heel And Trim", and a switch there draws her upright (`settings.upright` on the plan).
- On a vessel plan what lowers or tilts has one state: a sonar is where her plan has it, and an outboard
  where its tilt reading has it, or her plan's switch where it has none (`settings.outboards_up`). The 3D
  view draws both so, a sonar travelling at its maker's rate. The house settings have a "Draft" section
  with both switches: her draft now, with everything up, against the draft stated, and with everything
  down. The outboards on her plan now count in her draft; before, it was her hull's and her gear's alone.
- `docs/vessel-live.md` lists every Signal K path the planner reads of a boat and what each shows, what is
  shown without being measured, what is in her data and not shown, and what a lost reading does to each part.
- `browserPlans` tells `onCurrent` a new plan's name once the plan is kept under it. It told it before,
  so a page that left in that moment had an address naming a plan that was not there.
- The start page offers "New" or "Open Existing". "Open Existing" takes a plan file from disk, and lists
  the saved plans a host gives in the new `plans` option (`SavedPlans`: `list()` and `open(id)`).
- `browserPlans(current?, onCurrent?)`: a store and a `plans` list over every plan saved in the browser.
- A new plan is two pages: what to plan (a boat, a building, or a caravan or mobile home), then its basics.
  A boat asks its hull type, length, beam, draft and engines; a building its width, depth, levels and
  basement; a caravan its type, length and width. Everything else is set once the plan is open.
- A boat can be started on any of seven hull types, each sized by the length, beam and draft given: plate
  alloy fishing boat, fin-keel sloop (with her keel and rudder), semi-displacement cruiser, planing cruiser,
  RIB (inside her tube), catamaran (a hull beam too: a sole in each hull under her bridge deck) and launch.
- A vessel plan's recipe (`vessel.hull`) may name a plate hull, a hull in the Ship-D parameterisation or
  a parametric hull, and may carry a RIB's tube, foils and bulbs. Plans saved with a plate hull open as
  before.
- `signalK({ url, paths?, token?, retry? })`: a boat's live state read straight from a Signal K server, by
  Signal K path, with the units, names and alert zones from the server's metadata. It retries a dropped
  connection, marking the last values stale meanwhile, and `scope(paths)` changes what it follows.
  `vesselStore()` is the same state for a source of your own.
- "Read Her Data" in the plan settings of a vessel plan, where the host has a boat's data: what her data
  says she carries is put on her plan. A report comes first: her measures beside her plan's hull, the
  spaces her data names, what is on her plan already, what is to be added and where, each choice made
  for want of a figure, and what is left off. Applying it is one change: each tank, engine, generator
  and battery as an item of the marine library, linked to its readings, standing where the placement
  check has nothing to say; and her gear proposed again with the thrusters and stabiliser fins her data
  has. Read again it adds nothing twice.
- A tank read from her data is the library's tank for what it holds, its box the size of its capacity.
  A capacity is cubic metres unless its metadata names litres or gallons; one with no unit that is larger
  than all her hull displaces is read as litres; a gallon that does not say which is the US gallon, with
  the imperial gallon offered in the report.
- `SignalSource` takes `details()`, what the source's boat says of herself as a `VesselDetails`;
  `vesselSignals(boat)` gives it. The host answers `axonometra/vessel/details` from it, and refuses the
  call where the source has none.
- An engine whose kind is not stated is taken for an inboard. It was taken for an outboard.

## [0.8.0] - 2026-10-30

The first release of Axonometra as a 3D planning engine.

- **Replaces the earlier package.** `@axonometra/editor` 0.7.0 and before were a different project, a
  React floor planner, now archived. 0.8.0 is a new engine with a new API: a web component mounted by
  `mountAxonometra()`, not a React component.
- `mountAxonometra(target, options)` puts the planner (plan, editor, 3D view) into any page, with no
  server and no Home Assistant.
- Plan stores: `browserStore(name)` (IndexedDB) and `memoryStore(initial?)`, or any object with the four
  `PlanStore` methods.
- Live data: `staticSignals()`, or any `SignalSource`.
- Example plans in `@axonometra/editor/plans`: six buildings and one boat.
- Type declarations for the whole public API.
