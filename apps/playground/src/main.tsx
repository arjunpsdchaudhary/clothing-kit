import { useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  createCanvasEngine,
  type CanvasEngine,
} from "@clothing-kit/canvas-core";
import {
  type DesignDocument,
  type DesignElement,
} from "@clothing-kit/design-types";
import {
  Editor,
  type EditorController,
  type RendererFactory,
} from "@clothing-kit/editor-react";
import { KonvaRenderer } from "@clothing-kit/renderer-konva";
import Konva from "konva";
import "./style.css";

const surface = (id: string, name: string) => ({
  id,
  name,
  size: { width: 100, height: 100 },
  printableBounds: { x: 0, y: 0, width: 100, height: 100 },
  safeInsets: { top: 5, right: 5, bottom: 5, left: 5 },
  bleedInsets: { top: 0, right: 0, bottom: 0, left: 0 },
});
function sample(): DesignDocument {
  return {
    schemaVersion: 1,
    id: "sample",
    name: "Untitled study",
    surfaces: [surface("front", "Front"), surface("back", "Back")],
    layers: [
      { id: "front-layer", surfaceId: "front", name: "Front artwork" },
      { id: "back-layer", surfaceId: "back", name: "Back artwork" },
    ],
    assets: [],
    elements: [
      {
        id: "welcome",
        layerId: "front-layer",
        kind: "text",
        text: "MAKE IT\nYOURS",
        fontFamily: "Arial",
        fontSizeMm: 12,
        fill: "#252c26ff",
        frame: { x: 12, y: 20, width: 76, height: 40 },
        rotation: 0,
      },
    ],
  };
}
const createRenderer: RendererFactory = (container) => {
  const stage = new Konva.Stage({
    container,
    width: container.clientWidth,
    height: 240,
  });
  const renderer = new KonvaRenderer(stage);
  const observer = new ResizeObserver(() => {
    stage.size({ width: container.clientWidth, height: 240 });
    stage.draw();
  });
  observer.observe(container);
  return {
    render: (p) => renderer.render(p),
    hitTest: (p) => renderer.hitTest(p),
    toScreen: (p) => renderer.toScreen(p),
    toDocument: (p) => renderer.toDocument(p),
    dispose: () => {
      observer.disconnect();
      renderer.dispose();
      stage.destroy();
    },
  };
};

