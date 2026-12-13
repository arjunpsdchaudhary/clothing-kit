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
        frame: { x: 14, y: 12, width: 72, height: 36 },
        rotation: 0,
      },
      {
        id: "sun",
        layerId: "front-layer",
        kind: "shape",
        shape: "ellipse",
        fill: "#c8e460ff",
        frame: { x: 34, y: 52, width: 32, height: 32 },
        rotation: 0,
      },
      {
        id: "banner",
        layerId: "front-layer",
        kind: "shape",
        shape: "rectangle",
        fill: "#375f3dff",
        frame: { x: 14, y: 74, width: 72, height: 14 },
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

/** Visible list title for an object; the id is appended for disambiguation. */
function objectLabel(item: DesignElement) {
  if (item.kind === "text") return item.text.split("\n")[0] || "Empty text";
  if (item.kind === "shape") return item.shape;
  return item.kind;
}
function InspectorGroup({
  controller,
  elements,
}: {
  controller: EditorController;
  elements: DesignElement[];
}) {
  const transformable = elements.filter(
    (element) => element.kind === "text" || element.kind === "shape",
  );
  const center = transformable.length
    ? {
        x:
          Math.min(...transformable.map((item) => item.frame.x)) +
          (Math.max(
            ...transformable.map((item) => item.frame.x + item.frame.width),
          ) -
            Math.min(...transformable.map((item) => item.frame.x))) /
            2,
        y:
          Math.min(...transformable.map((item) => item.frame.y)) +
          (Math.max(
            ...transformable.map((item) => item.frame.y + item.frame.height),
          ) -
            Math.min(...transformable.map((item) => item.frame.y))) /
            2,
      }
    : { x: 50, y: 50 };
  return (
    <div className="inspector">
      <div className="section-heading">
        <h3>{elements.length} objects selected</h3>
        <span className="badge">group</span>
      </div>
      <p className="muted small">
        Drag any selected object to move the whole selection. Arrow keys move 1
        mm (Shift: 10 mm).
      </p>
      <div className="group-actions">
        <button
          className="secondary"
          type="button"
          onClick={() => {
            controller.transaction(
              transformable.map((element) => {
                const { frame, rotation } = element;
                const angle = (rotation * Math.PI) / 180;
                const next = {
                  x: center.x - frame.width / 2,
                  y: center.y - frame.height / 2,
                };
                void angle;
                return {
                  type: "element.replace" as const,
                  id: element.id,
                  element: { ...element, frame: { ...frame, ...next } },
                };
              }),
            );
          }}
        >
          Center horizontally
        </button>
        <span className="mini-label muted">
          {transformable.length} of {elements.length} movable
        </span>
        <div className="rotate-row">
          <button
            className="tool"
            type="button"
            aria-label="Rotate selection 15 degrees counter-clockwise"
            onClick={() => rotateGroup(controller, elements, -15)}
          >
            ↺ 15°
          </button>
          <button
            className="tool"
            type="button"
            aria-label="Rotate selection 15 degrees clockwise"
            onClick={() => rotateGroup(controller, elements, 15)}
          >
            ↻ 15°
          </button>
          <button
            className="danger wide"
            type="button"
            onClick={() => {
              controller.transaction(
                elements.map((element) => ({
                  type: "element.remove" as const,
                  id: element.id,
                })),
              );
            }}
          >
            Delete {elements.length} objects
          </button>
        </div>
      </div>
    </div>
  );
}
function rotateGroup(
  controller: EditorController,
  elements: DesignElement[],
  step: number,
) {
  const transformable = elements.filter(
    (element) => element.kind === "text" || element.kind === "shape",
  );
  if (!transformable.length) return;
  const left = Math.min(...transformable.map((item) => item.frame.x));
  const top = Math.min(...transformable.map((item) => item.frame.y));
  const right = Math.max(
    ...transformable.map((item) => item.frame.x + item.frame.width),
  );
  const bottom = Math.max(
    ...transformable.map((item) => item.frame.y + item.frame.height),
  );
  const centre = { x: (left + right) / 2, y: (top + bottom) / 2 };
  const angle = (step * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const round = (value: number) => Math.round(value * 1000) / 1000;
  controller.transaction(
    transformable.map((element) => {
      const cx = element.frame.x + element.frame.width / 2;
      const cy = element.frame.y + element.frame.height / 2;
      const dx = cx - centre.x;
      const dy = cy - centre.y;
      return {
        type: "element.replace" as const,
        id: element.id,
        element: {
          ...element,
          rotation: (element.rotation + step + 360) % 360,
          frame: {
            ...element.frame,
            x: round(centre.x + dx * cos - dy * sin - element.frame.width / 2),
            y: round(centre.y + dx * sin + dy * cos - element.frame.height / 2),
          },
        },
      };
    }),
  );
}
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
                const selected = objects.filter((item) =>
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
                            aria-label={`${objectLabel(item)} ${item.id}`}
                            onClick={(event) => {
                              const ids = c.snapshot.selection;
                              if (
                                event.metaKey ||
                                event.ctrlKey ||
                                event.shiftKey
                              )
                                c.select(
                                  ids.includes(item.id)
                                    ? ids.filter((id) => id !== item.id)
                                    : [...ids, item.id],
                                );
                              else c.select([item.id]);
                            }}
                          >
                            <span className="object-icon">
                              {item.kind === "text" ? "T" : "◧"}
                            </span>
                            <span>
                              <strong>{objectLabel(item)}</strong>
                              <small>{item.id}</small>
                            </span>
                            <span className="object-chevron">›</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {selected.length > 1 ? (
                      <InspectorGroup controller={c} elements={selected} />
                    ) : selected.length === 1 && selected[0] ? (
                      <Inspector controller={c} element={selected[0]} />
                    ) : (
                      <div className="tip">
                        <strong>Make it yours</strong>
                        <p>
                          Tap an object to select it. Ctrl/Cmd or Shift tap adds
                          objects, and dragging empty canvas marquee-selects a
                          group.
                        </p>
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
