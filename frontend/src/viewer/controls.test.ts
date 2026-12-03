import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera } from "three";
import { OrbitControls, stale } from "./controls.ts";

/** Controls on a canvas that is not there, and the pointer events its listeners are handed. */
function held(maxPhi: number | undefined, button: number) {
  const on = new Map<string, (e: unknown) => void>();
  const el = { clientHeight: 400, parentElement: null, addEventListener: (type: string, fn: (e: unknown) => void) => on.set(type, fn), removeEventListener() {}, setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  const camera = new PerspectiveCamera();
  const controls = new OrbitControls(el as unknown as HTMLElement, camera, { change() {}, tap() {}, doubleTap() {}, hold() {}, maxPhi: () => maxPhi });
  const at = (y: number) => ({ pointerId: 1, pointerType: "mouse", button, clientX: 100, clientY: y, shiftKey: false, timeStamp: performance.now() });
  on.get("pointerdown")!(at(300));
  return { controls, camera, to: (y: number) => on.get("pointermove")!(at(y)) };
}

test("Axonometra: a building's view stops above its ground, and a view given a lower limit turns under it", () => {
  const house = held(undefined, 0);
  house.to(-5000);
  assert.equal(house.controls.view.phi, 1.35);
  house.controls.dispose();

  const vessel = held(Math.PI - 0.12, 0);
  vessel.to(-5000);
  assert.equal(vessel.controls.view.phi, Math.PI - 0.12);
  vessel.controls.update(performance.now());
  assert.ok(vessel.camera.position.y < vessel.controls.view.target.y, "the camera is under what it looks at");
  vessel.controls.dispose();
});

test("Axonometra: a pan follows the pointer from above the horizon and from under it", () => {
  // the view looks along -z (theta 0): a pointer moved down the picture draws the ground toward the eye from above,
  // and away from it from below, where the far ground is at the foot of the picture
  const above = held(undefined, 2);
  above.controls.view.phi = 0.85;
  above.to(350);
  assert.ok(above.controls.view.target.z < 0);
  above.controls.dispose();

  const under = held(Math.PI - 0.12, 2);
  under.controls.view.phi = 2.2;
  under.to(350);
  assert.ok(under.controls.view.target.z > 0);
  assert.ok(Math.abs(under.controls.view.target.z + above.controls.view.target.z * (Math.cos(0.85) / -Math.cos(2.2))) < 1e-9, "by the same measure");
  under.controls.dispose();
});

test("input that waited out a busy moment is dropped, not replayed (#712)", () => {
  assert.equal(stale({ timeStamp: 1000 }, 1100), false);
  assert.equal(stale({ timeStamp: 1000 }, 1600), false); // a slow tablet's frame
  assert.equal(stale({ timeStamp: 1000 }, 2500), true);
  // a timestamp on another clock (very old browsers: epoch milliseconds) is never taken as stale
  assert.equal(stale({ timeStamp: 1_700_000_000_000 }, 5000), false);
  assert.equal(stale({ timeStamp: 1000 }, 1000 + 120_000), false);
});
