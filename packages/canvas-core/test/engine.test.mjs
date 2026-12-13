import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  CanvasError,
  createCanvasEngine,
  parseCanvasCommand,
} from "@clothing-kit/canvas-core";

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
  elements: [],
});
const shape = (id = "shape") => ({
  id,
  layerId: "layer",
  kind: "shape",
  shape: "rectangle",
  frame: { x: 10, y: 10, width: 20, height: 10 },
  rotation: 0,
  fill: "#ffffffff",
});
const add = (element = shape()) => ({ type: "element.add", element });
const checkError = (fn, code) =>
  assert.throws(
    fn,
    (error) => error instanceof CanvasError && error.code === code,
  );

test("public entry is Node safe, constructor validates and state snapshots are isolated", () => {
  assert.equal(typeof globalThis.window, "undefined");
  assert.equal(typeof globalThis.document, "undefined");
  const input = doc();
  const engine = createCanvasEngine(input);
  input.name = "external";
  input.surfaces[0].size.width = 1;
  assert.equal(engine.snapshot().document.name, "Design");
  const command = add();
  engine.execute(command);
  command.element.frame.x = 99;
  const snapshot = engine.snapshot();
  snapshot.document.elements[0].frame.x = 99;
  snapshot.viewport.zoom = 10;
  snapshot.selection.push("shape");
  assert.equal(engine.snapshot().document.elements[0].frame.x, 10);
  assert.equal(engine.snapshot().viewport.zoom, 1);
  assert.deepEqual(engine.snapshot().selection, []);
  checkError(
    () => createCanvasEngine({ ...doc(), viewport: {} }),
    "INVALID_DOCUMENT",
  );
});

test("serializable add, replace, remove and translation validate references atomically", () => {
  const engine = createCanvasEngine(doc());
  const command = JSON.parse(JSON.stringify(add()));
  assert.deepEqual(parseCanvasCommand(command), command);
  assert.equal(engine.execute(command), true);
  const replacement = {
    ...shape(),
    shape: "ellipse",
    frame: { ...shape().frame, x: 20 },
  };
  assert.equal(
    engine.execute({
      type: "element.replace",
      id: "shape",
      element: replacement,
    }),
    true,
  );
  assert.equal(engine.snapshot().document.elements[0].shape, "ellipse");
  const before = engine.snapshot();
  checkError(
    () =>
      engine.execute(
        add({
          id: "image",
          layerId: "layer",
          kind: "image",
          frame: shape().frame,
          rotation: 0,
          assetId: "missing",
        }),
      ),
    "INVALID_DOCUMENT",
  );
  checkError(() => engine.execute(add()), "INVALID_DOCUMENT");
  checkError(
    () => engine.execute(add({ ...shape("other"), layerId: "absent" })),
    "INVALID_DOCUMENT",
  );
  checkError(
    () =>
      engine.execute(
        add({
          ...shape("other"),
          kind: "image",
          assetId: "missing",
          shape: undefined,
        }),
      ),
    "INVALID_JSON",
  );
  checkError(
    () => engine.execute({ type: "element.remove", id: "missing" }),
    "NOT_FOUND",
  );
  checkError(
    () =>
      engine.execute({
        type: "element.replace",
        id: "shape",
        element: shape("different"),
      }),
    "INVALID_COMMAND",
  );
  checkError(
    () =>
      engine.execute({
        type: "element.add",
        element: { ...shape("bad"), layerId: "missing" },
      }),
    "INVALID_DOCUMENT",
  );
  assert.deepEqual(engine.snapshot(), before);
  assert.equal(engine.execute({ type: "element.remove", id: "shape" }), true);
  assert.equal(engine.snapshot().document.elements.length, 0);
});

