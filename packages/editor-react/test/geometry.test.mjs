import assert from "node:assert/strict";
import test from "node:test";
import { moveElement, resizeElement } from "../dist/geometry.js";

const shape = {
  id: "shape",
  layerId: "layer",
  kind: "shape",
  shape: "rectangle",
  frame: { x: 20, y: 20, width: 30, height: 20 },
  rotation: 0,
  fill: "#ffffffff",
};
test("resize clamps to one millimetre and rounds without negative zero", () => {
  const next = resizeElement(shape, { x: -100, y: -100 });
  assert.deepEqual(next.frame, { x: 20, y: 20, width: 1, height: 1 });
  assert.equal(
    Object.is(moveElement(shape, { x: -20, y: 0 }).frame.x, -0),
    false,
  );
  assert.equal(moveElement(shape, { x: 0.123456, y: 0 }).frame.x, 20.123);
  assert.equal(shape.frame.width, 30);
});
test("rotated resize maps surface delta into local axes and fixes the rotated top-left", () => {
  const rotated = { ...shape, rotation: 90 };
  const result = resizeElement(rotated, { x: 0, y: 10 });
  assert.deepEqual(result.frame, { x: 15, y: 25, width: 40, height: 20 });
});
