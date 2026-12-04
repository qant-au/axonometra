// Axonometra: what the keys of a boat's data say. Her data names its things by keys of its owner's choosing. Signal K
// gives no group to a generator or a thruster (one that reports its engine is under propulsion like any other), no
// path at all to a stabiliser, and nothing that says which side or which end of her a thing is on. So what a key's
// words say is the planner's own reading, made here once: for her links (link.ts), for her gear's movement (pose.ts)
// and for what her data says of her (host/vessel-details.ts).

/** The words of a thing's own key: "bowThruster" is bow and thruster, "engine_port" engine and port. */
export const words = (thing: string): string[] =>
  thing
    .slice(thing.lastIndexOf(".") + 1)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z]+/);

const says = (thing: string, what: RegExp): boolean => words(thing).some((w) => what.test(w));
const GENERATOR = /^gen(erator|set)?$/;
const THRUSTER = /^thrusters?$/;
const STABILISER = /^stabili[sz]ers?$/;

/** The side a key says: -1 for port, 1 for starboard, 0 for neither. */
export const sideSaid = (thing: string): number => (words(thing).includes("port") ? -1 : words(thing).some((w) => w === "starboard" || w === "stbd") ? 1 : 0);

/** The end of her a key says: 1 for her bow, -1 for her stern, 0 for neither. */
export const endSaid = (thing: string): number => (words(thing).includes("bow") ? 1 : words(thing).some((w) => w === "stern" || w === "aft") ? -1 : 0);

/** Whether a key says it is a stabiliser, and of which kind where it says that too. */
export const stabiliserSaid = (thing: string): { kind?: "fins" | "gyro" } | null =>
  says(thing, STABILISER) ? (says(thing, /^gyros?$/) ? { kind: "gyro" } : says(thing, /^fins?$/) ? { kind: "fins" } : {}) : null;

/** What a thing under propulsion is: a key that says "generator" is a generator, one that says "thruster" or "stabiliser" is no engine. */
export const propulsionKind = (thing: string): "engine" | "generator" | "thruster" | "stabiliser" =>
  says(thing, GENERATOR) ? "generator" : says(thing, THRUSTER) ? "thruster" : says(thing, STABILISER) ? "stabiliser" : "engine";