test("rejects non-JSON values and structurally invalid commands without mutation", () => {
  const engine = createCanvasEngine(doc());
  const before = engine.snapshot();
  for (const bad of [
    undefined,
    NaN,
    Infinity,
    -0,
    () => {},
    new Date(),
    new (class X {})(),
    1n,
  ])
    checkError(
      () => engine.execute({ type: "element.remove", id: "x", bad }),
      "INVALID_JSON",
    );
  const cyclic = {};
  cyclic.self = cyclic;
  checkError(() => engine.execute(cyclic), "INVALID_JSON");
  const sparse = [];
  sparse[1] = add();
  checkError(() => engine.transaction(sparse), "INVALID_JSON");
  const accessor = {
    type: "element.remove",
    get id() {
      throw Error("should not invoke");
    },
  };
  checkError(() => engine.execute(accessor), "INVALID_JSON");
  checkError(
    () => engine.execute({ type: "element.remove", id: "x", extra: true }),
    "INVALID_COMMAND",
  );
  checkError(() => engine.execute({ type: "invalid" }), "INVALID_COMMAND");
  checkError(
    () => parseCanvasCommand({ type: "element.add", element: { id: "x" } }),
    "INVALID_COMMAND",
  );
  assert.deepEqual(engine.snapshot(), before);
});

test("transactions commit once, fail atomically, reject nesting, and no-ops preserve redo", () => {
  const engine = createCanvasEngine(doc());
  assert.equal(engine.transaction([]), false);
  assert.equal(engine.undo(), false);
  assert.equal(engine.redo(), false);
  assert.equal(engine.transaction([add(), add(shape("second"))]), true);
  assert.equal(engine.snapshot().document.elements.length, 2);
  assert.equal(engine.undo(), true);
  assert.equal(engine.snapshot().document.elements.length, 0);
  assert.equal(engine.undo(), false);
  assert.equal(engine.transaction([]), false);
  assert.equal(engine.snapshot().canRedo, true);
  assert.equal(engine.redo(), true);
  const before = engine.snapshot();
  assert.throws(
    () =>
      engine.transaction([
        { type: "element.remove", id: "shape" },
        { type: "element.remove", id: "missing" },
      ]),
    (error) =>
      error instanceof CanvasError &&
      error.code === "NOT_FOUND" &&
      error.issues[0].path[0] === 1,
  );
  assert.deepEqual(engine.snapshot(), before);
  checkError(
    () => engine.transaction([[add(shape("nested"))]]),
    "INVALID_COMMAND",
  );
  assert.equal(engine.undo(), true);
  assert.equal(engine.execute(add(shape("new"))), true);
  assert.equal(engine.redo(), false);
  assert.deepEqual(
    engine.snapshot().document.elements.map((e) => e.id),
    ["new"],
  );
});

test("selection and viewport are transient, cloned, validated and pruned on document changes", () => {
  const engine = createCanvasEngine(doc());
  engine.execute(add());
  const viewport = { x: -50, y: 100, zoom: 2 };
  const selection = ["shape"];
  engine.setViewport(viewport);
  engine.setSelection(selection);
  viewport.x = 20;
  selection[0] = "wrong";
  checkError(() => engine.setSelection(["absent"]), "INVALID_TRANSIENT");
  checkError(
    () => engine.setSelection(["shape", "shape"]),
    "INVALID_TRANSIENT",
  );
  checkError(
    () => engine.setViewport({ x: 0, y: 0, zoom: 0 }),
    "INVALID_TRANSIENT",
  );
  assert.equal(engine.snapshot().viewport.x, -50);
  assert.deepEqual(engine.snapshot().selection, ["shape"]);
  engine.execute({ type: "element.remove", id: "shape" });
  assert.deepEqual(engine.snapshot().selection, []);
  engine.undo();
  assert.deepEqual(engine.snapshot().selection, []);
  assert.equal(engine.snapshot().viewport.zoom, 2);
  assert.equal("viewport" in engine.snapshot().document, false);
  assert.equal("selection" in engine.snapshot().document, false);
});

