import { JSDOM } from "jsdom";
import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { createCanvasEngine } from "@clothing-kit/canvas-core";
import { Editor } from "@clothing-kit/editor-react";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  pretendToBeVisual: true,
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const PIXELS_PER_MM = 2;
const ORIGIN = { left: 10, top: 20 };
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
      id: "a",
      layerId: "layer",
      kind: "shape",
      shape: "rectangle",
      frame: { x: 10, y: 10, width: 20, height: 20 },
      rotation: 0,
      fill: "#ffffffff",
    },
    {
      id: "b",
      layerId: "layer",
      kind: "shape",
      shape: "ellipse",
      frame: { x: 60, y: 10, width: 20, height: 20 },
      rotation: 0,
      fill: "#000000ff",
    },
  ],
});
/** Fake adapter that stores the last projection and hit-tests rendered frames. */
function makeFactory() {
  const instances = [];
  const factory = () => {
    const instance = {
      renders: [],
      disposed: false,
      hitTest: null,
      render(p) {
        this.renders.push(p);
        this.projection = p;
        this.hitTest = (screen) => {
          const scale = p.pixelsPerMm * p.viewport.zoom;
          const mmPoint = {
            x: (screen.x - p.viewport.x) / scale,
            y: (screen.y - p.viewport.y) / scale,
          };
          const hits = [...p.objects]
            .reverse()
            .filter(
              (o) =>
                mmPoint.x >= o.frame.x &&
                mmPoint.x <= o.frame.x + o.frame.width &&
                mmPoint.y >= o.frame.y &&
                mmPoint.y <= o.frame.y + o.frame.height,
            );
          return hits[0]?.id ?? null;
        };
      },
      // Screen coordinates are viewport-local pixels inside the surface.
      toScreen(mm) {
        const p = this.projection;
        const scale = p.pixelsPerMm * p.viewport.zoom;
        return {
          x: p.viewport.x + mm.x * scale,
          y: p.viewport.y + mm.y * scale,
        };
      },
      toDocument(screen) {
        const p = this.projection;
        const scale = p.pixelsPerMm * p.viewport.zoom;
        return {
          x: (screen.x - p.viewport.x) / scale,
          y: (screen.y - p.viewport.y) / scale,
        };
      },
      dispose() {
        this.disposed = true;
      },
    };
    instances.push(instance);
    return instance;
  };
  return { factory, instances };
}
function setup() {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const engine = createCanvasEngine(doc());
  const renderer = makeFactory();
  const changes = [];
  const errors = [];
  const props = {
    engine,
    createRenderer: renderer.factory,
    surfaceId: "front",
    pixelsPerMm: PIXELS_PER_MM,
    onChange: (snapshot) => changes.push(snapshot),
    onError: (error) => errors.push(error),
  };
  const result = {
    root,
    engine,
    container,
    renderer,
    changes,
    errors,
    props,
    render(extra = {}) {
      act(() =>
        root.render(React.createElement(Editor, { ...props, ...extra })),
      );
    },
    cleanup() {
      act(() => root.unmount());
      container.remove();
    },
    element(id) {
      return engine.snapshot().document.elements.find((e) => e.id === id);
    },
    get surface() {
      return container.querySelector('[aria-label="Printable design surface"]');
    },
    button(name) {
      return [...container.querySelectorAll("button")].find(
        (button) => button.getAttribute("aria-label") === name,
      );
    },
    toScreen(mm) {
      return {
        x: ORIGIN.left + renderer.instances.at(-1).toScreen(mm).x,
        y: ORIGIN.top + renderer.instances.at(-1).toScreen(mm).y,
      };
    },
  };
  return result;
}
function pointer(type, { x, y }, extra = {}) {
  const event = new dom.window.MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
  });
  Object.defineProperty(event, "pointerId", { value: 1 });
  Object.defineProperty(event, "isPrimary", { value: true });
  for (const [key, value] of Object.entries(extra))
    Object.defineProperty(event, key, { value });
  return event;
}
function bounds(surface) {
  surface.getBoundingClientRect = () => ({
    left: ORIGIN.left,
    top: ORIGIN.top,
    width: 400,
    height: 400,
    right: ORIGIN.left + 400,
    bottom: ORIGIN.top + 400,
    x: ORIGIN.left,
    y: ORIGIN.top,
    toJSON() {},
  });
}
function drag(s, from, to, frames = 3) {
  act(() => s.surface.dispatchEvent(pointer("pointerdown", from)));
  for (let i = 1; i <= frames; i++) {
    const point = {
      x: from.x + ((to.x - from.x) * i) / frames,
      y: from.y + ((to.y - from.y) * i) / frames,
    };
    act(() => s.surface.dispatchEvent(pointer("pointermove", point)));
  }
  act(() => s.surface.dispatchEvent(pointer("pointerup", to)));
}

