# @clothing-kit/editor-react

Private, experimental React 19 integration for the headless engine and renderer-neutral contract. It does not depend on Konva. In this workspace install dependencies with `npm ci`, then build from the root with `npm run build`; no package has been published. React is a peer dependency. The host supplies a `CanvasEngine` and a stable renderer factory. The engine remains host-owned; the editor creates and disposes one renderer per mount (including React Strict Mode remounts). The factory must return a fresh adapter each time and clean up any resources it owns when `dispose` is called.

```tsx
import { useCallback } from "react";
import { Editor, type RendererFactory } from "@clothing-kit/editor-react";
import type { CanvasEngine } from "@clothing-kit/canvas-core";
import Konva from "konva";
import { KonvaRenderer } from "@clothing-kit/renderer-konva";

export function DesignEditor({ engine }: { engine: CanvasEngine }) {
  const createRenderer = useCallback<RendererFactory>((element) => {
    const stage = new Konva.Stage({
      container: element,
      width: 600,
      height: 400,
    });
    const renderer = new KonvaRenderer(stage); // inject an image resolver if needed
    return {
      render: (projection) => renderer.render(projection),
      hitTest: (point) => renderer.hitTest(point),
      toScreen: (point) => renderer.toScreen(point),
      toDocument: (point) => renderer.toDocument(point),
      dispose: () => {
        renderer.dispose();
        stage.destroy();
      },
    };
  }, []);
  return (
    <Editor
      engine={engine}
      createRenderer={createRenderer}
      surfaceId="front"
      pixelsPerMm={3}
    />
  );
}
```

The browser fixture demonstrates a host-owned `ResizeObserver` that sizes the stage to its container; the editor does not do this automatically. For real responsive use the host must size and resize the renderer's stage to match its container; the fixed stage dimensions in this minimal example are illustrative. Ensure the factory handles its own stage/listener cleanup and host asset authorization, loading and sanitization. Keep the factory identity stable (e.g. `useCallback`) to avoid renderer replacement on every render. Strict Mode may create/dispose more than once. A factory that throws before returning must clean up any resources it already created.

## Exports and ownership

Exports: `Editor` and types `EditorProps`, `EditorController`, `EditorSlots`, `RendererFactory`. The editor projects detached engine snapshots and never directly mutates the document. `execute` takes a `CanvasCommand` and calls the engine's validated command path; `transaction` runs a whole batch as one undo entry; `undo`, `redo`, `select`, and `setViewport` call the corresponding engine methods (`select` replaces the whole selection atomically). `onChange` receives a detached snapshot after an editor action; `onError` receives errors, which are also shown as an alert. The engine has no subscription API: after external engine changes, increment the `revision` prop to refresh; multiple editor instances sharing an engine must likewise be synchronized by the host. Surface ID and explicit screen pixels per mm are host inputs, never persisted. Renderer output and event handling are limited to the printable area; there is no garment mockup.

```tsx
<Editor
  engine={engine}
  createRenderer={createRenderer}
  surfaceId="front"
  pixelsPerMm={3}
  slots={{
    toolbar: (editor) => (
      <button onClick={editor.undo} disabled={!editor.snapshot.canUndo}>
        Undo
      </button>
    ),
    panel: (editor) => <span>{editor.snapshot.selection.join(", ")}</span>,
    overlay: () => <span>Custom tool surface</span>,
  }}
/>
```

Slots replace the default toolbar and panel, or add an overlay. They receive the controller, including `toScreen` and `toDocument` (which return null until a successful render), and are responsible for their own accessible names, focus behavior, touch targets and event handling. They do not extend the persisted schema. The host must not mutate snapshot objects expecting changes to persist.

## Interaction and limitations

