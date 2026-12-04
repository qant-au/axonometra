// Axonometra: a boat's data read into her plan (place.ts). Every boat here is made up.

import assert from "node:assert/strict";
import { test } from "node:test";
import { tankVolume } from "./place.ts";

const near = (a: number | null, b: number, text?: string) => assert.ok(a !== null && Math.abs(a - b) < 1e-9, `${text ?? ""} ${a} is not ${b}`);

test("a tank's capacity is cubic metres unless its unit says otherwise, or it is too large to be", () => {
  // a 12 m boat that displaces 9 m³
  const read = (capacity: number | undefined, units?: string, gallon?: "us" | "imperial") => tankVolume({ capacity, units }, 9, gallon);
  assert.deepEqual(read(0.4), { volume: 0.4, read: "si" });
  assert.deepEqual(read(0.4, "m3"), { volume: 0.4, read: "si" });
  assert.deepEqual(read(400, "m3"), { volume: 400, read: "si" }, "a unit that is named is believed, however large");
  // with no unit, more than she displaces cannot be cubic metres: litres
  assert.deepEqual(read(9), { volume: 9, read: "si" });
  near(read(400).volume, 0.4);
  assert.equal(read(400).read, "litres");
  for (const unit of ["L", "l", "litres", "Liter", "dm3"]) {
    near(read(400, unit).volume, 0.4, unit);
    assert.equal(read(400, unit).read, "unit", unit);
  }
  // a gallon that says which
  for (const unit of ["USgal", "US gal", "gal (US)", "US liq gal", "us gallons"]) {
    near(read(100, unit).volume, 0.3785411784, unit);
    assert.equal(read(100, unit).read, "unit", unit);
  }
  for (const unit of ["imp gal", "gal (UK)", "Imperial gallon", "UKgal"]) {
    near(read(100, unit).volume, 0.454609, unit);
    assert.equal(read(100, unit).read, "unit", unit);
  }
  // one that does not is a choice: the US gallon until the other is chosen
  for (const unit of ["gal", "gallons", "Gal."]) {
    near(read(100, unit).volume, 0.3785411784, unit);
    near(read(100, unit, "imperial").volume, 0.454609, unit);
    assert.equal(read(100, unit).read, "gallon", unit);
  }
  // a unit that is none of these is not read, and nothing is made of the figure
  assert.deepEqual(read(100, "kg"), { volume: null, read: "unknown" });
  assert.deepEqual(read(100, "ft3"), { volume: null, read: "unknown" });
  // no capacity, or one that is no size
  assert.deepEqual(read(undefined), { volume: null, read: "none" });
  assert.deepEqual(read(0), { volume: null, read: "none" });
  assert.deepEqual(read(-1, "L"), { volume: null, read: "none" });
});