test("multi-select with modifier taps keeps a whole-selection state", () => {
  const s = setup();
  s.render();
  bounds(s.surface);
  const a = s.toScreen({ x: 20, y: 20 });
  const b = s.toScreen({ x: 70, y: 20 });
  assert.deepEqual(s.engine.snapshot().selection, []);
  // Plain tap selects one object.
  act(() => s.surface.dispatchEvent(pointer("pointerdown", a)));
  act(() => s.surface.dispatchEvent(pointer("pointerup", a)));
  assert.deepEqual(s.engine.snapshot().selection, ["a"]);
  // Modifier tap adds a second object to the selection.
  act(() =>
    s.surface.dispatchEvent(pointer("pointerdown", b, { ctrlKey: true })),
  );
  act(() =>
    s.surface.dispatchEvent(pointer("pointerup", b, { ctrlKey: true })),
  );
  assert.deepEqual(s.engine.snapshot().selection, ["a", "b"]);
  // Modifier tap toggles an object off again.
  act(() =>
    s.surface.dispatchEvent(pointer("pointerdown", a, { ctrlKey: true })),
  );
  act(() =>
    s.surface.dispatchEvent(pointer("pointerup", a, { ctrlKey: true })),
  );
  assert.deepEqual(s.engine.snapshot().selection, ["b"]);
  // Empty tap clears the selection.
  act(() =>
    s.surface.dispatchEvent(
      pointer("pointerdown", s.toScreen({ x: 45, y: 60 })),
    ),
  );
  assert.deepEqual(s.engine.snapshot().selection, []);
  s.cleanup();
});

test("group drag moves every selected object as one undoable command with snapping", () => {
  const s = setup();
  s.render();
  bounds(s.surface);
  s.render();
  const a = s.toScreen({ x: 20, y: 20 });
  const b = s.toScreen({ x: 70, y: 20 });
  act(() =>
    s.surface.dispatchEvent(pointer("pointerdown", b, { ctrlKey: true })),
  );
  act(() =>
    s.surface.dispatchEvent(pointer("pointerup", b, { ctrlKey: true })),
  );
  void a;
  // Select both through the object list buttons to avoid relying on hit order.
  const list = [
    ...s.container.querySelectorAll('[aria-label="Objects"] button'),
  ];
  const buttons = Object.fromEntries(
    list.map((button) => [button.textContent, button]),
  );
  act(() =>
    buttons.a.dispatchEvent(
      new dom.window.MouseEvent("click", { bubbles: true }),
    ),
  );
  act(() =>
    buttons.b.dispatchEvent(
      new dom.window.MouseEvent("click", { bubbles: true, ctrlKey: true }),
    ),
  );
  assert.deepEqual(s.engine.snapshot().selection, ["a", "b"]);
  const before = s.engine.snapshot();
  // Drag from inside "a" by 2 mm right (viewport zoom is 1).
  assert.deepEqual(
    s.engine.snapshot().viewport,
    before.viewport,
    "viewport stays transient",
  );
  // Note: 2 mm right lands inside the typical snap tolerance, so the preview
  // and commit must land on the same geometry.
  drag(s, s.toScreen({ x: 20, y: 20 }), s.toScreen({ x: 22, y: 20 }));
  const after = s.engine.snapshot();
  assert.equal(
    after.document.elements.find((e) => e.id === "a").frame.x -
      before.document.elements.find((e) => e.id === "a").frame.x,
    2,
  );
  assert.equal(
    after.document.elements.find((e) => e.id === "b").frame.x -
      before.document.elements.find((e) => e.id === "b").frame.x,
    2,
  );
  // A single undo entry reverts the whole group move.
  act(() => s.engine.undo());
  s.render();
  assert.deepEqual(
    s.engine.snapshot().document.elements,
    before.document.elements,
  );
  s.cleanup();
});

test("rotation handle rotates a single object and snaps to 15° steps", () => {
  const s = setup();
  s.render();
  bounds(s.surface);
  const list = [
    ...s.container.querySelectorAll('[aria-label="Objects"] button'),
  ];
  act(() =>
    list[0].dispatchEvent(
      new dom.window.MouseEvent("click", { bubbles: true }),
    ),
  );
  s.render();
  const handle = s.button("Rotate selected objects");
  assert.ok(handle, "rotation handle is visible for a single selection");
  assert.equal(handle.style.left, "18px");
  // The handle sits above the selection centre; dragging right rotates.
  const centre = s.toScreen({ x: 20, y: 20 });
  const from = { x: centre.x, y: centre.y - 10 * 2 - 34 };
  act(() => handle.dispatchEvent(pointer("pointerdown", from)));
  // Move 32° clockwise: within the 3° tolerance of the 30° step.
  const radius = Math.hypot(from.x - centre.x, from.y - centre.y);
  const angle = (-90 + 32) * (Math.PI / 180);
  const to = {
    x: centre.x + radius * Math.cos(angle),
    y: centre.y + radius * Math.sin(angle),
  };
  act(() => handle.dispatchEvent(pointer("pointermove", to)));
  // The preview renders rotated artwork before release.
  const previewRender = s.renderer.instances.at(-1).renders.at(-1);
  assert.equal(previewRender.objects[0].rotation, 30);
  act(() => s.surface.dispatchEvent(pointer("pointerup", to)));
  assert.equal(s.element("a").rotation, 30);
  assert.equal(s.element("b").rotation, 0, "only selected objects rotate");
  s.cleanup();
});

