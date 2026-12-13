import test from "node:test";
import assert from "node:assert/strict";
import {
  PrimitiveRegistry,
  projectDesign,
} from "@clothing-kit/renderer-contracts";

const doc = () => ({
  schemaVersion: 1,
  id: "doc",
  name: "Design",
  surfaces: [
    {
      id: "front",
      name: "Front",
      size: { width: 100, height: 100 },
      printableBounds: { x: 0, y: 0, width: 100, height: 100 },
      safeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
      bleedInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    },
  ],
  layers: [{ id: "layer", surfaceId: "front", name: "Layer" }],
  assets: [],
  elements: [
    {
      id: "shape",
      layerId: "layer",
      kind: "shape",
      shape: "rectangle",
      frame: { x: 10, y: 10, width: 20, height: 10 },
      rotation: 0,
      fill: "#ffffffff",
    },
  ],
});
const state = {
  surfaceId: "front",
  selection: ["shape"],
  viewport: { x: 2, y: 4, zoom: 2 },
  pixelsPerMm: 3,
};
test("projection is deterministic, independent, and does not persist view state", () => {
  const input = doc();
  const before = structuredClone(input);
  const first = projectDesign(input, state);
  assert.deepEqual(first, projectDesign(input, state));
  first.objects[0].frame.x = 99;
  assert.deepEqual(input, before);
  assert.equal(projectDesign(input, state).objects[0].frame.x, 10);
  assert.throws(() => projectDesign(input, { ...state, surfaceId: "missing" }));
});
test("trusted registration cannot create persisted kinds or invalid primitives", () => {
  const registry = new PrimitiveRegistry();
  registry.register("custom", 1, () => [
    {
      kind: "ellipse",
      bounds: { x: 0, y: 0, width: 2, height: 2 },
      fill: "#ffffffff",
    },
  ]);
  registry.bind("shape", "custom");
  assert.equal(
    projectDesign(doc(), state, registry).objects[0].primitives[0].kind,
    "ellipse",
  );
  assert.throws(() => registry.unregister("custom"));
  assert.throws(() => registry.bind("other", "custom"));
  registry.bind("shape", "builtin");
  registry.unregister("custom");
  registry.register("bad", 1, () => [{ kind: "script", payload: "bad" }]);
  registry.bind("shape", "bad");
  assert.throws(() => projectDesign(doc(), state, registry));
});

test("registration fails closed and builtin is explicit fallback", () => {
  const r = new PrimitiveRegistry();
  const factory = () => [
    {
      kind: "rectangle",
      bounds: { x: 0, y: 0, width: 1, height: 1 },
      fill: "#ffffffff",
    },
  ];
  assert.throws(() => r.register("future", 2, factory), /version/);
  assert.throws(() => r.register("bad name", 1, factory));
  r.register("ok", 1, factory);
  assert.throws(() => r.register("ok", 1, factory), /already/);
  assert.throws(() => r.bind("shape", "missing"), /Unknown/);
  assert.throws(() => r.unregister("builtin"));
  assert.throws(() => r.unregister("missing"));
  r.bind("shape", "ok");
  assert.throws(() => r.unregister("ok"), /bound/);
  r.bind("shape", "builtin");
  r.unregister("ok");
  assert.equal(
    projectDesign(doc(), state, r).objects[0].primitives[0].kind,
    "rectangle",
  );
});

test("validation rejects malformed state, schema and unresolved image references", () => {
  assert.throws(() =>
    projectDesign({ ...doc(), viewport: state.viewport }, state),
  );
  assert.throws(() =>
    projectDesign(doc(), { ...state, selection: ["shape", "shape"] }),
  );
  assert.throws(() =>
    projectDesign(doc(), { ...state, selection: ["missing"] }),
  );
  assert.throws(() =>
    projectDesign(doc(), {
      ...state,
      viewport: { ...state.viewport, zoom: 0 },
    }),
  );
  const r = new PrimitiveRegistry();
  r.register("image", 1, () => [
    {
      kind: "image",
      bounds: { x: 0, y: 0, width: 1, height: 1 },
      assetId: "missing",
    },
  ]);
  r.bind("shape", "image");
  assert.throws(() => projectDesign(doc(), state, r), /Unknown asset/);
  const d = doc();
  d.elements[0].kind = "custom";
  assert.throws(() => projectDesign(d, state, r));
});

test("factory gets a frozen detached element and output is cloned and validated", () => {
  const d = doc();
  const r = new PrimitiveRegistry();
  const primitive = {
    kind: "rectangle",
    bounds: { x: 0, y: 0, width: 1, height: 1 },
    fill: "#ffffffff",
  };
  r.register("custom", 1, (element) => {
    assert.ok(Object.isFrozen(element.frame));
    assert.throws(() => {
      element.frame.x = 100;
    });
    return [primitive];
  });
  r.bind("shape", "custom");
  const out = projectDesign(d, state, r);
  primitive.bounds.x = 9;
  assert.equal(out.objects[0].primitives[0].bounds.x, 0);
  assert.equal(d.elements[0].frame.x, 10);
});
