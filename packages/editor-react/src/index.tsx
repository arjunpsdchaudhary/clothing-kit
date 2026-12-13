import {
  angleDelta,
  angleFromCentre,
  fitViewport,
  frameBetween,
  frameCentre,
  intersects,
  mm,
  moveElement,
  resizeElement,
  rotatedBounds,
  rotateElements,
  rotatePoint,
  selectionBounds,
  snapAngle,
  snapMove,
  snapTargetsFor,
  zoomAt,
  ZOOM_LIMITS,
  ROTATION_HANDLE_OFFSET_PX,
  type Frame,
  type ResizableElement,
} from "./geometry.js";
import {
  useCallback,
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
  serializeDesignDocument,
  type DesignElement,
} from "@clothing-kit/design-types";
import {
  type CanvasCommand,
  type CanvasEngine,
  type EditorSnapshot,
  type Viewport,
} from "@clothing-kit/canvas-core";
import {
  projectDesign,
  type Point,
  type Primitive,
  type RenderObject,
  type RenderProjection,
  type RendererAdapter,
} from "@clothing-kit/renderer-contracts";

/** Called once per mount. The editor owns and disposes the returned adapter. */
export type RendererFactory = (container: HTMLDivElement) => RendererAdapter;
export interface EditorController {
  snapshot: EditorSnapshot;
  execute(command: CanvasCommand): void;
  transaction(commands: CanvasCommand[]): void;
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
/** 44px touch target centred on a visual handle dot. */
const handleTarget: CSSProperties = {
  position: "absolute",
  width: 44,
  height: 44,
  padding: 0,
  border: 0,
  background: "transparent",
  touchAction: "none",
  display: "grid",
  placeItems: "center",
};
const handleDot: CSSProperties = {
  width: 12,
  height: 12,
  background: "#ffffff",
  border: "2px solid #174f9c",
  borderRadius: 2,
  pointerEvents: "none",
};
/** 3 CSS pixels distinguish a tap from a drag. */
const DRAG_THRESHOLD_PX = 3;

type GestureMode = "move" | "resize" | "rotate" | "marquee" | "pan";
interface Gesture {
  pointerId: number;
  mode: GestureMode;
  /** Document point where the gesture started. */
  start: Point;
  /** Surface-local screen point where the gesture started. */
  startScreen: Point;
  client: Point;
  /** Selection, document and viewport captured when the gesture began. */
  elements: ResizableElement[];
  bounds: Frame | null;
  startAngle: number;
  startViewport: Viewport;
  /** Selection when a marquee began; also the additive-selection base. */
  selection: string[];
  additive: boolean;
  engine: CanvasEngine;
  document: string;
  viewport: string;
  surfaceId: string;
  pixelsPerMm: number;
}
interface Preview {
  elements: Map<string, DesignElement>;
  guides: { x: number | null; y: number | null } | null;
  marquee: Frame | null;
}
const EMPTY_PREVIEW: Preview = {
  elements: new Map(),
  guides: null,
  marquee: null,
};
interface Pinch {
  distance: number;
  midpoint: Point;
  zoom: number;
  viewport: Viewport;
}
interface SurfaceSize {
  width: number;
  height: number;
}
const EMPTY_SIZE: SurfaceSize = { width: 0, height: 0 };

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
  const projection = useRef<RenderProjection | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const pinch = useRef<Pinch | null>(null);
  const space = useRef(false);
  const [tick, setTick] = useState(0);
  const [preview, setPreview] = useState<Preview>(EMPTY_PREVIEW);
  const [error, setError] = useState<string | null>(null);
  const [snapping, setSnapping] = useState(true);
  const [panMode, setPanMode] = useState(false);
  const [size, setSize] = useState<SurfaceSize>(EMPTY_SIZE);
  const [renderReady, setRenderReady] = useState(false);
  const renderedOnce = useRef(false);
  const snappingRef = useRef(snapping);
  snappingRef.current = snapping;
  const panModeRef = useRef(panMode);
  panModeRef.current = panMode;
  const errorRef = useRef(onError);
  errorRef.current = onError;

