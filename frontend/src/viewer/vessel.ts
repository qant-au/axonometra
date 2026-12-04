// Axonometra: a vessel plan's hull in the 3D view. The plates come from the vessel bundle (loaded only for a plan drawn
// in a vessel, load-vessel.ts) as plain meshes in plan coordinates; here they become three.js meshes, with their edges
// lit like the plan's walls, and a sheet of water round the boat where her load puts it: as she trims and heels with
// what she carries, the water lies across her accordingly. What of her items is drawn from a reading, and is no
// pack part's to draw, is drawn here too (vessel/live.ts): a tank's contents, a battery's gauge, an outboard's tilt.
// And what is fixed to her hull moves with her data (vessel/pose.ts): her propellers turn, her rudders, fins and the
// drives that steer her are turned, and a thruster's tunnel is lit while it runs. How she lies is her data's where it
// measures her, else her load's (vessel/load.ts): the water lies across her so, the view is turned until the water is
// level in the picture and she is the one that heels, and what is in her tanks is cut level with it. What lowers or
// tilts of her is where its one state has it (vessel/draft.ts): a sonar travels there as fast as its maker has it
// travel, and an outboard with no reading of its tilt is as her plan's switch has it.

import { BoxGeometry, BufferGeometry, CircleGeometry, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, Quaternion, Uint32BufferAttribute, Vector3, type Camera, type Material, type Object3D } from "three";
import type { PartBind } from "../live-parts.ts";
import { loadVessel } from "../load-vessel.ts";
import type { HassEntity } from "../types.ts";
import { MARINE, OUTBOARD_TILT, SLOT } from "../vessel/components.ts";
import type { Lowered } from "../vessel/draft.ts";
import type { LiveFill, Solid } from "../vessel/live.ts";
import type { Motion } from "../vessel/pose.ts";
import { massOn } from "../vessel/mass.ts";
import { uprightOn, vesselOf, type Weighted } from "../vessel/spec.ts";

const WATER = 0x1d4e7a;
const EDGE = 0x37e0ff;
/** How far down the view of a vessel plan may turn: as near to straight up from under her as it may come to straight down. */
const UNDER = Math.PI - 0.12;
/** The glass of a tank or a gauge, and how far inside its box it is drawn, clear of the faces of the item's own frame (m). */
const GLASS = 0xcfd8e3;
const INSIDE = 0.001;
/** What runs is lit in the green of the engine's status lights (viewer3d.ts). */
const RUNS = 0x3dff8a;
/**
 * How fast what moves comes to where its reading puts it: this share of what is left, each second. A reading
 * comes a few times a second, and what it moves is drawn between them; a propeller comes up to its turning
 * and runs down the same way.
 */
const EASE = 6;
/** The plan's up, and the way a sheet of water faces as it is made: across its own z. */
const UP = new Vector3(0, 1, 0);
const FACE = new Vector3(0, 0, 1);
const TURN = new Quaternion();
const AHEAD = new Vector3();

/** A piece of her gear that moves, or several that move as one: turned in its group about its motion's axis. */
interface Mover {
  id: string;
  kind: Motion["kind"];
  group: Group;
  axis: Vector3;
  /** Where it is now and where its reading puts it: turns a second for a spin, an angle for a turn, 1 or 0 for what is lit, how far a slide has gone. */
  value: number;
  target: number;
  /** How fast it goes there at most (a second), where its motion says. */
  rate?: number;
  /** How far it is turned now (rad). */
  angle: number;
  meshes: { mesh: Mesh; color: number }[];
}

export class VesselLayer {
  readonly group = new Group();
  /** A vessel plan's view may turn under her, to see what is fixed to her hull; a building's stays above its ground (controls.ts). */
  maxPhi: number | undefined;
  /** Whether the plan shown is drawn in a vessel. */
  get shown(): boolean {
    return this.maxPhi !== undefined;
  }
  private key = "";
  private states: Record<string, HassEntity> = {};
  private fills: { fill: LiveFill; glass: Mesh; inside: Mesh; share: number | null | undefined }[] = [];
  private tilts: Record<string, [number, number]> = {};
  /** How far up each outboard is tilted, and whether its reading says so: one that has none is tilted here, as her plan has it. */
  private tilted: Lowered["outboards"] = {};
  /** The plan shown: what her plan says of what lowers or tilts is read from it as it is now. */
  private plan: unknown;
  private share: (st: HassEntity | undefined) => number | null = () => null;
  private movers: Mover[] = [];
  /** Where her readings put what moves of her gear, the water's up as she lies by them, and how far up her outboards are tilted. */
  private read: (states: Record<string, HassEntity>) => { pose: Record<string, number>; up: readonly number[]; tilted: Lowered["outboards"] } = () => ({ pose: {}, up: [0, 1, 0], tilted: {} });
  private liquid: (fill: LiveFill, share: number, up: Vector3) => Solid | null = () => null;
  /** The water's up as it is drawn now, and as she lies: the first is eased to the second. */
  private readonly up = new Vector3(0, 1, 0);
  private readonly lies = new Vector3(0, 1, 0);
  private water: Mesh | null = null;
  /** A tank's level has changed since what is in her tanks was last cut. */
  private stale = false;
  /** The camera is turned to the water. */
  private turned = false;
  /** When the last frame that moved something of hers was drawn (ms), or 0 while nothing moves. */
  private last = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly redraw: () => void;

