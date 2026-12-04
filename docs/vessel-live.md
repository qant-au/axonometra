# A Boat's Live Data

A vessel plan can follow the boat it draws. Her readings come from a Signal K server's stream
(`signalK`), reach the planner as its live signals (`vesselSignals`), and are linked to the items on
her plan. In 3D a tank then holds what her tank holds, her propellers turn with her engines, her
rudders follow her helm, and she heels as she lists.

This page lists what is read, from which path, and what it shows. It also lists what is shown
without being measured, and what is in her data and not shown at all. A plan is a drawing of her:
it is not an instrument, and nothing here replaces her own gauges or alarms.

How to set it up is in the package's
[README](https://github.com/qant-au/axonometra/blob/main/fork/package/README.md), under "Live data",
"The Marine Library" and "A Boat's Gear". The rules her gear is sized by are in
[A Boat's Gear](vessel-gear.md).

## Trying It

The standalone page follows a Signal K server when its address names one:

```
index.html?example=planing-cruiser-12m&signalk=http://localhost:3000
```

That opens the example cruiser, a 12 m boat with twin inboards on shafts, a diesel tank and a
battery bank, against the server's own vessel. In the editor's furniture panel, "Link Her Data"
under "Her Data" links her items; the 3D view then shows her readings over them, and her gear
moves. The example is not the server's boat: her items are matched to what the server's vessel
has of each kind. It is kept in memory, and its links go when the page is closed.

The address carries no token: the server must let a reader in without one. A page that embeds
the planner can pass `signalK` a token of its own.

## Where A Reading Comes From

- **One signal for each path.** `tanks.fuel.port.currentLevel` is the signal
  `sensor.sk_tanks_fuel_port_current_level`. An object's plain parts are signals of their own:
  `navigation.attitude` gives `sensor.sk_navigation_attitude_roll` and `..._pitch`.
- **A plan stores a link and no reading.** An item's slot names its signal. A shareable export
  clears every link, as it does any other, so a shared plan says nothing of the boat it was drawn for.
- **Linking is by her keys.** "Link Her Data" in the editor's furniture panel matches her tanks,
  engines, generators and batteries to her items of each kind, and lists each choice. Signal K
  gives the things of a kind no order and a generator no group of its own, so the match is the
  planner's own reading of their keys. Each link can be changed or removed in the item's pickers.
- **Her gear needs no link**, but for one thing. Her rudders, her steering drives, her fins, her
  thrusters and how she lies read their paths directly. A propeller needs its engine linked on her
  plan, which is how the planner knows which engine of her data turns it.

## What Is Read

Signal K sends SI units. The paths and their wording are the specification's
(`schemas/groups/propulsion.json`, `tanks.json`, `electrical.json`, `navigation.json`,
`steering.json` and `schemas/definitions.json`, schema 1.8).

| Path | As Sent | What It Shows |
|---|---|---|
| `tanks.<fluid>.<id>.currentLevel` | Ratio | A linked tank's contents, drawn to that level in the colour of what it holds; the level on its card |
| `tanks.<fluid>.<id>.currentVolume`, `.capacity` | m³ | Litres on the tank's card. Where her data has no level, the level is the one over the other |
| `propulsion.<id>.state` | "started", "stopped", "unusable" | Whether an engine, a generator or a thruster runs: its status light, its card, a band of light round it while it runs, a thruster's tunnel lit. "unusable" is drawn as a fault |
| `propulsion.<id>.revolutions` | Hz | Revolutions a minute on the card; how fast its propeller is drawn turning; whether it runs, where her data has no state |
| `propulsion.<id>.transmission.gear` | "Forward", "Neutral", "Reverse", "Fault" | The gear on the card; which way its propeller turns, and that it does not in neutral or at fault |
| `propulsion.<id>.coolantTemperature` | K | °C on the card |
| `propulsion.<id>.oilPressure` | Pa | kPa on the card |
| `propulsion.<id>.engineLoad` | Ratio | Per cent on the card |
| `propulsion.<id>.fuel.rate` | m³/s | Litres an hour on the card |
| `propulsion.<id>.drive.trimState` | Ratio, "1 is 100% up" | A linked outboard's tilt, as that share of 70°; her draft as she is now |
| `propulsion.<id>.drive.thrustAngle` | rad, "+ve is thrust to Starboard" | The angle of a pod, a sterndrive's leg or a waterjet's nozzle whose engine is linked |
| `steering.rudderAngle` | rad, "+ve is rudder to Starboard" | Her rudders, turned about their stocks |
| `navigation.attitude` | `roll` and `pitch` in rad: "+ve is list to starboard", "+ve is bow up" | Her heel and her trim in the picture, with the sea level; what is in a tank cut level with it |
| `electrical.batteries.<id>.capacity.stateOfCharge` | Ratio | A bar over a linked battery; per cent on its card |
| `electrical.batteries.<id>.current` | A, "+ve = charging" for a battery | A light that is green while it charges; amperes, and charging or discharging, on its card |
| `electrical.batteries.<id>.voltage` | V | Volts on the card |
| `notifications.*` | A state and a message | A banner over the view while its state is above "normal", the most severe first; on the card of the item whose thing it is on |

From a path's metadata: its `units`; its `displayName`, for the name of a signal and a card's title;
its `zones`, for a reading's colour (red in an alarm or an emergency zone, amber in a warning or an
alert zone); and its `timeout`, for when a reading is lost.

## Shown And Not Measured

Each of these is drawn from a reading of something else, or from her plan. Her data does not report it.

- **A propeller's own turning.** Its engine's revolutions are measured; the ratio of its gear is not
  in her data. It is drawn turning a thirtieth as fast as its engine and never faster than one turn
  a second, so that the way it turns can be seen. Its hand is her recipe's. An engine whose data
  has no gear is taken to be going ahead.
- **A drive that steers, where her data has no thrust angle.** A pod, a sterndrive's leg and a
  waterjet's nozzle then follow her rudder angle, as far as their maker lets them steer: 30° (ZF,
  POD 4600, 2022), 28° (Volvo Penta, D3 with DPS drive, data sheet 47708934) and 27° (HamiltonJet,
  HJ Series Designer's Manual, p.14).
- **Both rudders.** Signal K has one rudder angle, and every rudder of hers is turned to it.
- **A stabiliser fin.** No path reports a fin's angle. One with travel is turned against her
  measured roll, degree for degree inside that travel.
- **A lowering sonar.** No path reports its position. It is where her plan's switch has it, and it
  travels at 12.5 mm a second when that changes (Furuno CH-500, Operator's Manual OME-13540-F1,
  2022: 20 s for 250 mm).
- **An outboard with no tilt reading.** It is down, or all the way up, as her plan's switch has
  every such outboard.
- **How deep she floats.** Her attitude says how she lies and not where her waterline is. The water
  is drawn where her load puts it when masses are calculated, and at her design waterline otherwise.
- **Her heel and trim without an attitude.** They are then what the weights on her plan give, when
  masses are calculated, and the house settings say which of the two each figure is.
- **The surface in a tank.** The level is measured; the tank's shape is not. The liquid is the
  plan's box for that tank, cut by a level plane at the height that holds its share.
- **Her draft as she is now.** It is measured on the drawing, with her sonar and her outboards where
  the rows above have them. It is not a reading of the depth sounder.

## In Her Data And Not Shown

- Which way a thruster pushes. Signal K has no path for it; the tunnel is lit while it runs.
- Her heading, her speed, her position, the depth under her keel and the wind.
- Anything aloft, and her sails.
- An engine's oil temperature, exhaust temperature, alternator voltage and running hours; a
  battery's temperature and state of health.
- Shore power, inverters, chargers and switches.
- The air inside her, by zone.
- Her design figures (`design.*`). The plan's own measures are the drawing's.
- A server's unit preferences. A card shows fixed units, the ones a boat's gauges use.

## A Reading That Is Lost

A reading is lost when the server marks it timed out, while the connection is down, and when it is
older than the `timeout` its metadata gives. That age is measured against the newest timestamp in
the stream, so a browser's clock does not come into it. A reading with no timeout that stops
arriving cannot be told from one that has not changed, and keeps its last value.

A lost reading has no value, and nothing is drawn at a value it does not have:

| Part | With Its Reading Lost |
|---|---|
| Status light | Red |
| Tank | Its bare frame, with no contents |
| Battery | No bar |
| Outboard's tilt | As her plan's switch has it |
| Propeller, rudder, steering drive, fin, thruster | As her recipe draws it: still, amidships, unlit |
| Heel and trim | From her load, when masses are calculated; else level |
| Card | "No data" |
| Notification | It no longer stands |

A dropped connection is tried again after 1 s, then after twice as long each time, up to 30 s.

## What Is Not Checked

- A reading against the item it is linked to. A tank's card shows her data's capacity, which may
  differ from the capacity of the box on her plan.
- A reading's own truth. A gauge that is stuck, or a sensor that sends an old value with a new
  time, reads as any other.
- That a link has a signal behind it. A link to a path her data does not have is drawn as an item
  with no reading: a dark light, a bare tank.