  const snapshot = engine.snapshot();
  const surface = snapshot.document.surfaces.find(
    (item) => item.id === surfaceId,
  );
  const objects = surfaceObjects(snapshot, surfaceId);
  const byId = new Map(objects.map((element) => [element.id, element]));
  const selectedElements = snapshot.selection
    .map((id) => byId.get(id))
    .filter((element): element is DesignElement => Boolean(element));
  const transformable = selectedElements.filter(isTransformable);
  // Displayed geometry follows the gesture preview so the outline and handles
  // track the artwork without remounting their DOM nodes.
  const displayElements = transformable.map(
    (element) => preview.elements.get(element.id) ?? element,
  );
  const displayTransformable = displayElements.filter(isTransformable);
  const bounds = selectionBounds(displayTransformable);
  const single =
    snapshot.selection.length === 1 && displayTransformable.length === 1
      ? displayTransformable[0]
      : undefined;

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
    transaction: (commands) =>
      change(() => {
        engine.transaction(commands);
      }),
    select: (ids) => change(() => engine.replaceSelection(ids)),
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

  function fit() {
    if (!surface || !size.width || !size.height) return;
    engine.setViewport(fitViewport(surface.printableBounds, size, pixelsPerMm));
  }
  function zoom(factor: number, focal?: Point) {
    const current = engine.snapshot();
    engine.setViewport(
      zoomAt(
        current.viewport,
        factor,
        focal ?? { x: size.width / 2, y: size.height / 2 },
        ZOOM_LIMITS,
      ),
    );
  }
  const cancel = useCallback(() => {
    gesture.current = null;
    setPreview(EMPTY_PREVIEW);
  }, []);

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
      projection.current = null;
      gesture.current = null;
      pointers.current.clear();
      pinch.current = null;
      adapter.current = null;
      renderedOnce.current = false;
      instance.dispose();
    };
  }, [createRenderer]);

  // Render the canonical projection, then overlay gesture previews so the
  // actual artwork (not only an outline) tracks the pointer.
  useEffect(() => {
    if (!adapter.current) return;
    ready.current = false;
    try {
      const current = engine.snapshot();
      const next = projectDesign(current.document, {
        surfaceId,
        pixelsPerMm,
        viewport: current.viewport,
        selection: current.selection,
      });
      if (preview.elements.size)
        next.objects = next.objects.map((object) => {
          const changed = preview.elements.get(object.id);
          if (!changed) return object;
          return previewObject(object, changed);
        });
      adapter.current.render(next);
      projection.current = next;
      ready.current = true;
      if (!renderedOnce.current) {
        renderedOnce.current = true;
        setRenderReady(true);
      }
    } catch (reason) {
      fail(reason);
    }
  }, [engine, createRenderer, surfaceId, pixelsPerMm, revision, tick, preview]);

  useEffect(() => {
    gesture.current = null;
    pointers.current.clear();
    pinch.current = null;
    setPreview(EMPTY_PREVIEW);
  }, [engine, surfaceId, pixelsPerMm, revision, createRenderer]);

  // React attaches wheel listeners passively, so zoom/pan needs a native
  // non-passive listener to be able to prevent page scroll.
  useEffect(() => {
    const element = mount.current;
    if (!element) return;
    const onWheel = (event: globalThis.WheelEvent) => {
      if (!adapter.current || !ready.current) return;
      const point = surfacePoint(event);
      event.preventDefault();
      if (event.ctrlKey || event.metaKey)
        change(() => zoom(Math.exp(-event.deltaY / 400), point));
      else
        change(() => {
          const viewport = engine.snapshot().viewport;
          engine.setViewport({
            x: viewport.x - event.deltaX,
            y: viewport.y - event.deltaY,
            zoom: viewport.zoom,
          });
        });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
    // Handlers close over the current render; they are re-attached each render.
  });
  // Track the surface CSS box for fitting and zoom-at-centre.
  useEffect(() => {
    const element = mount.current;
    if (!element) return;
    const update = () => {
      const rect = element.getBoundingClientRect();
      setSize({ width: rect.width, height: rect.height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Escape cancels a gesture; Space enables temporary pan.
  useEffect(() => {
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    const keydown = (event: globalThis.KeyboardEvent) => {
      if (event.code === "Space") space.current = true;
    };
    const keyup = (event: globalThis.KeyboardEvent) => {
      if (event.code === "Space") space.current = false;
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      space.current = false;
    };
  }, [cancel]);

  function surfacePoint(event: { clientX: number; clientY: number }): Point {
    const rect = mount.current?.getBoundingClientRect();
    if (!rect) throw new Error("Renderer is not ready");
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  function localPoint(event: { clientX: number; clientY: number }): Point {
    if (!adapter.current || !ready.current)
      throw new Error("Renderer is not ready");
    return adapter.current.toDocument(surfacePoint(event));
  }
  function capture(
    event: PointerEvent,
    mode: GestureMode,
    point: Point,
  ): Gesture {
    const current = engine.snapshot();
    const active: Gesture = {
      pointerId: event.pointerId,
      mode,
      start: point,
      startScreen: surfacePoint(event),
      client: { x: event.clientX, y: event.clientY },
      elements: transformable,
      bounds,
      startAngle: 0,
      startViewport: current.viewport,
      selection: current.selection,
      additive: false,
      engine,
      document: JSON.stringify(current.document),
      viewport: JSON.stringify(current.viewport),
      surfaceId,
      pixelsPerMm,
    };
    active.startAngle = active.bounds
      ? angleFromCentre(frameCentre(active.bounds), point)
      : 0;
    gesture.current = active;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    return active;
  }
  /** True while the captured engine/document/viewport are still current. */
  function current(active: Gesture): boolean {
    const state = engine.snapshot();
    return (
      active.engine === engine &&
      active.surfaceId === surfaceId &&
      active.pixelsPerMm === pixelsPerMm &&
      active.document === JSON.stringify(state.document) &&
      active.viewport === JSON.stringify(state.viewport)
    );
  }

  function beginCanvas(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.pointerType !== "touch") return;
    if (!adapter.current || !ready.current) return;
    const contacts = new Map(pointers.current);
    contacts.set(event.pointerId, surfacePoint(event));
    if (contacts.size === 2) {
      // A second contact converts the interaction into pinch zoom/pan.
      const active = gesture.current;
      if (active) {
        if (event.currentTarget.hasPointerCapture?.(active.pointerId))
          releaseCapture(event.currentTarget, active.pointerId);
        pointers.current.delete(active.pointerId);
        cancel();
      }
      pointers.current = contacts;
      startPinch();
      return;
    }
    if (event.isPrimary === false) return;
    pointers.current = contacts;
    if (gesture.current || contacts.size > 2) return;
    event.currentTarget.focus();
    try {
      const point = surfacePoint(event);
      const document = adapter.current.toDocument(point);
      const meta = event.metaKey || event.ctrlKey;
      const shift = event.shiftKey;
      if (panModeRef.current || space.current) {
        capture(event, "pan", document);
        return;
      }
      const hit = adapter.current.hitTest(point);
      if (hit) {
        const existing = engine.snapshot().selection;
        if (meta) {
          const next = existing.includes(hit)
            ? existing.filter((id) => id !== hit)
            : [...existing, hit];
          controller.select(next);
          if (!next.includes(hit)) return;
        } else if (shift) {
          controller.select(
            existing.includes(hit) ? existing : [...existing, hit],
          );
        } else if (!existing.includes(hit)) controller.select([hit]);
        const element = engine
          .snapshot()
          .document.elements.find((item) => item.id === hit);
        if (element && isTransformable(element))
          capture(event, "move", adapter.current.toDocument(point));
        return;
      }
      // Empty canvas: marquee-select, clearing unless Shift/Ctrl is held.
      const base = meta || shift ? engine.snapshot().selection : [];
      if (!meta && !shift) controller.select([]);
      const active = capture(event, "marquee", document);
      active.selection = base;
      active.additive = meta || shift;
    } catch (reason) {
      fail(reason);
    }
  }

  function updateGesture(event: PointerEvent, commit: boolean) {
    if (pointers.current.has(event.pointerId))
      pointers.current.set(event.pointerId, surfacePoint(event));
    if (pinch.current) {
      if (pointers.current.size >= 2) updatePinch();
      if (commit) {
        pointers.current.delete(event.pointerId);
        pinch.current = null;
      }
      return;
    }
    const active = gesture.current;
    if (!active || event.pointerId !== active.pointerId) return;
    if (active.mode === "pan") {
      pan(event, active);
      if (commit) {
        pointers.current.delete(event.pointerId);
        cancel();
      }
      return;
    }
    if (!current(active)) {
      cancel();
      return;
    }
    try {
      const point = localPoint(event);
      const delta = {
        x: point.x - active.start.x,
        y: point.y - active.start.y,
      };
      const distant =
        Math.hypot(
          event.clientX - active.client.x,
          event.clientY - active.client.y,
        ) >= DRAG_THRESHOLD_PX;
      // Shift temporarily bypasses snapping without changing the toolbar state.
      const snap = snappingRef.current && !event.shiftKey;
      if (commit) {
        const elements = active.elements;
        if (distant && elements.length && active.mode !== "marquee") {
          const replacements = planGesture(active, delta, snap).filter(
            (
              command,
            ): command is Extract<CanvasCommand, { type: "element.replace" }> =>
              command.type === "element.replace",
          );
          if (replacements.length)
            change(() =>
              engine.transaction(
                replacements.map((command) => ({
                  type: "element.replace" as const,
                  id: command.id,
                  element: command.element,
                })),
              ),
            );
        }
        if (active.mode === "marquee") {
          const frame = frameBetween(active.start, point);
          const inside = marqueeSelection(frame);
          const base = active.additive ? active.selection : [];
          const next = [...new Set([...base, ...inside])];
          if (next.length || base.length) controller.select(next);
        }
        pointers.current.delete(event.pointerId);
        cancel();
        return;
      }
      setPreview(planPreview(active, point, distant, snap));
    } catch (reason) {
      cancel();
      fail(reason);
    }
  }

  function planGesture(
    active: Gesture,
    delta: Point,
    snap: boolean,
  ): CanvasCommand[] {
    const commands: CanvasCommand[] = [];
    if (!active.elements.length) return commands;
    if (active.mode === "move") {
      let dx = delta.x;
      let dy = delta.y;
      if (snap && active.bounds && surface) {
        const others = objects.filter(
          (element) => !active.elements.some((item) => item.id === element.id),
        );
        const snapped = snapMove(
          active.bounds,
          delta,
          snapTargetsFor(surface.printableBounds, others),
        );
        dx = snapped.delta.x;
        dy = snapped.delta.y;
      }
      for (const element of active.elements)
        commands.push({
          type: "element.replace",
          id: element.id,
          element: moveElement(element, { x: dx, y: dy }),
        });
      return commands;
    }
    if (active.mode === "resize") {
      const target = active.elements[0];
      if (target)
        commands.push({
          type: "element.replace",
          id: target.id,
          element: resizeElement(target, delta),
        });
      return commands;
    }
    if (active.mode === "rotate" && active.bounds) {
      const centre = frameCentre(active.bounds);
      let rotation = angleDelta(
        active.startAngle,
        angleFromCentre(centre, {
          x: active.start.x + delta.x,
          y: active.start.y + delta.y,
        }),
      );
      if (snap) {
        const base = active.elements[0]?.rotation ?? 0;
        const snapped = snapAngle(base + rotation);
        if (snapped !== null) rotation = angleDelta(base, snapped);
      }
      for (const element of rotateElements(active.elements, centre, rotation))
        commands.push({
          type: "element.replace",
          id: element.id,
          element,
        });
      return commands;
    }
    return commands;
  }

  function planPreview(
    active: Gesture,
    point: Point,
    distant: boolean,
    snap: boolean,
  ): Preview {
    if (active.mode === "marquee")
      return {
        elements: new Map(),
        guides: null,
        marquee: distant ? frameBetween(active.start, point) : null,
      };
    if (!distant) return EMPTY_PREVIEW;
    try {
      const commands = planGesture(
        active,
        { x: point.x - active.start.x, y: point.y - active.start.y },
        snap,
      );
      const elements = new Map<string, DesignElement>();
      for (const command of commands)
        if (command.type === "element.replace")
          elements.set(command.id, command.element);
      let guides: { x: number | null; y: number | null } | null = null;
      if (active.mode === "move" && surface) {
        const others = objects.filter(
          (element) => !active.elements.some((item) => item.id === element.id),
        );
        const moved = selectionBounds(
          active.elements.map((element) => {
            const changed = elements.get(element.id);
            return {
              frame: changed?.frame ?? element.frame,
              rotation: element.rotation,
            };
          }),
        );
        if (moved && snap)
          guides = snapMove(
            moved,
            { x: 0, y: 0 },
            snapTargetsFor(surface.printableBounds, others),
          ).guides;
      }
      return { elements, guides, marquee: null };
    } catch {
      return EMPTY_PREVIEW;
    }
  }

  function marqueeSelection(frame: Frame): string[] {
    const hit: string[] = [];
    for (const element of objects) {
      if (!isTransformable(element)) continue;
      if (intersects(rotatedBounds(element.frame, element.rotation), frame))
        hit.push(element.id);
    }
    return hit;
  }

  function pan(event: PointerEvent, active: Gesture) {
    const point = surfacePoint(event);
    const delta = {
      x: point.x - active.startScreen.x,
      y: point.y - active.startScreen.y,
    };
    try {
      engine.setViewport({
        x: active.startViewport.x + delta.x,
        y: active.startViewport.y + delta.y,
        zoom: active.startViewport.zoom,
      });
      setTick((n) => n + 1);
    } catch (reason) {
      fail(reason);
    }
  }

  function startPinch() {
    const points = [...pointers.current.values()];
    const first = points[0];
    const second = points[1];
    if (!first || !second) return;
    const current = engine.snapshot();
    pinch.current = {
      distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
      midpoint: {
        x: (first.x + second.x) / 2,
        y: (first.y + second.y) / 2,
      },
      zoom: current.viewport.zoom,
      viewport: current.viewport,
    };
  }
  function updatePinch() {
    const active = pinch.current;
    const points = [...pointers.current.values()];
    const first = points[0];
    const second = points[1];
    if (!active || !first || !second || !adapter.current || !ready.current)
      return;
    const distance = Math.max(
      1,
      Math.hypot(second.x - first.x, second.y - first.y),
    );
    const midpoint = {
      x: (first.x + second.x) / 2,
      y: (first.y + second.y) / 2,
    };
    const zoom = Math.min(
      ZOOM_LIMITS.max,
      Math.max(ZOOM_LIMITS.min, active.zoom * (distance / active.distance)),
    );
    const focal = adapter.current.toDocument(active.midpoint);
    try {
      engine.setViewport({
        x: midpoint.x - focal.x * pixelsPerMm * zoom,
        y: midpoint.y - focal.y * pixelsPerMm * zoom,
        zoom,
      });
      setTick((n) => n + 1);
    } catch (reason) {
      fail(reason);
    }
  }
  function releaseCapture(element: HTMLElement, pointerId: number) {
    try {
      if (element.hasPointerCapture?.(pointerId))
        element.releasePointerCapture(pointerId);
    } catch {
      // Capture may already be gone; nothing else to release.
    }
  }

  function key(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      cancel();
      if (snapshot.selection.length) controller.select([]);
      return;
    }
    const meta = event.metaKey || event.ctrlKey;
    if ((event.key === "a" || event.key === "A") && meta) {
      event.preventDefault();
      const ids = objects.filter(isTransformable).map((element) => element.id);
      if (ids.length) controller.select(ids);
      return;
    }
    if (event.key === "0" && meta) {
      event.preventDefault();
      change(fit);
      return;
    }
    const step = event.shiftKey ? 10 : 1;
    const move = (
      {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      } as Record<string, [number, number]>
    )[event.key];
    if (move && transformable.length) {
      event.preventDefault();
      change(() =>
        engine.transaction(
          transformable.map(
            (element): CanvasCommand => ({
              type: "element.replace",
              id: element.id,
              element: moveElement(element, { x: move[0], y: move[1] }),
            }),
          ),
        ),
      );
      return;
    }
    if (event.key === "+" || event.key === "=") change(() => zoom(1.25));
    else if (event.key === "-") change(() => zoom(0.8));
    else if (event.key === "Delete" || event.key === "Backspace") {
      if (!snapshot.selection.length) return;
      event.preventDefault();
      change(() =>
        engine.transaction(
          snapshot.selection.map(
            (id): CanvasCommand => ({ type: "element.remove", id }),
          ),
        ),
      );
    }
  }

  const viewport = snapshot.viewport;
  const zoomPercent = Math.round(viewport.zoom * 100);
  const guides = preview.guides;
  /** Stable method wrapper keeps overlay math independent of `this`. */
  const toScreen = renderReady
    ? (point: Point) => adapter.current?.toScreen(point) ?? point
    : null;
  const outline = toScreen ? selectionOutline(bounds, single) : null;
  const screenBounds =
    outline && toScreen ? screenFrame(outline.local, toScreen) : null;
  const rotateHandle =
    outline && toScreen ? screenFramePoint(outline.rotateTop, toScreen) : null;
  const resizeHandle =
    outline && toScreen
      ? screenFramePoint(outline.resizeAnchor, toScreen)
      : null;
  const guideLines =
    guides && surface && toScreen
      ? guideGeometry(guides, surface.printableBounds, toScreen)
      : null;
  const marquee =
    preview.marquee && toScreen ? screenFrame(preview.marquee, toScreen) : null;
  const showHandles = Boolean(screenBounds && outline);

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
              disabled={!snapshot.selection.length}
              onClick={() =>
                change(() =>
                  engine.transaction(
                    snapshot.selection.map(
                      (id): CanvasCommand => ({ type: "element.remove", id }),
                    ),
                  ),
                )
              }
            >
              Delete selected
            </button>
          </>
        )}
      </div>
      <div role="toolbar" aria-label="Viewport controls" style={row}>
        <button
          type="button"
          style={button}
          aria-label="Zoom out"
          onClick={() => change(() => zoom(0.8))}
        >
          −
        </button>
        <output
          aria-label="Zoom level"
          style={{ minWidth: 56, textAlign: "center" }}
        >
          {zoomPercent}%
        </output>
        <button
          type="button"
          style={button}
          aria-label="Zoom in"
          onClick={() => change(() => zoom(1.25))}
        >
          +
        </button>
        <button
          type="button"
          style={button}
          aria-label="Fit printable area"
          onClick={() => change(fit)}
        >
          Fit
        </button>
        <button
          type="button"
          style={button}
          aria-label="Reset zoom and pan"
          onClick={() =>
            change(() => engine.setViewport({ x: 0, y: 0, zoom: 1 }))
          }
        >
          Reset view
        </button>
        <button
          type="button"
          style={button}
          aria-pressed={panMode}
          aria-label="Pan tool"
          onClick={() => setPanMode((value) => !value)}
        >
          Pan
        </button>
        <button
          type="button"
          style={button}
          aria-pressed={snapping}
          aria-label="Snapping"
          onClick={() => setSnapping((value) => !value)}
        >
          Snap
        </button>
      </div>
      {error && <div role="alert">{error}</div>}
      <div
        style={{
          position: "relative",
          minWidth: 0,
          width: "100%",
          overflow: "hidden",
        }}
        onPointerMove={(event) => updateGesture(event, false)}
        onPointerUp={(event) => updateGesture(event, true)}
        onPointerCancel={(event) => {
          pointers.current.delete(event.pointerId);
          pinch.current = null;
          if (gesture.current?.pointerId === event.pointerId) cancel();
        }}
        onLostPointerCapture={(event) => {
          pointers.current.delete(event.pointerId);
          if (gesture.current?.pointerId === event.pointerId) cancel();
        }}
      >
        <div
          ref={mount}
          role="application"
          aria-label="Printable design surface"
          aria-describedby={instructionsId}
          tabIndex={0}
          onPointerDown={beginCanvas}
          onKeyDown={key}
          style={{
            minHeight: 240,
            width: "100%",
            touchAction: "none",
            outlineOffset: -2,
            cursor: panMode ? "grab" : "default",
            userSelect: "none",
          }}
        />
        {guideLines &&
          (["x", "y"] as const).map((axis) =>
            guideLines[axis].map((guide) => (
              <div
                key={`${axis}-${guide.value}`}
                aria-hidden="true"
                data-guide={axis}
                style={{
                  position: "absolute",
                  pointerEvents: "none",
                  background: "#e0468a",
                  ...(axis === "x"
                    ? {
                        left: guide.position,
                        top: 0,
                        width: 1,
                        height: "100%",
                      }
                    : {
                        top: guide.position,
                        left: 0,
                        height: 1,
                        width: "100%",
                      }),
                }}
              />
            )),
          )}
        {marquee && (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              pointerEvents: "none",
              left: marquee.x,
              top: marquee.y,
              width: marquee.width,
              height: marquee.height,
              border: "1px dashed #174f9c",
              background: "#174f9c14",
            }}
          />
        )}
        {outline && screenBounds && (
          <>
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                pointerEvents: "none",
                left: screenBounds.x,
                top: screenBounds.y,
                width: screenBounds.width,
                height: screenBounds.height,
                border: "2px solid #174f9c",
                transform: outline.rotation
                  ? `rotate(${outline.rotation}deg)`
                  : undefined,
                transformOrigin: "center",
              }}
            />
            {showHandles && rotateHandle && (
              <button
                type="button"
                aria-label="Rotate selected objects"
                title="Rotate (Shift for free angle)"
                style={{
                  ...handleTarget,
                  left: rotateHandle.x - 22,
                  top: rotateHandle.y - 22,
                  borderRadius: "50%",
                  cursor: "grab",
                }}
                onPointerDown={(event) => startHandle(event, "rotate")}
                onKeyDown={rotateKey}
              >
                <span
                  aria-hidden="true"
                  style={{
                    ...handleDot,
                    borderRadius: "50%",
                    background: "#174f9c",
                    borderColor: "#ffffff",
                    boxShadow: "0 0 0 2px #174f9c",
                  }}
                />
              </button>
            )}
            {showHandles && single && resizeHandle && (
              <button
                type="button"
                aria-label="Resize selected object"
                title="Resize"
                style={{
                  ...handleTarget,
                  left: resizeHandle.x - 22,
                  top: resizeHandle.y - 22,
                }}
                onPointerDown={(event) => startHandle(event, "resize")}
                onKeyDown={resizeKey}
              >
                <span aria-hidden="true" style={handleDot} />
              </button>
            )}
          </>
        )}
        {slots?.overlay?.(controller)}
      </div>
      <p id={instructionsId}>
        Select artwork by tapping it, or drag a rectangle on empty canvas to
        select several objects. Shift/Ctrl/Cmd tap adds to the selection. Drag
        selected artwork to move the group; hold Shift to bypass snapping. The
        round handle rotates, the square handle resizes. Arrow keys move 1 mm
        (Shift: 10 mm), +/- zoom, Ctrl/Cmd+0 fits, and Space or the Pan tool
        pans without moving artwork. Escape cancels a gesture.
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
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey) {
                      const selected = snapshot.selection;
                      controller.select(
                        selected.includes(object.id)
                          ? selected.filter((id) => id !== object.id)
                          : [...selected, object.id],
                      );
                    } else controller.select([object.id]);
                  }}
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

  function startHandle(
    event: PointerEvent<HTMLButtonElement>,
    mode: "resize" | "rotate",
  ) {
    if (event.button !== 0 || event.isPrimary === false || gesture.current)
      return;
    event.stopPropagation();
    event.preventDefault();
    pointers.current.set(event.pointerId, surfacePoint(event));
    try {
      if (!adapter.current || !ready.current) return;
      capture(event, mode, localPoint(event));
      event.currentTarget.focus();
    } catch (reason) {
      fail(reason);
    }
  }
  function rotateKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape") {
      cancel();
      return;
    }
    const step =
      event.key === "ArrowLeft" ? -15 : event.key === "ArrowRight" ? 15 : 0;
    if (!step || !transformable.length || !bounds) return;
    event.preventDefault();
    const centre = frameCentre(bounds);
    change(() =>
      engine.transaction(
        rotateElements(transformable, centre, step).map(
          (element): CanvasCommand => ({
            type: "element.replace",
            id: element.id,
            element,
          }),
        ),
      ),
    );
  }
  function resizeKey(event: KeyboardEvent<HTMLButtonElement>) {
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
    const target = transformable[0];
    if (!d || !target || !isResizable(target)) return;
    event.preventDefault();
    const next = resizeElement(target, rotatePoint(d, target.rotation));
    try {
      if (serializeDesignDocument(next) === serializeDesignDocument(target))
        return;
    } catch {
      return;
    }
    change(() =>
      engine.transaction([
        { type: "element.replace", id: next.id, element: next },
      ]),
    );
  }
}