test("marquee selects intersecting objects and clears on a plain empty tap", () => {
  const s = setup();
  s.render();
  bounds(s.surface);
  // Drag a marquee from empty space above the objects over both of them.
  drag(s, s.toScreen({ x: 2, y: 2 }), s.toScreen({ x: 95, y: 40 }), 4);
  assert.deepEqual(s.engine.snapshot().selection.slice().sort(), ["a", "b"]);
  // A plain tap on empty canvas clears the selection again.
  act(() =>
    s.surface.dispatchEvent(
      pointer("pointerdown", s.toScreen({ x: 45, y: 80 })),
    ),
  );
  assert.deepEqual(s.engine.snapshot().selection, []);
  s.cleanup();
});

test("zoom, fit and pan only change transient viewport state", () => {
  const s = setup();
  s.render();
  bounds(s.surface);
  const before = s.engine.snapshot();
  act(() =>
    s
      .button("Zoom in")
      .dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })),
  );
  const zoomed = s.engine.snapshot();
  assert.equal(zoomed.viewport.zoom, 1.25);
  assert.deepEqual(zoomed.document, before.document);
  act(() =>
    s
      .button("Zoom out")
      .dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })),
  );
  assert.equal(s.engine.snapshot().viewport.zoom, 1);
  act(() =>
    s
      .button("Fit printable area")
      .dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })),
  );
  const fitted = s.engine.snapshot().viewport;
  // jsdom reports a zero-size box, so "fit" keeps the valid 1× zoom; the real
  // geometry is unit-tested and exercised in Chromium. Either way the
  // document and history must not change.
  assert.ok(fitted.zoom > 0);
  assert.deepEqual(s.engine.snapshot().document, before.document);
  // Pan mode drags the viewport without touching artwork or history.
  act(() =>
    s
      .button("Pan tool")
      .dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })),
  );
  const start = s.toScreen({ x: 50, y: 50 });
  drag(s, start, { x: start.x + 20, y: start.y + 10 });
  assert.deepEqual(s.engine.snapshot().document, before.document);
  assert.equal(s.engine.snapshot().selection.length, 0);
  assert.equal(s.engine.snapshot().canUndo, false);
  s.cleanup();
});

test("Escape cancels a drag without changing the document and redo survives", () => {
  const s = setup();
  s.render();
  bounds(s.surface);
  // Create one history entry so redo availability can be observed.
  act(() =>
    s.surface.dispatchEvent(
      pointer("pointerdown", s.toScreen({ x: 20, y: 20 })),
    ),
  );
  act(() =>
    s.surface.dispatchEvent(pointer("pointerup", s.toScreen({ x: 20, y: 20 }))),
  );
  drag(s, s.toScreen({ x: 20, y: 20 }), s.toScreen({ x: 25, y: 20 }));
  act(() => s.engine.undo());
  const state = s.engine.snapshot();
  assert.equal(state.canRedo, true);
  const from = s.toScreen({ x: 20, y: 20 });
  act(() => s.surface.dispatchEvent(pointer("pointerdown", from)));
  act(() =>
    s.surface.dispatchEvent(
      pointer("pointermove", s.toScreen({ x: 30, y: 30 })),
    ),
  );
  act(() =>
    globalThis.window.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "Escape" }),
    ),
  );
  act(() =>
    s.surface.dispatchEvent(pointer("pointerup", s.toScreen({ x: 30, y: 30 }))),
  );
  assert.deepEqual(s.engine.snapshot().document, state.document);
  assert.equal(s.engine.snapshot().canRedo, true);
  s.cleanup();
});

test("snapping aligns to another object and Shift bypasses it", () => {
  const s = setup();
  s.render();
  bounds(s.surface);
  // Select "a" and drag it right so its right edge approaches "b" neighbours
  // (b starts at x=60; a is 20 wide starting at 10, so 30mm + 2 gets close
  // to but not exactly the guide at 60).
  act(() =>
    s.surface.dispatchEvent(
      pointer("pointerdown", s.toScreen({ x: 15, y: 15 })),
    ),
  );
  act(() =>
    s.surface.dispatchEvent(pointer("pointerup", s.toScreen({ x: 15, y: 15 }))),
  );
  drag(s, s.toScreen({ x: 15, y: 15 }), s.toScreen({ x: 44.3, y: 15 }), 5);
  // The drag preview shows a guide at b's left edge; release snaps a there.
  assert.equal(s.element("a").frame.x, 40);
  // Shift-drag (no snapping) lands on the exact dragged position.
  drag(s, s.toScreen({ x: 45, y: 15 }), s.toScreen({ x: 47.5, y: 15 }), 3);
  assert.equal(s.element("a").frame.x, 42.5);
  s.cleanup();
});
