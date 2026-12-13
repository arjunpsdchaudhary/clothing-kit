import React, { useCallback, useState } from "react";
import { createRoot } from "react-dom/client";
import Konva from "konva";
import { createCanvasEngine } from "@clothing-kit/canvas-core";
import { Editor, type RendererFactory } from "@clothing-kit/editor-react";
import { KonvaRenderer } from "@clothing-kit/renderer-konva";

const engine = createCanvasEngine({
  schemaVersion: 1,
  id: "design",
  name: "Browser fixture",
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
      frame: { x: 20, y: 40, width: 30, height: 30 },
      rotation: 0,
      fill: "#1c5cbdff",
    },
    {
      id: "text",
      layerId: "layer",
      kind: "text",
      text: "HELLO",
      fontFamily: "Arial",
      fontSizeMm: 8,
      frame: { x: 60, y: 20, width: 30, height: 20 },
      rotation: 0,
      fill: "#c4552dff",
    },
  ],
});

function Harness() {
  const [snapshot, setSnapshot] = useState(engine.snapshot());
  const createRenderer = useCallback<RendererFactory>((container) => {
    // Stage sizing and disposal are host responsibilities, not editor behavior.
    const stage = new Konva.Stage({
      container,
      width: container.clientWidth,
      height: 240,
    });
    const renderer = new KonvaRenderer(stage);
    const observer = new ResizeObserver(() => {
      stage.width(container.clientWidth);
      stage.height(240);
      stage.draw();
    });
    observer.observe(container);
    return {
      render: (projection) => renderer.render(projection),
      hitTest: (point) => renderer.hitTest(point),
      toScreen: (point) => renderer.toScreen(point),
      toDocument: (point) => renderer.toDocument(point),
      dispose: () => {
        observer.disconnect();
        renderer.dispose();
        stage.destroy();
      },
    };
  }, []);
  return (
    <main>
      <h1>Editor browser test</h1>
      <p>Printable surface, 100 by 100 mm.</p>
      <Editor
        engine={engine}
        createRenderer={createRenderer}
        surfaceId="front"
        pixelsPerMm={2}
        onChange={setSnapshot}
      />
      <output aria-label="Object count">
        {snapshot.document.elements.length}
      </output>
      <output aria-label="Selection">{snapshot.selection.join(",")}</output>
      <output aria-label="Object x position">
        {snapshot.document.elements[0]?.frame.x ?? "removed"}
      </output>
      <output aria-label="Object y position">
        {snapshot.document.elements[0]?.frame.y ?? "removed"}
      </output>
      <output aria-label="Object rotation">
        {snapshot.document.elements[0]?.rotation ?? "removed"}
      </output>
      <output aria-label="Viewport zoom">{snapshot.viewport.zoom}</output>
    </main>
  );
}
const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
createRoot(root).render(<Harness />);