  constructor(redraw: () => void) {
    this.redraw = redraw;
  }

  /**
   * The host's states: each tank and gauge is glazed and filled to its reading, and neither is drawn while it has
   * none. What of her gear moves is given where her readings put it now, and the water how she lies now; both are
   * moved there over the frames that follow.
   */
  live(states: Record<string, HassEntity>): void {
    this.states = states;
    let changed = false;
    for (const f of this.fills) {
      const share = f.fill.link ? this.share(states[f.fill.link]) : null;
      if (share === f.share) continue;
      f.share = share;
      changed = true;
      f.glass.visible = share !== null;
      f.inside.visible = !!share;
      if (!share) continue;
      // what is in a tank is cut level with the water, at the next frame
      if (f.fill.along === "h") this.stale = true;
      else {
        f.inside.scale.x = share;
        f.inside.position.x = ((f.fill.box.w - 4 * INSIDE) * (share - 1)) / 2;
      }
    }
    const { pose, up, tilted } = this.read(states);
    if (JSON.stringify(tilted) !== JSON.stringify(this.tilted)) {
      this.tilted = tilted;
      changed = true;
    }
    for (const m of this.movers) {
      const target = pose[m.id] ?? 0;
      if (target === m.target) continue;
      m.target = target;
      changed = true;
    }
    if (up[0] !== this.lies.x || up[1] !== this.lies.y || up[2] !== this.lies.z) {
      this.lies.set(up[0], up[1], up[2]);
      changed = true;
    }
    if (changed) this.redraw();
  }

  /**
   * One frame, after the engine has posed its live parts. An outboard's tilting parts are turned across her about her
   * bracket's seat, as far as her reading says of the whole tilt, or her plan where she has none: the engine has no
   * such turn. Her gear is moved towards where her readings put it, a sonar no faster than its maker has it travel,
   * and a propeller that turns is turned on by the time since the last frame.
   * The water is eased to how she lies, what is in her tanks is cut level with it, and the camera is turned to it.
   * While a live part, any of her gear or the water still moves, the next frame is asked for here, about 20 a second
   * and 12 on a slow device: the engine draws none for them by itself. True when the camera was turned another
   * way than in the frame before, for the view places its labels by the camera.
   */
  step(live: ReadonlyMap<string, { bind: PartBind; mesh: Object3D; value: number }>, moving: boolean, slow: boolean, now: number, camera: Camera, controls: { view: { target: Vector3 } }): boolean {
    if (this.maxPhi === undefined) return this.turn(camera, controls);
    const dt = this.last ? Math.min(0.2, (now - this.last) / 1000) : 0;
    for (const m of this.movers) {
      if (m.kind === "lit") {
        if (m.value === m.target) continue;
        m.value = m.target;
        for (const { mesh, color } of m.meshes) (mesh.material as MeshBasicMaterial).color.setHex(m.value ? RUNS : color);
        continue;
      }
      if (m.value !== m.target) {
        const left = m.target - m.value;
        m.value = Math.abs(left) < 1e-3 ? m.target : m.value + (m.rate ? Math.sign(left) * Math.min(Math.abs(left), m.rate * dt) : left * Math.min(1, dt * EASE));
        moving = true;
      }
      if (m.kind === "slide") {
        m.group.position.copy(m.axis).multiplyScalar(m.value);
        continue;
      }
      if (m.kind === "turn") m.angle = m.value;
      else if (m.value) {
        m.angle = (m.angle + m.value * 2 * Math.PI * dt) % (2 * Math.PI);
        moving = true;
      }
      m.group.quaternion.setFromAxisAngle(m.axis, m.angle);
    }
    let leaned = false;
    if (!this.up.equals(this.lies)) {
      if (this.up.distanceToSquared(this.lies) < 1e-8) this.up.copy(this.lies);
      else this.up.lerp(this.lies, Math.min(1, dt * EASE)).normalize();
      this.water?.quaternion.setFromUnitVectors(FACE, this.up);
      leaned = moving = true;
    }
    if (leaned || this.stale) this.pour();
    this.last = moving ? now : 0;
    for (const [key, l] of live) {
      const id = key.slice(0, key.indexOf("|"));
      const seat = l.bind.slot === SLOT.tilt ? this.tilts[id] : undefined;
      if (!seat) continue;
      // a tilt that is read is the engine's own, eased by it; one that is not is her plan's
      const plan = this.tilted[id];
      // the parts' own origin is the middle of the item's box: they reach all of its length and its height
      const [x, y] = seat;
      const a = (-(plan && !plan.read ? plan.up : l.value || 0) * OUTBOARD_TILT * Math.PI) / 180;
      l.mesh.rotation.set(0, 0, a);
      l.mesh.position.x = x - (x * Math.cos(a) - y * Math.sin(a));
      l.mesh.position.y = y - (x * Math.sin(a) + y * Math.cos(a));
    }
    if (moving && !this.timer && !document.hidden)
      this.timer = setTimeout(
        () => {
          this.timer = undefined;
          this.redraw();
        },
        slow ? 83 : 50,
      );
    return this.turn(camera, controls) || leaned;
  }

