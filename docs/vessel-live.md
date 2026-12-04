# A Boat's Live Data

A vessel plan can follow the boat it draws. Her readings come from a Signal K server's stream
(`signalK`), reach the planner as its live signals (`vesselSignals`), and are linked to the items on
her plan. In 3D a tank then holds what her tank holds, her propellers turn with her engines, her
rudders follow her helm, and she heels as she lists.

This page lists what is read, from which path, and what it shows. It also lists what is shown
without being measured, and what is in her data and not shown at all. A plan is a drawing of her:
it is not an instrument, and nothing here replaces her own gauges or alarms.

Her data can also fill her plan: what it says she carries is put on her plan as items, each linked
to its readings. That is under "Her Data Read Into Her Plan" below.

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

In the plan settings, under House, "Read Her Data" then lists what the server's vessel carries
and the example does not, and adds it.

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

## Her Data Read Into Her Plan

"Read Her Data", in the editor's plan settings under House, puts what her data says she carries onto
her plan. It is offered where the planner's host has a boat's data behind it. It opens a report, and
nothing changes until "Add To Her Plan" is pressed. That is one change of the plan, which Undo takes
back.

### What Is Read

| In Her Data | Read From |
|---|---|
| A tank, what it holds and how much | `tanks.<fluid>.<id>`, its `type`, its `capacity` and the unit in the capacity's metadata |
| An engine | A key under `propulsion`, its `drive.type` and its `fuel.type` |
| A generator, a thruster | A key under `propulsion` that says "generator" or "genset", or "thruster" |
| A battery | `electrical.batteries.<id>` and its `capacity.nominal`, in joules |
| A stabiliser | The first key of any path that says "stabiliser", and "fins" or "gyro" where it says that too |
| A space | `environment.inside.<zone>` |
| Her measures | `design.length` (overall, else hull, else waterline), `design.beam`, `design.draft` (maximum, else current, else minimum), `design.airHeight`, `design.displacement` |

A thing is called what her data calls it: the display name in the metadata of its own path, else
its `name`, or an engine's `label`. With none of those it is called by its path.
Signal K gives a generator and a thruster no group of their own and a stabiliser no path at all, so
those are told by the words of their keys. That is the planner's own reading.

### What Each Becomes

| In Her Data | On Her Plan |
|---|---|
| A fuel tank | The library's diesel or petrol tank: by the tank's `type`, else by what all her engines that say burn. Where neither says, petrol if all her engines are outboards, and diesel otherwise |
| A fresh water, waste water or black water tank | The library's fresh, grey or black water tank |
| A live well, a bait well, lubricating oil, gas, ballast | Left off and named: the library has no such tank |
| An engine | An outboard where its `drive.type` is `outboard`, else an inboard diesel: the class nearest its power, else the smallest, and of the outboards the smallest on the shaft her transom is cut for |
| A generator | The one nearest its power, else the smallest |
| A battery | The one nearest its capacity, else the smallest |
| A thruster that does not say it is at her stern | Her gear is proposed with a bow thruster; with two such, or with one at her stern as well, it is proposed with both |
| Stabiliser fins | Her gear is proposed with a pair, or with two pairs where her data has four |
| A thruster at her stern alone, a gyro, a stabiliser that does not say what it is | Named and not drawn. So are thrusters and fins on a boat with more than one hull, and a thruster or a fin her hull has no place for: what the gear check finds fault with is left off the proposal, and her gear is asked for no more than a proposal gives her |
| A space | Listed. No room is drawn for it |
| Her measures | Shown beside the length of her plan's hull and what it displaces as drawn. Her hull is not changed to them, and her name is not written |

Signal K has no path for an engine's or a generator's rated power, so from a Signal K server every
engine and generator is the smallest of its kind. No figure is read out of a name or a description.
An inboard's drive is the one her gear is proposed with: her data's `drive.type` tells an outboard
from an inboard and no more. Her gear is never asked for less than it has.