The default toolbar uses native buttons with 44px minimum targets and wraps on narrow screens. The object list uses labeled toggle buttons: a plain tap selects one object and Ctrl/Cmd/Shift tap adds or removes objects. On the surface, drag a rectangle across empty canvas to marquee-select every intersecting object (additive with Ctrl/Cmd/Shift), and tap empty canvas to clear. A selection of one or more objects shows an outline with a 44px round rotation handle; a single object additionally shows the square resize handle. Both handles are focusable: arrow keys rotate by 15° or resize by 1 mm in local axes.

- **Move (group):** drag any selected object to move the whole selection. Relative positions are preserved and one `element.replace` transaction is committed on release.
- **Rotate:** drag the round handle; the group rotates rigidly around the selection centre. Rotation snaps to 15° steps when within 3°.
- **Snap:** while moving, selection edges/centres snap to printable-area edges/centre and other objects' edges/centres. Magenta guides mark the matched line. Shift temporarily bypasses snapping without toggling the toolbar Snap button.
- **Viewport:** zoom in/out buttons, an explicit zoom readout, fit-to-print-area, reset, zoom-at-pointer with Ctrl/Cmd+wheel, wheel/scroll pan, trackpad pinch (Ctrl+wheel), two-finger touch pinch zoom, a Pan tool and Space-drag pan. Viewport changes are transient engine state and never enter the document, history or serialization.
- **Keyboard:** arrow keys move the selection 1 mm (Shift: 10 mm), Ctrl/Cmd+A selects every transformable object, Ctrl/Cmd+0 fits, `+`/`-` zoom, Delete/Backspace removes the selection as one transaction, and Escape cancels a gesture.
- **Mobile:** pointer events with 3px gesture threshold, `touch-action: none` on the surface only, two-pointer pinch, ≥44px controls that wrap at 320px, and object/panel lists that stay within the page width.

Errors are announced with `role=alert`; the surface has a label and keyboard instructions. Pointer coordinates are relative to the surface's CSS box; the host must avoid CSS transforms/scaling that change the adapter coordinate system. Runtime renderer failures are reported and pointer hit testing is disabled until a successful render. Direct move/resize/rotate gestures support `text` and `shape`; path and image elements can be selected, marquee-selected and removed but are not transformed by direct gestures. When the visible selection contains non-transformable kinds, the outline covers only the transformable members. No image asset picker, text editing surface, layer reordering, history limit or production persistence is included. Automated jsdom tests cover selection, group movement, rotation snapping, marquee, viewport state, cancellation and snapping; Chromium desktop (1280px) and emulated mobile (320px) checks cover responsive layout, live artwork movement during gestures, guides, pan/zoom, keyboard focus, touch selection and axe. This is not physical-device, cross-browser or screen-reader testing.

## Gesture geometry and history

Gestures use the injected adapter's screen/document transforms. A 3px threshold distinguishes a tap from a gesture. During a gesture the renderer re-renders the detached projection with preview frames, rotation and resized primitives so the actual artwork tracks the pointer; outlines, handles and guides follow the preview without remounting. The canonical document is not mutated. Out-of-bounds previews are clipped to the printable area and rejected on release. Pointer release sends one `element.transaction` of `element.replace` commands through canvas-core, producing at most one undo entry for the whole group. Escape, pointer cancellation, lost capture, changed document/viewport/surface, adapter replacement or unmount discard the preview. The host must increment `revision` for external changes. Invalid releases are rejected by the canonical schema and leave the document/history unchanged; an alert reports the error. Group rotation is an adapter computation that produces absolute `element.replace` commands; canvas-core validates every intermediate document.

Resize changes the frame, not the text font size or shape kind. The bottom-right handle changes width and height in the object's rotated local axes, keeping the rotated top-left corner fixed (subject to 0.001 mm rounding). Dimensions clamp to a 1 mm minimum; rotation remains unchanged. The final rotated bounds must fit the printable area. Moves and sizes are rounded to 0.001 mm; validation remains authoritative. Direct gestures support text and shapes only; path/image geometry is not distorted. The host must avoid CSS scaling or transforms that invalidate stage-local pointer coordinates.