function Inspector({
  controller,
  element,
}: {
  controller: EditorController;
  element: DesignElement;
}) {
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const x = Number(form.get("x"));
    const y = Number(form.get("y"));
    const width = Number(form.get("width"));
    const height = Number(form.get("height"));
    const rotation = Number(form.get("rotation"));
    const base = {
      ...element,
      rotation,
      frame: { ...element.frame, x, y, width, height },
    };
    const next =
      base.kind === "text"
        ? {
            ...base,
            text: String(form.get("text") ?? ""),
            fill: `${String(form.get("fill"))}ff`,
          }
        : base.kind === "shape"
          ? { ...base, fill: `${String(form.get("fill"))}ff` }
          : base;
    controller.execute({
      type: "element.replace",
      id: element.id,
      element: next,
    });
  }
  return (
    <form className="inspector" onSubmit={save} key={JSON.stringify(element)}>
      <div className="section-heading">
        <h3>Properties</h3>
        <span className="badge">{element.kind}</span>
      </div>
      <p className="muted small">{element.id}</p>
      {element.kind === "text" && (
        <label>
          Text
          <textarea
            name="text"
            defaultValue={element.text}
            rows={3}
            maxLength={100000}
          />
        </label>
      )}
      {(element.kind === "text" || element.kind === "shape") && (
        <label>
          Fill color
          <input
            type="color"
            name="fill"
            defaultValue={element.fill.slice(0, 7)}
          />
        </label>
      )}
      <div className="coordinates">
        <label>
          X <span>mm</span>
          <input
            name="x"
            type="number"
            step="0.001"
            min="0"
            defaultValue={element.frame.x}
            required
          />
        </label>
        <label>
          Y <span>mm</span>
          <input
            name="y"
            type="number"
            step="0.001"
            min="0"
            defaultValue={element.frame.y}
            required
          />
        </label>
      </div>
      <div className="coordinates">
        <label>
          Width <span>mm</span>
          <input
            name="width"
            type="number"
            min="1"
            step="0.001"
            defaultValue={element.frame.width}
            required
          />
        </label>
        <label>
          Height <span>mm</span>
          <input
            name="height"
            type="number"
            min="1"
            step="0.001"
            defaultValue={element.frame.height}
            required
          />
        </label>
      </div>
      <label>
        Rotation <span>degrees</span>
        <input
          name="rotation"
          type="number"
          min="0"
          max="359.999"
          step="0.001"
          defaultValue={element.rotation}
          required
        />
      </label>
      <button className="secondary wide" type="submit">
        Apply changes
      </button>
      <button
        className="danger wide"
        type="button"
        onClick={() =>
          controller.execute({ type: "element.remove", id: element.id })
        }
      >
        Delete object
      </button>
    </form>
  );
}
function App() {
  const [engine, setEngine] = useState<CanvasEngine>(() =>
    createCanvasEngine(sample()),
  );
  const [surfaceId, setSurfaceId] = useState("front");
  const [revision, setRevision] = useState(0);
  function switchSurface(id: string) {
    engine.setSelection([]);
    setSurfaceId(id);
    setRevision((n) => n + 1);
  }
  function reset() {
    setEngine(createCanvasEngine(sample()));
    setSurfaceId("front");
    setRevision((n) => n + 1);
  }
  const add = (
    controller: EditorController,
    kind: "text" | "rectangle" | "ellipse",
  ) => {
    const existing = new Set([
      controller.snapshot.document.id,
      ...controller.snapshot.document.surfaces.map((x) => x.id),
      ...controller.snapshot.document.layers.map((x) => x.id),
      ...controller.snapshot.document.elements.map((x) => x.id),
      ...controller.snapshot.document.assets.map((x) => x.id),
    ]);
    let n = 1;
    while (existing.has(`object-${n}`)) n++;
    const id = `object-${n}`;
    const base = {
      id,
      layerId: `${surfaceId}-layer`,
      frame: { x: 20, y: 20, width: 50, height: 30 },
      rotation: 0,
    };
    const element: DesignElement =
      kind === "text"
        ? {
            ...base,
            kind: "text",
            text: "Your text",
            fontFamily: "Arial",
            fontSizeMm: 8,
            fill: "#252c26ff",
          }
        : { ...base, kind: "shape", shape: kind, fill: "#c8e460ff" };
    controller.execute({ type: "element.add", element });
    controller.select([id]);
  };
  return (
    <>
      <header className="topbar">
        <a className="brand" href="#main" aria-label="Clothing Kit Studio home">
          <span className="brand-mark">
            C<span>✳</span>
          </span>
          <span>
            CLOTHING KIT <small> / STUDIO</small>
          </span>
        </a>
        <div className="header-right">
          <span className="status">
            <i /> Local session
          </span>
          <button type="button" className="reset" onClick={reset}>
            ↺ <span>Reset sample</span>
          </button>
        </div>
      </header>
      <main id="main">
        <div className="intro">
          <div>
            <div className="eyebrow">
              <span>THE CREATIVE WORKSPACE</span>
              <i /> 01 / DESIGN
            </div>
            <h1>
              Make your mark<span>.</span>
            </h1>
            <p>
              A little space for big ideas. Start with a sample or make it your
              own.
            </p>
          </div>
          <div className="project-meta">
            <span>YOUR PROJECT</span>
            <strong>Untitled study</strong>
            <small>100 × 100 mm print area</small>
          </div>
        </div>
        <div className="workspace">
          <div className="workspace-head">
            <div>
              <span className="section-kicker">DESIGN CANVAS</span>
              <h2>
                Artwork studio <span>✳</span>
              </h2>
            </div>
            <div className="surface-switch" aria-label="Print surface">
              <button
                type="button"
                aria-pressed={surfaceId === "front"}
                onClick={() => switchSurface("front")}
              >
                Front
              </button>
              <button
                type="button"
                aria-pressed={surfaceId === "back"}
                onClick={() => switchSurface("back")}
              >
                Back
              </button>
            </div>
          </div>
          <Editor
            engine={engine}
            createRenderer={createRenderer}
            surfaceId={surfaceId}
            pixelsPerMm={2}
            revision={revision}
            label="Artwork editor"
            slots={{
              toolbar: (c) => (
                <>
                  <span className="toolbar-label">ADD OBJECT</span>
                  <button
                    className="tool"
                    type="button"
                    onClick={() => add(c, "text")}
                  >
                    <b>T</b> Text
                  </button>
                  <button
                    className="tool"
                    type="button"
                    onClick={() => add(c, "rectangle")}
                  >
                    <b>□</b> Rectangle
                  </button>
                  <button
                    className="tool"
                    type="button"
                    onClick={() => add(c, "ellipse")}
                  >
                    <b>○</b> Circle
                  </button>
                  <span className="toolbar-spacer" />
                  <button
                    className="tool history"
                    type="button"
                    aria-label="Undo"
                    disabled={!c.snapshot.canUndo}
                    onClick={c.undo}
                  >
                    ↶ <span>Undo</span>
                  </button>
                  <button
                    className="tool history"
                    type="button"
                    aria-label="Redo"
                    disabled={!c.snapshot.canRedo}
                    onClick={c.redo}
                  >
                    ↷ <span>Redo</span>
                  </button>
                </>
              ),
              panel: (c) => {
                const layers = c.snapshot.document.layers.filter(
                  (l) => l.surfaceId === surfaceId,
                );
                const ids = new Set(layers.map((l) => l.id));
                const objects = c.snapshot.document.elements.filter((item) =>
                  ids.has(item.layerId),
                );
                const selected = objects.find((item) =>
                  c.snapshot.selection.includes(item.id),
                );
                return (
                  <>
                    <div className="section-heading">
                      <div>
                        <span className="section-kicker">YOUR ARTWORK</span>
                        <h2>
                          Layers <span className="count">{objects.length}</span>
                        </h2>
                      </div>
                      <span className="mini-label">
                        {surfaceId.toUpperCase()}
                      </span>
                    </div>
                    {layers.map((layer) => (
                      <div key={layer.id} className="layer-name">
                        ▧ &nbsp; {layer.name}
                      </div>
                    ))}
                    {objects.length === 0 ? (
                      <div className="empty">
                        <span>✳</span>
                        <strong>A blank canvas awaits.</strong>
                        <p>Add text or a shape to get started.</p>
                      </div>
                    ) : (
                      <div className="object-list">
                        {[...objects].reverse().map((item) => (
                          <button
                            type="button"
                            key={item.id}
                            className="object"
                            aria-pressed={c.snapshot.selection.includes(
                              item.id,
                            )}
                            onClick={() => c.select([item.id])}
                          >
                            <span className="object-icon">
                              {item.kind === "text" ? "T" : "◧"}
                            </span>
                            <span>
                              <strong>
                                {item.kind === "text"
                                  ? item.text.split("\n")[0] || "Empty text"
                                  : item.kind === "shape"
                                    ? item.shape
                                    : item.kind}
                              </strong>
                              <small>{item.id}</small>
                            </span>
                            <span className="object-chevron">›</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {selected ? (
                      <Inspector controller={c} element={selected} />
                    ) : (
                      <div className="tip">
                        <strong>Make it yours</strong>
                        <p>Select an object to edit its properties.</p>
                      </div>
                    )}
                  </>
                );
              },
            }}
          />
        </div>
        <footer>
          <span>✳ &nbsp; MADE FOR MAKING</span>
          <span>DESIGN FREELY. PRINT INTENTIONALLY.</span>
        </footer>
      </main>
    </>
  );
}
const root = document.getElementById("root");
if (!root) throw new Error("Missing root element");
createRoot(root).render(<App />);