### How Much A Tank Holds

Signal K gives a capacity in cubic metres. Where the capacity's metadata names another unit, that
unit is believed:

| Unit | Read As |
|---|---|
| `m3`, or none | Cubic metres |
| `l`, `L`, `litre`, `liter`, `dm3` | A thousandth of a cubic metre |
| A US gallon (`USgal`, `gal (US)`, `US liq gal`) | 3.785411784 L: 231 cubic inches (NIST Handbook 44, 2026, Appendix C, the table of liquid volume measure) |
| An imperial gallon (`imp gal`, `UK gal`) | 4.54609 L (the United Kingdom's Weights and Measures Act 1985, Schedule 1) |
| A gallon that does not say which | The US gallon. The report names the tanks and offers the imperial gallon instead |
| Any other unit, or no capacity | Not read. The tank is the library's own size, 100 L |

A capacity with no unit that is larger than all the water her hull displaces at her drawn waterline
is read as litres: such a tank, full, would weigh more than she does. That is the planner's own
reading.

A tank's box holds what her data says. It has the library's own proportions, 2 to 1 to 0.4, at that
volume. Where that stands nowhere it is tried flatter and taller, and each of those narrower and
longer, fifteen shapes in all. It is never made smaller to fit.

### Where Each Goes

- **Outboards** hang on her transom's mounts, which are shared out again among all she then has: an
  outboard on her plan moves over for one that is added. More than her transom takes are left off.
- **Inboards** stand where the first-run wizard beds them: a quarter of her length from her stern,
  abreast, on her bottom, shared between the hulls of a catamaran. Where that is taken, the nearest
  place that stands.
- **Tanks** stand on her bilge level, wholly under her sole, the largest first. A tank whose key says
  port or starboard is wholly on that side. Two of one kind and one size, one saying port and the
  other starboard, are a pair and stand abreast. Her tanks are kept about her centre of buoyancy,
  along her and across her, since what is in a tank comes and goes and the rest of her load does not.
- **Generators and batteries** stand as near her engines as they can, under her sole, else on it.

Each stands where the placement check has nothing to say of it, by the check's own rules: inside her
plating, not up through her sole (an engine or a generator on its bed may), and clear of every other
item. Nothing is put over or under another item of its level. Places are tried on a grid of 49
stations along each hull and 13 across it. What stands nowhere is left off and named.

The order of all this, the grid and the shapes a tank is tried in are the planner's own. No rule is
cited for them, and a boat's builder may well have done otherwise.

### What Is On Her Plan Already

A thing of her data is on her plan already where an item is linked to it, where "Link Her Data" would
link an item to it, or where an earlier reading added it. It is not added again, and the links her
data has for it are written with the rest. So a second reading adds nothing the first did.

An item placed by hand is known to be hers only by a link. A tank of her data that has a capacity and
no level, or a battery with neither its charge nor its current, has no reading to link. An item of
that kind already on her plan is then not taken for it, and it is added.

## In Her Data And Not Shown

- Which way a thruster pushes. Signal K has no path for it; the tunnel is lit while it runs.
- Her heading, her speed, her position, the depth under her keel and the wind.
- Anything aloft, and her sails.
- An engine's oil temperature, exhaust temperature, alternator voltage and running hours; a
  battery's temperature and state of health.
- Shore power, inverters, chargers and switches.
- The air inside her, by zone. "Read Her Data" lists the zones' names and draws no room for them.
- Her design figures (`design.*`) in the drawing. "Read Her Data" shows them beside her plan's
  hull; the plan's own measures are the drawing's.
- An inboard's kind of drive (`drive.type`). Her gear's drives are the ones proposed or chosen.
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
- Her plan's hull against her data's measures. "Read Her Data" shows both and changes neither, so
  what a 20 m boat carries can be read into a 12 m hull, and what then has no place is left off.
- What is read into her plan against her weight. With masses calculated, the house settings say
  how she then floats.
