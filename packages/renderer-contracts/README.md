# @clothing-kit/renderer-contracts

Private, pre-release renderer-neutral projection and adapter protocol. It depends on `design-types`, not `canvas-core`, a DOM, or a renderer. The host can project a canvas-core snapshot without passing control of editing or history to a renderer:

```ts
import {
  projectDesign,
  PrimitiveRegistry,
} from "@clothing-kit/renderer-contracts";
import type { EditorSnapshot } from "@clothing-kit/canvas-core";

function projection(snapshot: EditorSnapshot, surfaceId: string) {
  return projectDesign(
    snapshot.document,
    {
      surfaceId,
      selection: snapshot.selection,
      viewport: snapshot.viewport,
      pixelsPerMm: 3, // host chooses explicit display scale, not print DPI
    },
    new PrimitiveRegistry(),
  );
}
```

`projectDesign` validates the canonical v1 document and transient state, makes detached output, filters by surface and preserves **element array order** (last is on top). Layers identify surfaces; their array order does not affect stacking. Printable bounds and element frames clip content. Primitive coordinates are local to the unrotated frame in mm; frames use surface-local mm and clockwise center rotation. Viewport x/y are screen pixels; zoom and pixelsPerMm multiply. Selection is metadata only; adapters need not draw handles. Invalid documents, unknown surfaces/assets and malformed state fail rather than being silently ignored. Pure deterministic factories are needed for deterministic results; trusted host callbacks may otherwise be nondeterministic or throw.

Exports: `projectDesign`, `PrimitiveRegistry`, `RENDERER_CONTRACT_VERSION`, `RENDERER_PRIMITIVE_KINDS`, and types `Primitive`, `Point`, `Rect`, `RenderObject`, `RenderProjection`, `ProjectionState`, `ObjectKind`, `PrimitiveFactory`, `RendererAdapter`. An adapter owns rendering, screen/document transforms, hit testing and cleanup; it does not mutate documents or execute commands. The host owns input events and dispatches edits through canvas-core.

## Trusted extensions

```ts
import {
  PrimitiveRegistry,
  RENDERER_CONTRACT_VERSION,
} from "@clothing-kit/renderer-contracts";
const registry = new PrimitiveRegistry();
registry.register("my-shape", RENDERER_CONTRACT_VERSION, (element) => [
  {
    kind: "ellipse",
    bounds: {
      x: 0,
      y: 0,
      width: element.frame.width,
      height: element.frame.height,
    },
    fill: "#ff0000ff",
  },
]);
registry.bind("shape", "my-shape");
// To return to default before unregistering:
registry.bind("shape", "builtin");
registry.unregister("my-shape");
```

Registration is explicit host code, not sandboxed plugin loading. It customizes representations of existing v1 kinds only; it does not register persisted kinds or commands. Factory input is a frozen detached element; outputs are validated and copied. Only the five advertised primitives are accepted. Every v1 adapter is expected to support them; incompatible contract versions and unknown registrations/kinds fail closed. There is no automatic fallback: a host can explicitly bind `builtin`. New persisted kinds require a separate schema/version/migration and core review. There is no persisted extension payload, export fidelity guarantee, layout engine, or resource loading in this contract.
