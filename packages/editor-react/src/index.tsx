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
    } catch (reason) {
      fail(reason);
      return;
    }
    return () => {
      ready.current = false;
      adapter.current = null;
      instance.dispose();
    };
  }, [createRenderer]);
  useEffect(() => {
    if (!adapter.current) return;
    ready.current = false;
    try {
      const current = engine.snapshot();
      adapter.current.render(
        projectDesign(current.document, {
          surfaceId,
          pixelsPerMm,
          viewport: current.viewport,
          selection: current.selection,
        }),
      );
      ready.current = true;
    } catch (reason) {
      fail(reason);
    }
  }, [engine, createRenderer, surfaceId, pixelsPerMm, revision, tick]);
  function pointer(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !adapter.current || !ready.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    try {
      const point = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      const id = adapter.current.hitTest(point);
      controller.select(id ? [id] : []);
      event.currentTarget.focus();
    } catch (reason) {
      fail(reason);
    }
  }
  function key(event: KeyboardEvent<HTMLDivElement>) {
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
            touchAction: "manipulation",
            outlineOffset: -2,
          }}
        />
        {slots?.overlay?.(controller)}
      </div>
      <p id={instructionsId}>
        Select an object from the list or tap the surface. Use arrow keys on the
        surface to move one millimetre, or Delete to remove.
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
