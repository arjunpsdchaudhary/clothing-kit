import "konva/napi-backend";
import Konva from "konva";
import test from "node:test";
import assert from "node:assert/strict";
import { KonvaRenderer } from "@clothing-kit/renderer-konva";

const projection = {
  surfaceId: "front",
  clip: { x: 0, y: 0, width: 100, height: 100 },
  viewport: { x: 10, y: 20, zoom: 2 },
  pixelsPerMm: 2,
  objects: [
    {
      id: "shape",
      layerId: "layer",
      frame: { x: 10, y: 10, width: 20, height: 10 },
      rotation: 0,
      selected: false,
      primitives: [
        {
          kind: "rectangle",
          bounds: { x: 0, y: 0, width: 20, height: 10 },
          fill: "#ff0000ff",
        },
      ],
    },
  ],
};
test("rendering, transforms, hit testing and disposal", () => {
  const stage = new Konva.Stage({ width: 500, height: 500 });
  const renderer = new KonvaRenderer(stage);
  renderer.render(projection);
  assert.deepEqual(renderer.toScreen({ x: 11, y: 11 }), { x: 54, y: 64 });
  assert.deepEqual(renderer.toDocument({ x: 54, y: 64 }), { x: 11, y: 11 });
  assert.equal(renderer.hitTest({ x: 54, y: 64 }), "shape");
  assert.equal(renderer.hitTest({ x: 5, y: 5 }), null);
  renderer.render(projection);
  assert.equal(stage.getChildren().length, 1);
  renderer.dispose();
  renderer.dispose();
  assert.equal(stage.getChildren().length, 0);
  assert.throws(() => renderer.toScreen({ x: 0, y: 0 }));
  stage.destroy();
});

test("failure is atomic; image ownership remains with host", () => {
  const stage = new Konva.Stage({ width: 500, height: 500 });
  const renderer = new KonvaRenderer(stage);
  assert.throws(() => renderer.hitTest({ x: 0, y: 0 }), /first/);
  renderer.render(projection);
  const bad = structuredClone(projection);
  bad.objects[0].primitives = [
    {
      kind: "image",
      bounds: { x: 0, y: 0, width: 20, height: 10 },
      assetId: "missing",
    },
  ];
  assert.throws(() => renderer.render(bad), /Image unavailable/);
  assert.equal(stage.getChildren().length, 1);
  assert.equal(renderer.hitTest({ x: 54, y: 64 }), "shape");
  assert.throws(
    () => renderer.render({ ...projection, pixelsPerMm: 0 }),
    /viewport/,
  );
  renderer.dispose();
  assert.throws(() => renderer.render(projection), /disposed/);
  stage.destroy();
});

test("topmost hit, frame and surface clipping, rotation, and view snapshot", () => {
  const stage = new Konva.Stage({ width: 500, height: 500 });
  const r = new KonvaRenderer(stage);
  const p = structuredClone(projection);
  p.viewport = { x: 0, y: 0, zoom: 1 };
  p.pixelsPerMm = 1;
  p.clip = { x: 0, y: 0, width: 25, height: 100 };
  p.objects.push({ ...structuredClone(p.objects[0]), id: "top", rotation: 90 });
  p.objects[1].primitives[0].bounds = { x: -20, y: -20, width: 60, height: 50 };
  r.render(p);
  p.viewport.x = 100;
  assert.deepEqual(r.toDocument(r.toScreen({ x: 20, y: 15 })), {
    x: 20,
    y: 15,
  });
  assert.equal(r.hitTest({ x: 20, y: 15 }), "top");
  assert.equal(r.hitTest({ x: 26, y: 15 }), null);
  assert.equal(r.hitTest({ x: 20, y: 4 }), null);
  r.dispose();
  stage.destroy();
});

// Inspect scene pixels as well as the separate Konva hit canvas. The positive
// controls widen only the clip under test, proving each sampled point is covered
// by the primitive and would otherwise be drawn/hit.
test("printable clip blocks pixels and hits over an extending frame", () => {
  const stage = new Konva.Stage({ width: 240, height: 240 });
  const renderer = new KonvaRenderer(stage);
  const p = structuredClone(projection);
  p.viewport = { x: 10, y: 20, zoom: 2 };
  p.pixelsPerMm = 1;
  p.clip = { x: 20, y: 20, width: 20, height: 20 };
  // An intentionally crossing frame isolates surface clipping from frame clipping.
  p.objects[0].frame = { x: 10, y: 10, width: 50, height: 50 };
  p.objects[0].primitives[0].bounds = { x: 0, y: 0, width: 50, height: 50 };
  renderer.render(p);
  const layer = stage.getChildren()[0];
  const root = layer.getChildren()[0];
  const alphaAt = ({ x, y }) =>
    layer.getCanvas().getContext().getImageData(x, y, 1, 1).data[3];
  const screen = (x, y) => renderer.toScreen({ x, y });
  const inside = screen(25, 25);
  const outside = [
    screen(15, 25),
    screen(45, 25),
    screen(25, 15),
    screen(25, 45),
  ];
  assert.equal(renderer.hitTest(inside), "shape");
  assert.equal(alphaAt(inside), 255);
  for (const point of outside) {
    assert.equal(renderer.hitTest(point), null);
    assert.equal(alphaAt(point), 0);
  }
  root.clipX(0);
  root.clipY(0);
  root.clipWidth(100);
  root.clipHeight(100);
  layer.draw();
  for (const point of outside) {
    assert.equal(renderer.hitTest(point), "shape");
    assert.equal(alphaAt(point), 255);
  }
  renderer.dispose();
  stage.destroy();
});

test("frame clip blocks pixels and hits from overflowing primitives, including rotation", () => {
  for (const rotation of [0, 90]) {
    const stage = new Konva.Stage({ width: 120, height: 120 });
    const renderer = new KonvaRenderer(stage);
    const p = structuredClone(projection);
    p.viewport = { x: 0, y: 0, zoom: 1 };
    p.pixelsPerMm = 1;
    p.objects[0].frame = { x: 30, y: 30, width: 20, height: 10 };
    p.objects[0].rotation = rotation;
    p.objects[0].primitives[0].bounds = {
      x: -20,
      y: -20,
      width: 60,
      height: 50,
    };
    renderer.render(p);
    const layer = stage.getChildren()[0];
    const object = layer.getChildren()[0].getChildren()[0];
    const alphaAt = ({ x, y }) =>
      layer.getCanvas().getContext().getImageData(x, y, 1, 1).data[3];
    const inside = { x: 40, y: 35 };
    const outside =
      rotation === 0
        ? [
            { x: 25, y: 35 },
            { x: 55, y: 35 },
            { x: 40, y: 25 },
            { x: 40, y: 45 },
          ]
        : [
            { x: 30, y: 35 },
            { x: 50, y: 35 },
            { x: 40, y: 20 },
            { x: 40, y: 50 },
          ];
    assert.equal(renderer.hitTest(inside), "shape");
    assert.equal(alphaAt(inside), 255);
    for (const point of outside) {
      assert.equal(
        renderer.hitTest(point),
        null,
        `rotation ${rotation}: ${JSON.stringify(point)}`,
      );
      assert.equal(alphaAt(point), 0);
    }
    object.clipX(-20);
    object.clipY(-20);
    object.clipWidth(60);
    object.clipHeight(50);
    layer.draw();
    for (const point of outside) {
      assert.equal(
        renderer.hitTest(point),
        "shape",
        `positive control rotation ${rotation}: ${JSON.stringify(point)}`,
      );
      assert.equal(alphaAt(point), 255);
    }
    renderer.dispose();
    stage.destroy();
  }
});
