import {
  moveElement,
  resizeElement,
  type ResizableElement,
} from "./geometry.js";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type PointerEvent,
  type KeyboardEvent,
} from "react";
import {
  type CanvasCommand,
  type CanvasEngine,
  type EditorSnapshot,
  type Viewport,
} from "@clothing-kit/canvas-core";
import {
  projectDesign,
  type Point,
  type RendererAdapter,
} from "@clothing-kit/renderer-contracts";

/** Called once per mount. The editor owns and disposes the returned adapter. */
export type RendererFactory = (container: HTMLDivElement) => RendererAdapter;
export interface EditorController {
  snapshot: EditorSnapshot;
  execute(command: CanvasCommand): void;
  select(ids: string[]): void;
  setViewport(viewport: Viewport): void;
  undo(): void;
  redo(): void;
  toDocument(screen: Point): Point | null;
  toScreen(mm: Point): Point | null;
}
export interface EditorSlots {
  toolbar?: (controller: EditorController) => ReactNode;
  panel?: (controller: EditorController) => ReactNode;
  overlay?: (controller: EditorController) => ReactNode;
}
export interface EditorProps {
  engine: CanvasEngine;
  createRenderer: RendererFactory;
  surfaceId: string;
  pixelsPerMm: number;
  /** Increment when the host changes the engine outside this component. */
  revision?: number;
  slots?: EditorSlots;
  onChange?: (snapshot: EditorSnapshot) => void;
  onError?: (error: unknown) => void;
  label?: string;
}

const button: CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  padding: "0.5rem 0.75rem",
};
const row: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: 8,
  alignItems: "center",
};

