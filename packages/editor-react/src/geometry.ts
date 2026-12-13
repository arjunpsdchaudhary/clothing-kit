import type { EditorSnapshot } from "@clothing-kit/canvas-core";
import type { Point } from "@clothing-kit/renderer-contracts";

type Element = EditorSnapshot["document"]["elements"][number];
export type ResizableElement = Extract<Element, { kind: "shape" | "text" }>;
export const MIN_SIZE_MM = 1;
/** Round computed physical geometry to v1's thousandth-of-a-millimetre precision. */
const mm = (n: number) => {
  const value = Math.round(n * 1000) / 1000;
  return Object.is(value, -0) ? 0 : value;
};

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
export function moveElement(
  element: ResizableElement,
  delta: Point,
): ResizableElement {
  return {
    ...element,
    frame: {
      ...element.frame,
      x: mm(element.frame.x + delta.x),
      y: mm(element.frame.y + delta.y),
    },
  };
}
