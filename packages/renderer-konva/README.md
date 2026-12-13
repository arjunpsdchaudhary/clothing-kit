# @clothing-kit/renderer-konva

Private optional implementation of `RendererAdapter`, independent of canvas-core. The host creates and owns the Konva stage, sizes it, forwards pointer coordinates, runs commands, and resolves image assets. The adapter creates and owns one layer and destroys it on replacement or disposal; `dispose` is idempotent and never destroys the stage or host images. Render before calling transforms or hit testing. Methods after disposal throw, except repeated disposal. A failed render leaves the previous layer active.

```ts
import Konva from "konva";
import { KonvaRenderer } from "@clothing-kit/renderer-konva";
import { projectDesign } from "@clothing-kit/renderer-contracts";

// `snapshot` is from engine.snapshot(); load and validate host images first.
const stage = new Konva.Stage({ container: "editor", width: 600, height: 400 });
const renderer = new KonvaRenderer(stage, (assetId) => images.get(assetId));
renderer.render(
  projectDesign(snapshot.document, {
    surfaceId: "front",
    selection: snapshot.selection,
    viewport: snapshot.viewport,
    pixelsPerMm: 3,
  }),
);
const elementId = renderer.hitTest({ x: 100, y: 100 }); // stage-local screen px
const pointMm = renderer.toDocument({ x: 100, y: 100 });
// Dispatch validated canvas-core commands in response to user intent.
renderer.dispose();
stage.destroy();
```

`images` is a host-owned `Map<string, CanvasImageSource>` and `snapshot` is a host-provided engine snapshot. A missing image causes render to fail; this adapter never fetches, sanitizes, authorizes, decodes or disposes assets. Validate untrusted SVG/images in the host. Font loading, text shaping, line joins/caps, rasterization, alpha-hit behavior and rendering fidelity depend on Konva and the browser/backend; no export or print-fidelity guarantee is made. Hit tests target painted primitives, not frame bounds or selection handles, and return the topmost object ID or null. The adapter clips to the printable bounds and each rotated frame. The stage should have an identity transform and no host transforms on its owned layer; positions passed to hit testing and transforms are stage-local pixels, not browser client coordinates. It draws no garment mockup or selection UI. It expects projections from the contract package, not untrusted arbitrary render objects.
