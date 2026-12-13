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

import {
  angleDelta,
  fitViewport,
  frameBetween,
  intersects,
  rotateElements,
  rotatedBounds,
  selectionBounds,
  snapAngle,
  snapMove,
  snapTargetsFor,
  zoomAt,
} from "../dist/geometry.js";

test("selection bounds union rotated frames", () => {
  assert.equal(selectionBounds([]), null);
  const bounds = selectionBounds([
    { frame: { x: 10, y: 10, width: 20, height: 10 }, rotation: 0 },
    { frame: { x: 50, y: 40, width: 10, height: 10 }, rotation: 45 },
  ]);
  // The rotated square spans 47.93..62.07 in both axes, so the union is
  // 10..62.07 in x and 10..52.07 in y.
  const rotated = 5 * Math.SQRT2;
  assert.equal(bounds.x, 10);
  assert.equal(bounds.y, 10);
  assert.ok(Math.abs(bounds.width - (55 + rotated - 10)) < 1e-9);
  assert.ok(Math.abs(bounds.height - (45 + rotated - 10)) < 1e-9);
});
test("rotated bounds grow around the frame centre", () => {
  const bounds = rotatedBounds({ x: 0, y: 0, width: 20, height: 20 }, 45);
  assert.equal(bounds.width, 20 * Math.SQRT2);
  assert.equal(bounds.x + bounds.width / 2, 10);
});
test("snapping aligns moving edges and centres to the closest guide", () => {
  // 0.7mm short of a guide → snapped exactly onto it.
  const result = snapMove(
    { x: 10, y: 10, width: 20, height: 20 },
    { x: 29.3, y: 0 },
    { x: [60], y: [] },
  );
  assert.deepEqual(result.delta, { x: 30, y: 0 });
  assert.deepEqual(result.guides, { x: 60, y: null });
  // Outside tolerance → unchanged, no guide.
  assert.deepEqual(
    snapMove(
      { x: 10, y: 10, width: 20, height: 20 },
      { x: 20, y: 0 },
      { x: [60], y: [] },
    ),
    { delta: { x: 20, y: 0 }, guides: { x: null, y: null } },
  );
  // Centre alignment also snaps.
  const centre = snapMove(
    { x: 0, y: 0, width: 20, height: 20 },
    { x: 39.5, y: 0 },
    { x: [50], y: [] },
  );
  assert.deepEqual(centre.delta, { x: 40, y: 0 });
});
test("targets include printable edges, centre and other objects", () => {
  const targets = snapTargetsFor({ x: 0, y: 0, width: 100, height: 100 }, [
    { frame: { x: 10, y: 20, width: 20, height: 10 }, rotation: 0 },
  ]);
  assert.deepEqual(targets.x, [0, 50, 100, 10, 20, 30]);
  assert.deepEqual(targets.y, [0, 50, 100, 20, 25, 30]);
});
test("angles snap only strictly inside the tolerance", () => {
  assert.equal(snapAngle(32), 30);
  assert.equal(snapAngle(34), null);
  assert.equal(snapAngle(359), 0);
  assert.equal(snapAngle(34, 0), null);
  assert.equal(angleDelta(-90, -56), 34);
  assert.equal(angleDelta(170, -170), 20);
});
test("group rotation orbits frame centres around a shared point", () => {
  const [rotated] = rotateElements(
    [{ frame: { x: 40, y: 10, width: 20, height: 20 }, rotation: 0 }],
    { x: 50, y: 50 },
    90,
  );
  assert.deepEqual(rotated.rotation, 90);
  // Top object centre (50,20) orbits 90° to (80,50).
  assert.deepEqual(rotated.frame, { x: 70, y: 40, width: 20, height: 20 });
});
test("zoom keeps the focal document point fixed and clamps", () => {
  const viewport = { x: 0, y: 0, zoom: 1 };
  const zoomed = zoomAt(viewport, 2, { x: 50, y: 30 });
  assert.deepEqual(zoomed, { x: -50, y: -30, zoom: 2 });
  // document point under focal: (50-(-50))/2 = 50.
  assert.deepEqual(zoomAt(zoomed, 0.5, { x: 50, y: 30 }), viewport);
  assert.equal(zoomAt(viewport, 1000, { x: 0, y: 0 }).zoom, 16);
  assert.equal(zoomAt(viewport, 0.0001, { x: 0, y: 0 }).zoom, 0.1);
});
test("fit centres a print area in the viewport", () => {
  const fitted = fitViewport(
    { x: 0, y: 0, width: 100, height: 100 },
    { width: 400, height: 300 },
    2,
    20,
  );
  // min((400-40)/200, (300-40)/200) = 1.3
  assert.equal(fitted.zoom, 1.3);
  assert.equal(fitted.x, (400 - 200 * 1.3) / 2);
  assert.equal(fitted.y, (300 - 200 * 1.3) / 2);
});
test("marquee rectangles normalize corners and intersect frames", () => {
  assert.deepEqual(frameBetween({ x: 30, y: 40 }, { x: 10, y: 20 }), {
    x: 10,
    y: 20,
    width: 20,
    height: 20,
  });
  assert.equal(
    intersects(
      { x: 0, y: 0, width: 10, height: 10 },
      { x: 5, y: 5, width: 10, height: 10 },
    ),
    true,
  );
  assert.equal(
    intersects(
      { x: 0, y: 0, width: 10, height: 10 },
      { x: 11, y: 0, width: 10, height: 10 },
    ),
    false,
  );
});