test("millimetre translation respects precision and rotated printable bounds", () => {
  const engine = createCanvasEngine(doc());
  engine.execute(
    add({
      ...shape(),
      frame: { x: 10, y: 5, width: 20, height: 10 },
      rotation: 90,
    }),
  );
  const before = engine.snapshot();
  checkError(
    () =>
      engine.execute({
        type: "element.translate",
        id: "shape",
        dx: 0,
        dy: -0.001,
      }),
    "INVALID_DOCUMENT",
  );
  checkError(
    () =>
      engine.execute({
        type: "element.translate",
        id: "shape",
        dx: 0.0001,
        dy: 0,
      }),
    "INVALID_COMMAND",
  );
  assert.deepEqual(engine.snapshot(), before);
  engine.execute({ type: "element.translate", id: "shape", dx: 0.001, dy: 0 });
  assert.equal(engine.snapshot().document.elements[0].frame.x, 10.001);
  engine.undo();
  assert.deepEqual(engine.snapshot().document, before.document);
  engine.redo();
  assert.equal(engine.snapshot().document.elements[0].frame.x, 10.001);
});

test("absolute rotation is serializable, normalized and validated atomically", () => {
  const engine = createCanvasEngine(doc());
  engine.execute(add());
  assert.deepEqual(
    parseCanvasCommand({ type: "element.rotate", id: "shape", rotation: 45 }),
    { type: "element.rotate", id: "shape", rotation: 45 },
  );
  assert.equal(
    engine.execute({ type: "element.rotate", id: "shape", rotation: 450 }),
    true,
  );
  assert.equal(engine.snapshot().document.elements[0].rotation, 90);
  engine.execute({ type: "element.rotate", id: "shape", rotation: -90 });
  assert.equal(engine.snapshot().document.elements[0].rotation, 270);
  engine.execute({ type: "element.rotate", id: "shape", rotation: 359.99 });
  assert.equal(engine.snapshot().document.elements[0].rotation, 359.99);
  engine.execute({ type: "element.rotate", id: "shape", rotation: 360 });
  assert.equal(engine.snapshot().document.elements[0].rotation, 0);
  engine.execute({ type: "element.rotate", id: "shape", rotation: 45.56 });
  assert.equal(engine.snapshot().document.elements[0].rotation, 45.56);
  const before = engine.snapshot();
  for (const rotation of [-0.001, 45.555, 0.0001])
    checkError(
      () => engine.execute({ type: "element.rotate", id: "shape", rotation }),
      "INVALID_COMMAND",
    );
  checkError(
    () =>
      engine.execute({ type: "element.rotate", id: "shape", rotation: NaN }),
    "INVALID_JSON",
  );
  checkError(
    () =>
      engine.execute({
        type: "element.rotate",
        id: "shape",
        rotation: Infinity,
      }),
    "INVALID_JSON",
  );
  checkError(
    () =>
      engine.execute({ type: "element.rotate", id: "shape", rotation: "45" }),
    "INVALID_COMMAND",
  );
  checkError(
    () =>
      engine.execute({
        type: "element.rotate",
        id: "shape",
        rotation: 45,
        extra: true,
      }),
    "INVALID_COMMAND",
  );
  checkError(
    () =>
      engine.execute({ type: "element.rotate", id: "missing", rotation: 45 }),
    "NOT_FOUND",
  );
  assert.deepEqual(engine.snapshot(), before);
  // A rotation that pushes the rotated frame out of the printable area fails
  // atomically and never touches history.
  engine.execute({
    type: "element.replace",
    id: "shape",
    element: {
      ...shape(),
      frame: { x: 0, y: 0, width: 90, height: 100 },
      rotation: 0,
    },
  });
  const tilted = engine.snapshot();
  checkError(
    () => engine.execute({ type: "element.rotate", id: "shape", rotation: 90 }),
    "INVALID_DOCUMENT",
  );
  assert.deepEqual(engine.snapshot(), tilted);
  assert.equal(engine.undo(), true);
  assert.deepEqual(engine.snapshot().document.elements[0].frame, {
    x: 10,
    y: 10,
    width: 20,
    height: 10,
  });
  assert.equal(engine.snapshot().document.elements[0].rotation, 45.56);
});