function isTransformable(element: DesignElement): element is ResizableElement {
  return element.kind === "text" || element.kind === "shape";
}
function isResizable(element: DesignElement): element is ResizableElement {
  return isTransformable(element);
}
function surfaceObjects(snapshot: EditorSnapshot, surfaceId: string) {
  const layers = new Set(
    snapshot.document.layers
      .filter((layer) => layer.surfaceId === surfaceId)
      .map((layer) => layer.id),
  );
  return snapshot.document.elements.filter((element) =>
    layers.has(element.layerId),
  );
}
interface Outline {
  /** Unrotated local frame in millimetres (the object frame or selection union). */
  local: Frame;
  /** CSS rotation applied around the local frame centre. */
  rotation: number;
  /** Rotated top-centre shifted by the handle offset in millimetres. */
  rotateTop: Point;
  /** Rotated bottom-right in millimetres, used to place the resize handle. */
  resizeAnchor: Point;
}
/**
 * A single selected object gets its true rotated frame; a multi-selection
 * uses the axis-aligned union of rotated bounds.
 */
function selectionOutline(
  bounds: Frame | null,
  single: ResizableElement | undefined,
): Outline | null {
  if (!single) {
    if (!bounds) return null;
    return {
      local: bounds,
      rotation: 0,
      rotateTop: {
        x: bounds.x + bounds.width / 2,
        y: bounds.y - ROTATION_HANDLE_OFFSET_PX / 2,
      },
      resizeAnchor: { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    };
  }
  const { frame, rotation } = single;
  const centre = frameCentre(frame);
  const offset = (x: number, y: number) => ({
    x: centre.x + rotatePoint({ x, y }, rotation).x,
    y: centre.y + rotatePoint({ x, y }, rotation).y,
  });
  return {
    local: { ...frame },
    rotation,
    rotateTop: offset(0, -frame.height / 2 - ROTATION_HANDLE_OFFSET_PX / 2),
    resizeAnchor: offset(frame.width / 2, frame.height / 2),
  };
}
/** Screen position of a millimetre point, with an optional pixel offset. */
function screenFramePoint(
  point: Point,
  toScreen: (point: Point) => Point,
  offset: Point = { x: 0, y: 0 },
): Point {
  const screen = toScreen(point);
  return { x: screen.x + offset.x, y: screen.y + offset.y };
}
function screenFrame(frame: Frame, toScreen: (point: Point) => Point): Frame {
  const topLeft = toScreen({ x: frame.x, y: frame.y });
  const bottomRight = toScreen({
    x: frame.x + frame.width,
    y: frame.y + frame.height,
  });
  return {
    x: topLeft.x,
    y: topLeft.y,
    width: bottomRight.x - topLeft.x,
    height: bottomRight.y - topLeft.y,
  };
}
function guideGeometry(
  guides: { x: number | null; y: number | null },
  printable: Frame,
  toScreen: (point: Point) => Point,
): {
  x: { value: number; position: number }[];
  y: { value: number; position: number }[];
} {
  void printable;
  return {
    x:
      guides.x === null
        ? []
        : [{ value: guides.x, position: toScreen({ x: guides.x, y: 0 }).x }],
    y:
      guides.y === null
        ? []
        : [{ value: guides.y, position: toScreen({ x: 0, y: guides.y }).y }],
  };
}
/**
 * Rewrite only the renderer's detached projection for a gesture preview. The
 * canonical document and the adapter's stored projection are untouched.
 */
function previewObject(
  object: RenderObject,
  element: DesignElement,
): RenderObject {
  if (element.kind === "path") {
    const scaleX = element.frame.width / (object.frame.width || 1);
    const scaleY = element.frame.height / (object.frame.height || 1);
    return {
      ...object,
      frame: { ...element.frame },
      rotation: element.rotation,
      primitives: object.primitives.map((primitive) =>
        primitive.kind === "path"
          ? {
              ...primitive,
              points: primitive.points.map((point) => ({
                x: mm(point.x * scaleX),
                y: mm(point.y * scaleY),
              })),
            }
          : primitive,
      ),
    };
  }
  if (element.kind === "image")
    return {
      ...object,
      frame: { ...element.frame },
      rotation: element.rotation,
      primitives: object.primitives.map((primitive) =>
        primitive.kind === "image"
          ? {
              ...primitive,
              bounds: {
                x: 0,
                y: 0,
                width: element.frame.width,
                height: element.frame.height,
              },
            }
          : primitive,
      ),
    };
  const bounds = {
    x: 0,
    y: 0,
    width: element.frame.width,
    height: element.frame.height,
  };
  const primitives: Primitive[] =
    element.kind === "text"
      ? [
          {
            kind: "text",
            bounds,
            text: element.text,
            fontFamily: element.fontFamily,
            fontSizeMm: element.fontSizeMm,
            fill: element.fill,
          },
        ]
      : [
          {
            kind: element.shape === "rectangle" ? "rectangle" : "ellipse",
            bounds,
            fill: element.fill,
          },
        ];
  return {
    ...object,
    frame: { ...element.frame },
    rotation: element.rotation,
    primitives,
  };
}
