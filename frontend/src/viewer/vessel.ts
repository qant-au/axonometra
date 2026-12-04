// Axonometra: a vessel plan's hull in the 3D view. The plates come from the vessel bundle (loaded only for a plan drawn
// in a vessel, load-vessel.ts) as plain meshes in plan coordinates; here they become three.js meshes, with their edges
// lit like the plan's walls, and a sheet of water round the boat where her load puts it: as she trims and heels with
// what she carries, the water lies across her accordingly. What of her items is drawn from a reading, and is no
// pack part's to draw, is drawn here too (vessel/live.ts): a tank's contents, a battery's gauge, an outboard's tilt.

import { BoxGeometry, BufferGeometry, CircleGeometry, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, Quaternion, Uint32BufferAttribute, Vector3, type Material, type Object3D } from "three";
import type { PartBind } from "../live-parts.ts";
import { loadVessel } from "../load-vessel.ts";
import type { HassEntity } from "../types.ts";
import { MARINE, OUTBOARD_TILT, SLOT } from "../vessel/components.ts";
import type { LiveFill } from "../vessel/live.ts";
import { massOn } from "../vessel/mass.ts";
import { vesselOf, type Weighted } from "../vessel/spec.ts";

const WATER = 0x1d4e7a;
const EDGE = 0x37e0ff;
/** How far down the view of a vessel plan may turn: as near to straight up from under her as it may come to straight down. */
const UNDER = Math.PI - 0.12;
/** The glass of a tank or a gauge, and how far inside its box it is drawn, clear of the faces of the item's own frame (m). */
const GLASS = 0xcfd8e3;
const INSIDE = 0.001;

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
  private share: (st: HassEntity | undefined) => number | null = () => null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly redraw: () => void;

  constructor(redraw: () => void) {
    this.redraw = redraw;
  }

  /** The host's states: each tank and gauge is glazed and filled to its reading, and neither is drawn while it has none. */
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
      const { w, h } = f.fill.box;
      if (f.fill.along === "h") {
        f.inside.scale.y = share;
        f.inside.position.y = 2 * INSIDE + ((h - 4 * INSIDE) * share) / 2;
      } else {
        f.inside.scale.x = share;
        f.inside.position.x = ((w - 4 * INSIDE) * (share - 1)) / 2;
      }
    }
    if (changed) this.redraw();
  }

  /**
   * One frame, after the engine has posed its live parts. An outboard's tilting parts are turned across her about her
   * bracket's seat, as far as her reading says of the whole tilt: the engine has no such turn. While a live part still
   * moves, the next frame is asked for here, about 20 a second and 12 on a slow device: the engine draws none for
   * them by itself.
   */
  step(live: ReadonlyMap<string, { bind: PartBind; mesh: Object3D; value: number }>, moving: boolean, slow: boolean): void {
    if (this.maxPhi === undefined) return;
    for (const [key, l] of live) {
      const seat = l.bind.slot === SLOT.tilt ? this.tilts[key.slice(0, key.indexOf("|"))] : undefined;
      if (!seat) continue;
      // the parts' own origin is the middle of the item's box: they reach all of its length and its height
      const [x, y] = seat;
      const a = (-(l.value || 0) * OUTBOARD_TILT * Math.PI) / 180;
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
  }

  /** Show the hull of the plan's vessel (nothing for a building); a changed recipe, a moved weight or a changed link is drawn anew. */
  async set(building: unknown): Promise<void> {
    const spec = vesselOf(building);
    this.maxPhi = spec ? UNDER : undefined;
    // with masses on, every item on the decks counts (its default mass when none is entered), so any of them can move her;
    // a marine item is followed either way, for what it stands on under the sole is drawn from where it is (vessel/bearers.ts)
    const floors = (building as { floors?: { elevation: number; furniture: (Weighted & { id: string; type: string; x: number; z: number; w: number; d: number; h: number; rotation: number; mount_y?: number | null; entity?: string | null; binds?: Record<string, string> | null })[] }[] }).floors ?? [];
    const mass = massOn(building);
    const weighted = floors.flatMap((f) => f.furniture.filter((i) => mass || i.type.startsWith(MARINE)).map((i) => [f.elevation, i.type, i.x, i.z, i.w, i.d, i.h, i.rotation, i.mount_y ?? 0, i.component?.mass ?? null, i.id, i.entity ?? null, i.binds ?? null]));
    const key = spec ? JSON.stringify([spec, mass, weighted]) : "";
    if (key === this.key) return;
    this.key = key;
    this.clear();
    if (!spec) return this.redraw();
    const { vesselScene, shareOf } = await loadVessel();
    if (this.key !== key) return;
    const scene = vesselScene(building, spec);
    let length = 1;
    for (const m of scene.meshes) {
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(m.positions, 3));
      g.setIndex(new Uint32BufferAttribute(m.indices, 1));
      g.computeBoundingBox();
      length = Math.max(length, g.boundingBox!.max.x - g.boundingBox!.min.x);
      const mesh = new Mesh(g, new MeshBasicMaterial({ color: m.color, side: DoubleSide, transparent: true, opacity: m.see ? 0.28 : 0.75, depthWrite: !m.see }));
      this.group.add(mesh, new LineSegments(new EdgesGeometry(g, 25), new LineBasicMaterial({ color: EDGE, transparent: true, opacity: 0.55 })));
    }
    this.share = shareOf;
    this.tilts = scene.live.tilts;
    for (const fill of scene.live.fills) {
      const { x, y, z, w, d, h, rotation } = fill.box;
      const pane = (inset: number, color: number, opacity: number) => new Mesh(new BoxGeometry(w - inset, h - inset, d - inset), new MeshBasicMaterial({ color, side: DoubleSide, transparent: true, opacity, depthWrite: false }));
      const glass = pane(2 * INSIDE, GLASS, 0.16);
      const inside = pane(4 * INSIDE, fill.color, 0.72);
      glass.position.y = inside.position.y = h / 2;
      inside.renderOrder = 1;
      const at = new Group();
      at.position.set(x, y, z);
      at.rotation.y = (-rotation * Math.PI) / 180;
      at.add(glass, inside);
      this.group.add(at);
      this.fills.push({ fill, glass, inside, share: undefined });
    }
    this.live(this.states);
    const water = new Mesh(new CircleGeometry(length * 1.4, 64), new MeshBasicMaterial({ color: WATER, transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide }));
    // the circle lies across its own z: turned so that z is the water's up
    const up = scene.water?.up ?? [0, 1, 0];
    water.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(...up)));
    water.position.set(...(scene.water?.point ?? [length / 2, 0, 0]));
    water.renderOrder = 2;
    this.group.add(water);
    this.redraw();
  }

  private clear(): void {
    this.fills = [];
    this.tilts = {};
    for (const o of [...this.group.children]) {
      this.group.remove(o);
      for (const c of [o, ...o.children]) {
        (c as Mesh).geometry?.dispose();
        ((c as Mesh).material as Material | undefined)?.dispose();
      }
    }
  }

  dispose(): void {
    this.key = "";
    clearTimeout(this.timer);
    this.timer = undefined;
    this.clear();
  }
}
