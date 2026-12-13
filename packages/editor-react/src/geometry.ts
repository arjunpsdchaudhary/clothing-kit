import type { EditorSnapshot } from "@clothing-kit/canvas-core";
import type { Point } from "@clothing-kit/renderer-contracts";

type Element = EditorSnapshot["document"]["elements"][number];
export type ResizableElement = Extract<Element, { kind: "shape" | "text" }>;
export type DesignElement = Element;
export const MIN_SIZE_MM = 1;
/** Default snap distance in millimetres. */
export const SNAP_TOLERANCE_MM = 1.2;
/** Rotation snap distance in degrees. */
export const ANGLE_SNAP_DEGREES = 3;
/** Rotation handle distance above the selection bounds, in screen pixels. */
export const ROTATION_HANDLE_OFFSET_PX = 34;
export const ZOOM_LIMITS = { min: 0.1, max: 16 } as const;

/** Round computed physical geometry to v1's thousandth-of-a-millimetre precision. */
export const mm = (n: number) => {
  const value = Math.round(n * 1000) / 1000;
  return Object.is(value, -0) ? 0 : value;
};
/** Round an angle to hundredth-of-a-degree precision, normalized to [0, 360). */
export const degrees = (n: number) => {
  const wrapped = Math.round(n * 100) / 100;
  const bounded = ((wrapped % 360) + 360) % 360;
  return Number(bounded.toFixed(2));
};

export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Rotation {
  rotation: number;
}
export interface Framed {
  frame: Frame;
}

/** Resize bottom-right in local axes while keeping rotated top-left fixed. */
export function resizeElement(
  element: ResizableElement,
  delta: Point,
): ResizableElement {
  const { frame, rotation } = element;
  const angle = (rotation * Math.PI) / 180;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const width = mm(
    Math.max(MIN_SIZE_MM, frame.width + delta.x * c + delta.y * s),
  );
  const height = mm(
    Math.max(MIN_SIZE_MM, frame.height - delta.x * s + delta.y * c),
  );
  const dw = width - frame.width;
  const dh = height - frame.height;
  return {
    ...element,
    frame: {
      x: mm(frame.x + (c * dw - s * dh - dw) / 2),
      y: mm(frame.y + (s * dw + c * dh - dh) / 2),
      width,
      height,
    },
  };
}
/** Translate any v1 element by a millimetre delta. */
export function moveElement<E extends Framed>(element: E, delta: Point): E {
  return {
    ...element,
    frame: {
      ...element.frame,
      x: mm(element.frame.x + delta.x),
      y: mm(element.frame.y + delta.y),
    },
  };
}

/** Axis-aligned bounds of a rotated frame in millimetres. */
export function rotatedBounds(frame: Frame, rotation: number): Frame {
  const angle = (rotation * Math.PI) / 180;
  const c = Math.abs(Math.cos(angle));
  const s = Math.abs(Math.sin(angle));
  const width = frame.width * c + frame.height * s;
  const height = frame.width * s + frame.height * c;
  return {
    x: frame.x + frame.width / 2 - width / 2,
    y: frame.y + frame.height / 2 - height / 2,
    width,
    height,
  };
}

/** Union of rotated, axis-aligned element bounds; null for an empty list. */
export function selectionBounds(
  elements: readonly ({ frame: Frame } & Rotation)[],
): Frame | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const element of elements) {
    const bounds = rotatedBounds(element.frame, element.rotation);
    left = Math.min(left, bounds.x);
    top = Math.min(top, bounds.y);
    right = Math.max(right, bounds.x + bounds.width);
    bottom = Math.max(bottom, bounds.y + bounds.height);
  }
  if (!Number.isFinite(left)) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** True when two frames overlap (touching edges count as overlap). */
export function intersects(a: Frame, b: Frame): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

