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

Exports: `Editor` and types `EditorProps`, `EditorController`, `EditorSlots`, `RendererFactory`. The editor projects detached engine snapshots and never directly mutates the document. `execute` takes a `CanvasCommand` and calls the engine's validated command path; `undo`, `redo`, `select`, and `setViewport` call the corresponding engine methods. `onChange` receives a detached snapshot after an editor action; `onError` receives errors, which are also shown as an alert. The engine has no subscription API: after external engine changes, increment the `revision` prop to refresh; multiple editor instances sharing an engine must likewise be synchronized by the host. Surface ID and explicit screen pixels per mm are host inputs, never persisted. Renderer output and event handling are limited to the printable area; there is no garment mockup.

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

The default toolbar uses native buttons with 44px minimum targets and wraps on narrow screens. The object list uses labeled toggle buttons; select an object there or use a pointer/touch on the surface. Focus the surface and use arrow keys to move a single selection 1 mm or Delete/Backspace to remove it. Undo and redo use buttons. Errors are announced with `role=alert`; the surface has a label and keyboard instructions. Pointer coordinates are relative to the surface's CSS box; the host must avoid CSS transforms/scaling that change the adapter coordinate system. For a single selected text or shape, drag its painted content to move and drag the bottom-right handle to resize; a 44px handle target has a focusable keyboard alternative. With the handle focused, arrow keys change local width or height by 1 mm. Other kinds have no direct resize/move gesture. No pinch zoom, multi-selection gestures, asset picker, advanced tools, panel layout system, or automatic stage resize is included. Runtime renderer failures are reported and pointer hit testing is disabled until a successful render. The test-only browser harness verifies Chromium desktop (1280px) and emulated mobile (320px) layout, stage resizing through a host `ResizeObserver`, no page-level horizontal overflow, focus/keyboard selection, move/undo/redo, touch-emulated selection on the actual Konva canvas, and axe checks before and after selection. Selected object buttons also have a visible selected style. See [browser evidence](../../docs/evidence/README.md) for screenshots and reproduction. This is not physical-device, cross-browser, or screen-reader testing, and automated axe checks do not establish full accessibility.

## Gesture geometry and history

Gestures use the injected adapter's screen/document transforms. A 3px threshold distinguishes a click from a gesture. During a gesture the renderer displays transient artwork and outline previews; the canonical document is not mutated. Out-of-bounds previews are clipped to the printable area and rejected on release. Pointer release sends one `element.replace` command through canvas-core, producing at most one undo entry. Escape, pointer cancellation, lost capture, changed document/viewport/surface, adapter replacement or unmount discard the preview. The host must increment `revision` for external changes. Invalid releases are rejected by the canonical schema and leave the document/history unchanged; an alert reports the error.

Resize changes the frame, not the text font size or shape kind. The bottom-right handle changes width and height in the object's rotated local axes, keeping the rotated top-left corner fixed (subject to 0.001 mm rounding). Dimensions clamp to a 1 mm minimum; rotation remains unchanged. The final rotated bounds must fit the printable area. Moves and sizes are rounded to 0.001 mm; validation remains authoritative. Direct gestures support text and shapes only; path/image geometry is not distorted. The host must avoid CSS scaling or transforms that invalidate stage-local pointer coordinates.