test("replaceSelection swaps a whole selection atomically without touching history", () => {
  const engine = createCanvasEngine(doc());
  engine.execute(add(shape()));
  engine.execute(add(shape("second")));
  engine.setSelection(["shape"]);
  const before = engine.snapshot();
  engine.replaceSelection(["shape", "second"]);
  assert.deepEqual(engine.snapshot().selection, ["shape", "second"]);
  assert.equal(engine.snapshot().canUndo, true);
  engine.replaceSelection([]);
  assert.deepEqual(engine.snapshot().selection, []);
  checkError(
    () => engine.replaceSelection(["second", "absent"]),
    "INVALID_TRANSIENT",
  );
  assert.deepEqual(engine.snapshot().selection, []);
  assert.deepEqual(
    engine.snapshot().document,
    before.document,
    "selection changes never enter the document",
  );
});

test("runtime transitive dependency tree is limited and emitted import is headless", () => {
  const tree = JSON.parse(
    execFileSync(
      "npm",
      [
        "ls",
        "--omit=dev",
        "--all",
        "--json",
        "--workspace",
        "@clothing-kit/canvas-core",
      ],
      { encoding: "utf8" },
    ),
  );
  const names = [];
  function walk(node) {
    for (const [name, child] of Object.entries(node.dependencies ?? {})) {
      names.push(name);
      walk(child);
    }
  }
  walk(tree);
  assert.deepEqual(
    names.sort(),
    ["@clothing-kit/canvas-core", "@clothing-kit/design-types", "zod"].sort(),
  );
  const code = readFileSync(
    new URL("../dist/index.js", import.meta.url),
    "utf8",
  );
  const imports = [...code.matchAll(/\bfrom\s+["']([^"']+)["']/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(imports, ["@clothing-kit/design-types"]);
  assert.doesNotMatch(
    code,
    /\b(?:window|document\.createElement|localStorage)\b/,
  );
});

test("all v1 element kinds can be added, replaced and removed", () => {
  const document = doc();
  document.assets.push({
    id: "asset",
    name: "Image",
    mimeType: "image/png",
    pixelWidth: 5,
    pixelHeight: 5,
  });
  const engine = createCanvasEngine(document);
  const frame = shape().frame;
  const elements = [
    {
      id: "text",
      layerId: "layer",
      kind: "text",
      frame,
      rotation: 0,
      text: "Hello",
      fontFamily: "Inter",
      fontSizeMm: 4,
      fill: "#ffffffff",
    },
    shape(),
    {
      id: "path",
      layerId: "layer",
      kind: "path",
      frame,
      rotation: 0,
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 5 },
      ],
      closed: false,
      stroke: "#000000ff",
      strokeWidthMm: 1,
    },
    {
      id: "image",
      layerId: "layer",
      kind: "image",
      frame,
      rotation: 0,
      assetId: "asset",
    },
  ];
  for (const element of elements) {
    assert.equal(engine.execute(add(element)), true);
    const replacement = { ...element, frame: { ...element.frame, x: 11 } };
    assert.equal(
      engine.execute({
        type: "element.replace",
        id: element.id,
        element: replacement,
      }),
      true,
    );
    assert.equal(
      engine
        .snapshot()
        .document.elements.find((entry) => entry.id === element.id).frame.x,
      11,
    );
    assert.equal(
      engine.execute({ type: "element.remove", id: element.id }),
      true,
    );
  }
  assert.equal(engine.snapshot().document.elements.length, 0);
});

test("net-zero and identical commands do not destroy redo", () => {
  const engine = createCanvasEngine(doc());
  engine.execute(add());
  engine.execute({ type: "element.translate", id: "shape", dx: 1, dy: 0 });
  engine.undo();
  assert.equal(
    engine.execute({ type: "element.replace", id: "shape", element: shape() }),
    false,
  );
  assert.equal(
    engine.transaction([
      add(shape("temporary")),
      { type: "element.remove", id: "temporary" },
    ]),
    false,
  );
  assert.equal(engine.snapshot().canRedo, true);
  assert.equal(engine.redo(), true);
  assert.equal(engine.snapshot().document.elements[0].frame.x, 11);
});