/** Normalize a rectangle from two arbitrary corners. */
export function frameBetween(a: Point, b: Point): Frame {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

export interface SnapAxisResult {
  /** Millimetre offset to add so the moving edge lands on the guide. */
  offset: number;
  /** Guide coordinate in millimetres, or null when nothing matched. */
  guide: number | null;
}

/**
 * Best snap offset for one axis. `moving` holds the current edges and centre
 * of the dragged selection, `targets` the lines it may snap to. The closest
 * line within the tolerance wins; equal distances keep the earlier guide.
 */
export function snapAxis(
  moving: readonly number[],
  targets: readonly number[],
  tolerance: number,
): SnapAxisResult {
  let best: SnapAxisResult = { offset: 0, guide: null };
  let distance = tolerance;
  for (const line of targets)
    for (const value of moving) {
      const delta = line - value;
      if (Math.abs(delta) < distance) {
        distance = Math.abs(delta);
        best = { offset: delta, guide: line };
      }
    }
  return best;
}

export interface SnapTargets {
  x: readonly number[];
  y: readonly number[];
}
export interface SnapGuides {
  x: number | null;
  y: number | null;
}
export interface SnapResult {
  delta: Point;
  guides: SnapGuides;
}

/**
 * Snap the selection bounds' edges and centre to printable-area edges/centre
 * and other objects' edges/centres. The snapping offset is applied to the
 * whole selection so relative positions are preserved.
 */
export function snapMove(
  bounds: Frame,
  delta: Point,
  targets: SnapTargets,
  tolerance = SNAP_TOLERANCE_MM,
): SnapResult {
  if (!(tolerance > 0)) return { delta, guides: { x: null, y: null } };
  const movedX = bounds.x + delta.x;
  const movedY = bounds.y + delta.y;
  const x = snapAxis(
    [movedX, movedX + bounds.width / 2, movedX + bounds.width],
    targets.x,
    tolerance,
  );
  const y = snapAxis(
    [movedY, movedY + bounds.height / 2, movedY + bounds.height],
    targets.y,
    tolerance,
  );
  return {
    delta: { x: mm(delta.x + x.offset), y: mm(delta.y + y.offset) },
    guides: { x: x.guide, y: y.guide },
  };
}

/** Snap lines contributed by the printable area and every other object. */
export function snapTargetsFor(
  printable: Frame,
  others: readonly ({ frame: Frame } & Rotation)[],
): SnapTargets {
  const x = [
    printable.x,
    printable.x + printable.width / 2,
    printable.x + printable.width,
  ];
  const y = [
    printable.y,
    printable.y + printable.height / 2,
    printable.y + printable.height,
  ];
  for (const other of others) {
    const bounds = rotatedBounds(other.frame, other.rotation);
    x.push(bounds.x, bounds.x + bounds.width / 2, bounds.x + bounds.width);
    y.push(bounds.y, bounds.y + bounds.height / 2, bounds.y + bounds.height);
  }
  return { x, y };
}

/**
 * Snap an absolute angle to `step` increments when one is strictly inside the
 * tolerance. Returns null when no snap applies.
 */
export function snapAngle(
  rotation: number,
  tolerance = ANGLE_SNAP_DEGREES,
  step = 15,
): number | null {
  if (!(tolerance > 0) || !(step > 0)) return null;
  const nearest = Math.round(rotation / step) * step;
  if (Math.abs(rotation - nearest) < tolerance) return degrees(nearest);
  return null;
}

/** Angle of a point relative to a centre, in degrees. */
export function angleFromCentre(centre: Point, point: Point): number {
  return (Math.atan2(point.y - centre.y, point.x - centre.x) * 180) / Math.PI;
}

/** Shortest signed angular distance from `from` to `to`, in (-180, 180]. */
export function angleDelta(from: number, to: number): number {
  const delta = ((((to - from) % 360) + 540) % 360) - 180;
  return delta === -180 ? 180 : delta;
}

/**
 * Rotate the whole selection around a shared centre. Each frame centre orbits
 * by `delta` degrees and each element's rotation advances by the same amount,
 * mirroring a rigid group rotation at hundredth-of-a-degree precision.
 */
export function rotateElements<E extends Framed & Rotation>(
  elements: readonly E[],
  centre: Point,
  delta: number,
): E[] {
  const angle = (delta * Math.PI) / 180;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return elements.map((element) => {
    const cx = element.frame.x + element.frame.width / 2;
    const cy = element.frame.y + element.frame.height / 2;
    const dx = cx - centre.x;
    const dy = cy - centre.y;
    return {
      ...element,
      rotation: degrees(element.rotation + delta),
      frame: {
        x: mm(centre.x + dx * c - dy * s - element.frame.width / 2),
        y: mm(centre.y + dx * s + dy * c - element.frame.height / 2),
        width: element.frame.width,
        height: element.frame.height,
      },
    };
  });
}

export type ViewportBox = { x: number; y: number; zoom: number };

/** Zoom around a focal screen point, keeping the document point under it. */
export function zoomAt(
  viewport: ViewportBox,
  factor: number,
  focal: Point,
  limits: { min: number; max: number } = ZOOM_LIMITS,
): ViewportBox {
  const zoom = Math.min(
    limits.max,
    Math.max(limits.min, viewport.zoom * factor),
  );
  const ratio = zoom / viewport.zoom;
  return {
    x: focal.x - (focal.x - viewport.x) * ratio,
    y: focal.y - (focal.y - viewport.y) * ratio,
    zoom,
  };
}

/** Viewport that fits a millimetre rectangle into a screen box with padding. */
export function fitViewport(
  frame: Frame,
  screen: { width: number; height: number },
  pixelsPerMm: number,
  padding = 16,
  limits: { min: number; max: number } = ZOOM_LIMITS,
): ViewportBox {
  const width = Math.max(1, screen.width - padding * 2);
  const height = Math.max(1, screen.height - padding * 2);
  const raw = Math.min(
    width / (frame.width * pixelsPerMm),
    height / (frame.height * pixelsPerMm),
  );
  const zoom = Math.min(limits.max, Math.max(limits.min, raw));
  return {
    x:
      (screen.width - frame.width * pixelsPerMm * zoom) / 2 -
      frame.x * pixelsPerMm * zoom,
    y:
      (screen.height - frame.height * pixelsPerMm * zoom) / 2 -
      frame.y * pixelsPerMm * zoom,
    zoom,
  };
}

/** Centre of a frame in millimetres. */
export function frameCentre(frame: Frame): Point {
  return { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
}

/** Rotate a local offset by an angle in degrees. */
export function rotatePoint(point: Point, angle: number): Point {
  const radians = (angle * Math.PI) / 180;
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  return { x: point.x * c - point.y * s, y: point.x * s + point.y * c };
}
