// Axonometra: the vessel bundle (axonometra-vessel.js), loaded by the 3D view only for a plan drawn in a vessel.
export { vesselMeshes, vesselScene, type VesselMesh, type VesselScene } from "./meshes.ts";
export { shareOf, type LiveFill, type VesselLive } from "./live.ts";
export { herData, vesselPose, type HerData, type Motion } from "./pose.ts";
export { linkFields, proposeLinks, type Link } from "./link.ts";
export { skinLines } from "./lines.ts";
export { vesselCheck } from "./check.ts";
export { vesselDraft, type Draft } from "./draft.ts";
export { gearCheck, type GearFinding } from "./gear-check.ts";
export { enginesOf, gearWants, proposeGear, type GearWants } from "./gear-fit.ts";
export { gearFields } from "./gear-fields.ts";