/** Host retains engine ownership; the renderer instance belongs to this mount. */
export function Editor({
  engine,
  createRenderer,
  surfaceId,
  pixelsPerMm,
  revision,
  slots,
  onChange,
  onError,
  label = "Design editor",
}: EditorProps) {
  const instructionsId = useId();
  const mount = useRef<HTMLDivElement>(null);
  const adapter = useRef<RendererAdapter | null>(null);
  const ready = useRef(false);
  const [tick, setTick] = useState(0);
  const gesture = useRef<{
    pointerId: number;
    mode: "move" | "resize";
    start: Point;
    client: Point;
    element: ResizableElement;
    document: string;
    surfaceId: string;
    viewport: string;
    engine: CanvasEngine;
    pixelsPerMm: number;
  } | null>(null);
  const [preview, setPreview] = useState<ResizableElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef(onError);
  errorRef.current = onError;
  const snapshot = engine.snapshot();
  function fail(reason: unknown) {
    setError(reason instanceof Error ? reason.message : String(reason));
    errorRef.current?.(reason);
  }
  function change(action: () => void) {
    try {
      action();
      setError(null);
      setTick((n) => n + 1);
      onChange?.(engine.snapshot());
    } catch (reason) {
      fail(reason);
    }
  }
  const controller: EditorController = {
    snapshot,
    execute: (command) =>
      change(() => {
        engine.execute(command);
      }),
    select: (ids) => change(() => engine.setSelection(ids)),
    setViewport: (viewport) => change(() => engine.setViewport(viewport)),
    undo: () =>
      change(() => {
        engine.undo();
      }),
    redo: () =>
      change(() => {
        engine.redo();
      }),
    toDocument: (point) =>
      ready.current ? (adapter.current?.toDocument(point) ?? null) : null,
    toScreen: (point) =>
      ready.current ? (adapter.current?.toScreen(point) ?? null) : null,
  };
  useEffect(() => {
    if (!mount.current) return;
    let instance: RendererAdapter;
    try {
      instance = createRenderer(mount.current);
      adapter.current = instance;
      setTick((n) => n + 1);
    } catch (reason) {
      fail(reason);
      return;
    }
    return () => {
      ready.current = false;
      gesture.current = null;
      adapter.current = null;
      instance.dispose();
    };
  }, [createRenderer]);
  useEffect(() => {
    if (!adapter.current) return;
    ready.current = false;
    try {
      const current = engine.snapshot();
      const projection = projectDesign(current.document, {
        surfaceId,
        pixelsPerMm,
        viewport: current.viewport,
        selection: current.selection,
      });
      // Project the validated canonical document first. Only the renderer's
      // detached projection is modified; out-of-bounds previews are clipped by
      // the renderer and still must pass the engine's validation on release.
      const active = gesture.current;
      if (
        preview &&
        active &&
        active.engine === engine &&
        active.surfaceId === surfaceId &&
        active.pixelsPerMm === pixelsPerMm &&
        active.document === JSON.stringify(current.document) &&
        active.viewport === JSON.stringify(current.viewport) &&
        current.selection.length === 1 &&
        current.selection[0] === preview.id
      ) {
        const object = projection.objects.find(
          (item) => item.id === preview.id,
        );
        if (object) {
          object.frame = { ...preview.frame };
          object.primitives = object.primitives.map((primitive) =>
            primitive.kind === "rectangle" ||
            primitive.kind === "ellipse" ||
            primitive.kind === "text"
              ? {
                  ...primitive,
                  bounds: {
                    ...primitive.bounds,
                    width: preview.frame.width,
                    height: preview.frame.height,
                  },
                }
              : primitive,
          );
        }
      }
      adapter.current.render(projection);
      ready.current = true;
    } catch (reason) {
      fail(reason);
    }
  }, [engine, createRenderer, surfaceId, pixelsPerMm, revision, tick, preview]);
  useEffect(() => {
    gesture.current = null;
    setPreview(null);
  }, [engine, surfaceId, pixelsPerMm, revision, createRenderer]);
  useEffect(() => {
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && gesture.current) {
        gesture.current = null;
        setPreview(null);
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  function localPoint(event: PointerEvent): Point {
    const rect = mount.current?.getBoundingClientRect();
    if (!rect || !adapter.current || !ready.current)
      throw new Error("Renderer is not ready");
    return adapter.current.toDocument({
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  }
  function begin(
    event: PointerEvent,
    element: ResizableElement,
    mode: "move" | "resize",
  ) {
    const current = engine.snapshot();
    gesture.current = {
      pointerId: event.pointerId,
      mode,
      start: localPoint(event),
      client: { x: event.clientX, y: event.clientY },
      element,
      document: JSON.stringify(current.document),
      viewport: JSON.stringify(current.viewport),
      surfaceId,
      engine,
      pixelsPerMm,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }
  function pointer(event: PointerEvent<HTMLDivElement>) {
    if (
      event.button !== 0 ||
      event.isPrimary === false ||
      gesture.current ||
      !adapter.current ||
      !ready.current
    )
      return;
    const rect = event.currentTarget.getBoundingClientRect();
    try {
      const point = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      const id = adapter.current.hitTest(point);
      controller.select(id ? [id] : []);
      const element = engine
        .snapshot()
        .document.elements.find((item) => item.id === id);
      if (element && (element.kind === "text" || element.kind === "shape"))
        begin(event, element, "move");
      event.currentTarget.focus();
    } catch (reason) {
      fail(reason);
    }
  }
  function cancel() {
    gesture.current = null;
    setPreview(null);
  }
  function updateGesture(event: PointerEvent, commit: boolean) {
    const active = gesture.current;
    if (!active || event.pointerId !== active.pointerId) return;
    const current = engine.snapshot();
    if (
      active.surfaceId !== surfaceId ||
      active.engine !== engine ||
      active.pixelsPerMm !== pixelsPerMm ||
      current.selection.length !== 1 ||
      current.selection[0] !== active.element.id ||
      active.document !== JSON.stringify(current.document) ||
      active.viewport !== JSON.stringify(current.viewport)
    ) {
      cancel();
      return;
    }
    try {
      const point = localPoint(event);
      const delta = {
        x: point.x - active.start.x,
        y: point.y - active.start.y,
      };
      const moved =
        Math.hypot(
          event.clientX - active.client.x,
          event.clientY - active.client.y,
        ) >= 3;
      const next =
        active.mode === "move"
          ? moveElement(active.element, delta)
          : resizeElement(active.element, delta);
      if (commit) {
        cancel();
        if (
          moved &&
          JSON.stringify(next.frame) !== JSON.stringify(active.element.frame)
        )
          controller.execute({
            type: "element.replace",
            id: next.id,
            element: next,
          });
      } else setPreview(moved ? next : null);
    } catch (reason) {
      cancel();
      fail(reason);
    }
  }
  function key(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      cancel();
      return;
    }
    const id = snapshot.selection[0];
    if (!id || snapshot.selection.length !== 1) return;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const move = delta[event.key];
    if (move) {
      event.preventDefault();
      controller.execute({
        type: "element.translate",
        id,
        dx: move[0],
        dy: move[1],
      });
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      controller.execute({ type: "element.remove", id });
    }
  }
  const layers = new Set(
    snapshot.document.layers
      .filter((layer) => layer.surfaceId === surfaceId)
      .map((layer) => layer.id),
  );
  const objects = snapshot.document.elements.filter((element) =>
    layers.has(element.layerId),
  );
  const selected =
    snapshot.selection.length === 1
      ? objects.find(
          (object) =>
            object.id === snapshot.selection[0] &&
            (object.kind === "text" || object.kind === "shape"),
        )
      : undefined;
  const shown = preview && preview.id === selected?.id ? preview : selected;
  const topLeft =
    shown && ready.current
      ? adapter.current?.toScreen({ x: shown.frame.x, y: shown.frame.y })
      : undefined;
  const bottomRight =
    shown && ready.current
      ? adapter.current?.toScreen({
          x: shown.frame.x + shown.frame.width,
          y: shown.frame.y + shown.frame.height,
        })
      : undefined;
  return (
    <section
      aria-label={label}
      style={{ display: "grid", gap: 12, minWidth: 0, width: "100%" }}
    >
      <div role="toolbar" aria-label="Editor actions" style={row}>
        {slots?.toolbar ? (
          slots.toolbar(controller)
        ) : (
          <>
            <button
              type="button"
              style={button}
              disabled={!snapshot.canUndo}
              onClick={controller.undo}
            >
              Undo
            </button>
            <button
              type="button"
              style={button}
              disabled={!snapshot.canRedo}
              onClick={controller.redo}
            >
              Redo
            </button>
            <button
              type="button"
              style={button}
              disabled={snapshot.selection.length !== 1}
              onClick={() => {
                const id = snapshot.selection[0];
                if (id) controller.execute({ type: "element.remove", id });
              }}
            >
              Delete selected
            </button>
          </>
        )}
      </div>
      {error && <div role="alert">{error}</div>}
      <div
        style={{
          position: "relative",
          minWidth: 0,
          width: "100%",
          overflow: "auto",
        }}
        onPointerMove={(event) => updateGesture(event, false)}
        onPointerUp={(event) => updateGesture(event, true)}
        onPointerCancel={(event) => {
          if (gesture.current?.pointerId === event.pointerId) cancel();
        }}
        onLostPointerCapture={(event) => {
          if (gesture.current?.pointerId === event.pointerId) cancel();
        }}
      >
        <div
          ref={mount}
          role="application"
          aria-label="Printable design surface"
          aria-describedby={instructionsId}
          tabIndex={0}
          onPointerDown={pointer}
          onKeyDown={key}
          style={{
            minHeight: 240,
            width: "100%",
            touchAction: "none",
            outlineOffset: -2,
          }}
        />
        {shown &&
          topLeft &&
          bottomRight &&
          (shown.kind === "text" || shown.kind === "shape") && (
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                pointerEvents: "none",
                left: topLeft.x,
                top: topLeft.y,
                width: bottomRight.x - topLeft.x,
                height: bottomRight.y - topLeft.y,
                border: "2px solid #174f9c",
                transform: `rotate(${shown.rotation}deg)`,
                transformOrigin: "center",
              }}
            />
          )}
        {shown &&
          topLeft &&
          bottomRight &&
          (shown.kind === "text" || shown.kind === "shape") &&
          (() => {
            const angle = (shown.rotation * Math.PI) / 180;
            const width = bottomRight.x - topLeft.x;
            const height = bottomRight.y - topLeft.y;
            const x =
              topLeft.x +
              width / 2 +
              (Math.cos(angle) * width) / 2 -
              (Math.sin(angle) * height) / 2;
            const y =
              topLeft.y +
              height / 2 +
              (Math.sin(angle) * width) / 2 +
              (Math.cos(angle) * height) / 2;
            return (
              <button
                type="button"
                aria-label="Resize selected object"
                title="Resize selected object"
                style={{
                  position: "absolute",
                  left: x - 22,
                  top: y - 22,
                  width: 44,
                  height: 44,
                  padding: 0,
                  border: 0,
                  background: "transparent",
                  touchAction: "none",
                  cursor: "nwse-resize",
                  display: "grid",
                  placeItems: "center",
                }}
                onPointerDown={(event) => {
                  if (
                    event.button !== 0 ||
                    event.isPrimary === false ||
                    gesture.current
                  )
                    return;
                  event.stopPropagation();
                  try {
                    begin(event, shown, "resize");
                  } catch (reason) {
                    fail(reason);
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    cancel();
                    return;
                  }
                  const delta: Record<string, Point> = {
                    ArrowRight: { x: 1, y: 0 },
                    ArrowLeft: { x: -1, y: 0 },
                    ArrowDown: { x: 0, y: 1 },
                    ArrowUp: { x: 0, y: -1 },
                  };
                  const d = delta[event.key];
                  if (d) {
                    event.preventDefault();
                    const a = (shown.rotation * Math.PI) / 180;
                    const next = resizeElement(shown, {
                      x: d.x * Math.cos(a) - d.y * Math.sin(a),
                      y: d.x * Math.sin(a) + d.y * Math.cos(a),
                    });
                    if (
                      JSON.stringify(next.frame) !== JSON.stringify(shown.frame)
                    )
                      controller.execute({
                        type: "element.replace",
                        id: shown.id,
                        element: next,
                      });
                  }
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 12,
                    height: 12,
                    background: "#fff",
                    border: "2px solid #174f9c",
                    borderRadius: 2,
                  }}
                />
              </button>
            );
          })()}
        {slots?.overlay?.(controller)}
      </div>
      <p id={instructionsId}>
        Select an object from the list or tap the surface. Use arrow keys on the
        surface to move one millimetre, or Delete to remove. Drag to move; use
        the resize handle or its arrow keys to resize.
      </p>
      <section aria-label="Objects">
        {slots?.panel ? (
          slots.panel(controller)
        ) : (
          <>
            <h2>Objects</h2>
            <div style={row}>
              {objects.map((object) => (
                <button
                  style={{
                    ...button,
                    ...(snapshot.selection.includes(object.id)
                      ? {
                          background: "#174f9c",
                          color: "#ffffff",
                          fontWeight: 700,
                        }
                      : {}),
                  }}
                  type="button"
                  key={object.id}
                  aria-pressed={snapshot.selection.includes(object.id)}
                  onClick={() => controller.select([object.id])}
                >
                  {object.id}
                </button>
              ))}
            </div>
          </>
        )}
      </section>
    </section>
  );
}