  /**
   * The view turned to the water. The view's own controls have just placed the camera about its target with the
   * plan's up; here it is turned about that target until the water's up is its own, so the sea is level in the picture
   * and she is the one that heels. While she is walked through, the walk has put its own update on the controls
   * (walk.ts) and the camera stays where the walk has it: only its up is the water's. True when the camera was put
   * back to the plan's up.
   */
  private turn(camera: Camera, controls: { view: { target: Vector3 } }): boolean {
    const level = this.up.y > 1 - 1e-9;
    if (level && !this.turned) return false;
    camera.up.copy(level ? UP : this.up);
    if (Object.prototype.hasOwnProperty.call(controls, "update")) camera.lookAt(camera.getWorldDirection(AHEAD).add(camera.position));
    else {
      const { target } = controls.view;
      if (!level) camera.position.sub(target).applyQuaternion(TURN.setFromUnitVectors(UP, this.up)).add(target);
      camera.lookAt(target);
    }
    this.turned = !level;
    return level;
  }

  /** What is in each tank, cut level with the water as it is drawn now. */
  private pour(): void {
    this.stale = false;
    for (const f of this.fills) {
      const solid = f.fill.along === "h" && f.share ? this.liquid(f.fill, f.share, this.up) : null;
      if (!solid) continue;
      f.inside.geometry.dispose();
      f.inside.geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(solid.positions, 3)).setIndex(solid.indices);
    }
  }

  /**
   * Show the hull of the plan's vessel (nothing for a building); a changed recipe, a moved weight, a changed link or
   * the switch for how she lies is drawn anew. What her plan says of what lowers or tilts is no such change: her
   * sonar travels to where it now is, and her outboards are tilted as it now has them.
   */
  async set(building: unknown): Promise<void> {
    this.plan = building;
    const spec = vesselOf(building);
    this.maxPhi = spec ? UNDER : undefined;
    // with masses on, every item on the decks counts (its default mass when none is entered), so any of them can move her;
    // a marine item is followed either way, for what it stands on under the sole is drawn from where it is (vessel/bearers.ts)
    const floors = (building as { floors?: { elevation: number; furniture: (Weighted & { id: string; type: string; x: number; z: number; w: number; d: number; h: number; rotation: number; mount_y?: number | null; entity?: string | null; binds?: Record<string, string> | null })[] }[] }).floors ?? [];
    const mass = massOn(building);
    const weighted = floors.flatMap((f) => f.furniture.filter((i) => mass || i.type.startsWith(MARINE)).map((i) => [f.elevation, i.type, i.x, i.z, i.w, i.d, i.h, i.rotation, i.mount_y ?? 0, i.component?.mass ?? null, i.id, i.entity ?? null, i.binds ?? null]));
    const key = spec ? JSON.stringify([spec, mass, uprightOn(building), weighted], (k, v) => (k === "deployed" ? undefined : v)) : "";
    if (key === this.key) return this.live(this.states);
    this.key = key;
    this.clear();
    if (!spec) return this.redraw();
    const { vesselScene, shareOf, vesselPose, herData, vesselLie, liquidIn, vesselLowered } = await loadVessel();
    if (this.key !== key) return;
    const scene = vesselScene(building, spec);
    // a piece that moves is drawn in a group at its motion's pivot, and a motion carried by another in that one's group
    const movers = new Map<string, Mover>();
    const mover = (id: string): Mover | undefined => {
      const motion = scene.motions[id];
      if (!motion || movers.has(id)) return movers.get(id);
      const carrier = motion.on ? mover(motion.on) : undefined;
      const from = carrier ? scene.motions[motion.on!].pivot : [0, 0, 0];
      const group = new Group();
      group.position.set(motion.pivot[0] - from[0], motion.pivot[1] - from[1], motion.pivot[2] - from[2]);
      (carrier?.group ?? this.group).add(group);
      const made: Mover = { id, kind: motion.kind, group, axis: new Vector3(...motion.axis).normalize(), value: 0, target: 0, rate: motion.rate, angle: 0, meshes: [] };
      movers.set(id, made);
      return made;
    };
    let length = 1;
    for (const m of scene.meshes) {
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(m.positions, 3));
      g.setIndex(new Uint32BufferAttribute(m.indices, 1));
      g.computeBoundingBox();
      length = Math.max(length, g.boundingBox!.max.x - g.boundingBox!.min.x);
      const mesh = new Mesh(g, new MeshBasicMaterial({ color: m.color, side: DoubleSide, transparent: true, opacity: m.see ? 0.28 : 0.75, depthWrite: !m.see }));
      const edges = new LineSegments(new EdgesGeometry(g, 25), new LineBasicMaterial({ color: EDGE, transparent: true, opacity: 0.55 }));
      const moved = m.motion ? mover(m.motion) : undefined;
      if (moved) {
        const [x, y, z] = scene.motions[m.motion!].pivot;
        for (const o of [mesh, edges]) o.position.set(-x, -y, -z);
        moved.meshes.push({ mesh, color: m.color });
      }
      (moved?.group ?? this.group).add(mesh, edges);
    }
    this.movers = [...movers.values()];
    this.read = (states) => {
      // her plan as it is now: with the same hull, what it says of her sonar and her outboards may have changed
      const now = vesselOf(this.plan) ?? spec;
      const data = herData(this.plan, states);
      return { pose: vesselPose(now, data), up: vesselLie(scene.float, data, scene.upright).water.up, tilted: vesselLowered(this.plan, now, states).outboards };
    };
    this.liquid = (fill, share, up) => liquidIn({ ...fill.box, w: fill.box.w - 4 * INSIDE, d: fill.box.d - 4 * INSIDE, h: fill.box.h - 4 * INSIDE }, share, [up.x, up.y, up.z]);
    this.share = shareOf;
    this.tilts = scene.live.tilts;
    for (const fill of scene.live.fills) {
      const { x, y, z, w, d, h, rotation } = fill.box;
      const pane = (inset: number, color: number, opacity: number) => new Mesh(new BoxGeometry(w - inset, h - inset, d - inset), new MeshBasicMaterial({ color, side: DoubleSide, transparent: true, opacity, depthWrite: false }));
      const glass = pane(2 * INSIDE, GLASS, 0.16);
      const inside = pane(4 * INSIDE, fill.color, 0.72);
      glass.position.y = inside.position.y = h / 2;
      // what is in a tank is cut anew from the bottom of its box (pour), where a gauge's bar is drawn out along it
      if (fill.along === "h") inside.position.y = 2 * INSIDE;
      inside.renderOrder = 1;
      const at = new Group();
      at.position.set(x, y, z);
      at.rotation.y = (-rotation * Math.PI) / 180;
      at.add(glass, inside);
      this.group.add(at);
      this.fills.push({ fill, glass, inside, share: undefined });
    }
    this.live(this.states);
    // a boat that is opened is drawn as her readings have her: nothing swings there from where her recipe draws it
    for (const m of this.movers) {
      if (m.kind === "turn") m.group.quaternion.setFromAxisAngle(m.axis, (m.angle = m.value = m.target));
      else if (m.kind === "slide") m.group.position.copy(m.axis).multiplyScalar((m.value = m.target));
    }
    const water = new Mesh(new CircleGeometry(length * 1.4, 64), new MeshBasicMaterial({ color: WATER, transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide }));
    // a boat that is opened lies as her readings have her, with no swing there; the circle lies across its own z, turned so that z is the water's up
    this.up.copy(this.lies);
    water.quaternion.setFromUnitVectors(FACE, this.up);
    this.water = water;
    this.pour();
    water.position.set(...(scene.water?.point ?? [length / 2, 0, 0]));
    water.renderOrder = 2;
    this.group.add(water);
    this.redraw();
  }

  private clear(): void {
    this.fills = [];
    this.tilts = {};
    this.tilted = {};
    this.movers = [];
    this.read = () => ({ pose: {}, up: [0, 1, 0], tilted: {} });
    this.water = null;
    this.up.copy(this.lies.copy(UP));
    for (const o of [...this.group.children]) {
      this.group.remove(o);
      o.traverse((c) => {
        (c as Mesh).geometry?.dispose();
        ((c as Mesh).material as Material | undefined)?.dispose();
      });
    }
  }

  dispose(): void {
    this.key = "";
    clearTimeout(this.timer);
    this.timer = undefined;
    this.clear();
  }
}
