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
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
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
function setup() {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const engine = createCanvasEngine(doc());
  const instances = [];
  const factory = () => {
    const instance = {
      renders: [],
      disposed: false,
      points: [],
      render(p) {
        this.renders.push(p);
      },
      hitTest(p) {
        this.points.push(p);
        return "shape";
      },
      toDocument(p) {
        return p;
      },
      toScreen(p) {
        return p;
      },
      dispose() {
        this.disposed = true;
      },
    };
    instances.push(instance);
    return instance;
  };
  const props = {
    engine,
    createRenderer: factory,
    surfaceId: "front",
    pixelsPerMm: 2,
  };
  return {
    root,
    engine,
    instances,
    container,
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
  };
}
function click(element) {
  act(() =>
    element.dispatchEvent(
      new dom.window.MouseEvent("click", { bubbles: true }),
    ),
  );
}
test("injects and cleans up adapters including replacement and StrictMode", () => {
  const s = setup();
  act(() =>
    s.root.render(
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(Editor, s.props),
      ),
    ),
  );
  assert.ok(s.instances.length >= 2);
  assert.equal(s.instances[0].disposed, true);
  assert.equal(s.instances.at(-1).renders.at(-1).surfaceId, "front");
  const old = s.instances.at(-1);
  let replacement;
  const factory = () =>
    (replacement = {
      render() {},
      hitTest() {
        return null;
      },
      toDocument(p) {
        return p;
      },
      toScreen(p) {
        return p;
      },
      dispose() {
        this.disposed = true;
      },
    });
  s.render({ createRenderer: factory });
  assert.equal(old.disposed, true);
  s.cleanup();
  assert.equal(replacement.disposed, true);
});
test("selection, keyboard commands, undo and redo go through engine without persisting view state", () => {
  const s = setup();
  const changes = [];
  s.render({ onChange: (snapshot) => changes.push(snapshot) });
  const find = (text) =>
    [...s.container.querySelectorAll("button")].find(
      (b) => b.textContent === text,
    );
  const object = find("shape");
  assert.equal(object.getAttribute("aria-pressed"), "false");
  click(object);
  assert.deepEqual(s.engine.snapshot().selection, ["shape"]);
  assert.equal(object.getAttribute("aria-pressed"), "true");
  const surface = s.container.querySelector(
    '[aria-label="Printable design surface"]',
  );
  act(() =>
    surface.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
      }),
    ),
  );
  assert.equal(s.engine.snapshot().document.elements[0].frame.x, 11);
  click(find("Undo"));
  assert.equal(s.engine.snapshot().document.elements[0].frame.x, 10);
  click(find("Redo"));
  assert.equal(s.engine.snapshot().document.elements[0].frame.x, 11);
  assert.ok(changes.length >= 4);
  assert.equal("viewport" in s.engine.snapshot().document, false);
  assert.equal("selection" in s.engine.snapshot().document, false);
  s.cleanup();
});
test("touch pointer forwarding converts client coordinates and exposes responsive accessible controls", () => {
  const s = setup();
  s.render();
  const surface = s.container.querySelector(
    '[aria-label="Printable design surface"]',
  );
  surface.getBoundingClientRect = () => ({
    left: 10,
    top: 20,
    width: 200,
    height: 200,
    right: 210,
    bottom: 220,
    x: 10,
    y: 20,
    toJSON() {},
  });
  const touch = new dom.window.MouseEvent("pointerdown", {
    bubbles: true,
    clientX: 40,
    clientY: 70,
    button: 0,
  });
  Object.defineProperty(touch, "pointerType", { value: "touch" });
  act(() => surface.dispatchEvent(touch));
  assert.deepEqual(s.instances[0].points[0], { x: 30, y: 50 });
  assert.deepEqual(s.engine.snapshot().selection, ["shape"]);
  assert.equal(surface.tabIndex, 0);
  assert.ok(s.container.querySelector('[role="toolbar"]'));
  assert.equal(
    s.container.querySelector('[role="toolbar"]').style.flexWrap,
    "wrap",
  );
  assert.equal(s.container.querySelector("button").style.minHeight, "44px");
  s.cleanup();
});
test("slots dispatch validated commands; external revisions refresh projection and errors are announced", () => {
  const s = setup();
  let controller;
  const errors = [];
  const slots = {
    toolbar: (c) => {
      controller = c;
      return React.createElement("span", null, "Custom toolbar");
    },
    panel: () => React.createElement("span", null, "Custom panel"),
    overlay: () => React.createElement("span", null, "Overlay"),
  };
  s.render({ slots, onError: (error) => errors.push(error) });
  assert.match(s.container.textContent, /Custom toolbar/);
  assert.match(s.container.textContent, /Custom panel/);
  assert.match(s.container.textContent, /Overlay/);
  act(() =>
    controller.execute({
      type: "element.translate",
      id: "shape",
      dx: 1,
      dy: 0,
    }),
  );
  assert.equal(s.engine.snapshot().document.elements[0].frame.x, 11);
  act(() =>
    controller.execute({
      type: "element.translate",
      id: "shape",
      dx: -100,
      dy: 0,
    }),
  );
  assert.ok(errors.length);
  assert.ok(s.container.querySelector('[role="alert"]'));
  assert.equal(s.engine.snapshot().document.elements[0].frame.x, 11);
  s.engine.setViewport({ x: 2, y: 3, zoom: 2 });
  s.render({ slots, revision: 1 });
  assert.equal(s.instances[0].renders.at(-1).viewport.zoom, 2);
  s.cleanup();
});
