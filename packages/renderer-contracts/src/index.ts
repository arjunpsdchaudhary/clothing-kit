import {
  designDocumentSchema,
  type DesignDocument,
  type DesignElement,
} from "@clothing-kit/design-types";
import { z } from "zod";

const finite = z.number().finite().min(-1_000_000).max(1_000_000);
const dimension = finite.positive();
const pointSchema = z.object({ x: finite, y: finite }).strict();
const boundsSchema = z
  .object({ x: finite, y: finite, width: dimension, height: dimension })
  .strict();
const color = z.string().regex(/^#[0-9a-fA-F]{8}$/);
const primitiveSchema = z.discriminatedUnion("kind", [
  z
    .object({ kind: z.literal("rectangle"), bounds: boundsSchema, fill: color })
    .strict(),
  z
    .object({ kind: z.literal("ellipse"), bounds: boundsSchema, fill: color })
    .strict(),
  z
    .object({
      kind: z.literal("text"),
      bounds: boundsSchema,
      text: z.string().max(100_000),
      fontFamily: z.string().min(1).max(200),
      fontSizeMm: dimension,
      fill: color,
    })
    .strict(),
  z
    .object({
      kind: z.literal("path"),
      points: z.array(pointSchema).min(2).max(10_000),
      closed: z.boolean(),
      stroke: color,
      strokeWidthMm: dimension,
    })
    .strict(),
  z
    .object({
      kind: z.literal("image"),
      bounds: boundsSchema,
      assetId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/),
    })
    .strict(),
]);
const primitiveListSchema = z.array(primitiveSchema).min(1).max(1000);
const stateSchema = z
  .object({
    surfaceId: z.string(),
    selection: z.array(z.string()),
    viewport: z.object({ x: finite, y: finite, zoom: dimension }).strict(),
    pixelsPerMm: dimension,
  })
  .strict();

export type Primitive = z.infer<typeof primitiveSchema>;
export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };
export type RenderObject = {
  id: string;
  layerId: string;
  frame: Rect;
  rotation: number;
  selected: boolean;
  primitives: Primitive[];
};
export type RenderProjection = {
  surfaceId: string;
  clip: Rect;
  viewport: { x: number; y: number; zoom: number };
  pixelsPerMm: number;
  objects: RenderObject[];
};
export type ProjectionState = z.infer<typeof stateSchema>;
export type ObjectKind = DesignElement["kind"];
/** Factories are trusted host code and produce only validated transient primitives. */
export type PrimitiveFactory = (
  element: Readonly<DesignElement>,
) => readonly Primitive[];

/** Transient primitive protocol version, independent of the persisted document schema. */
export const RENDERER_CONTRACT_VERSION = 1 as const;
/** Every v1 adapter must support these primitives; unsupported versions fail closed. */
export const RENDERER_PRIMITIVE_KINDS = [
  "rectangle",
  "ellipse",
  "text",
  "path",
  "image",
] as const;

const kinds: readonly ObjectKind[] = ["text", "shape", "path", "image"];
function defaultFactory(element: Readonly<DesignElement>): Primitive[] {
  const bounds = {
    x: 0,
    y: 0,
    width: element.frame.width,
    height: element.frame.height,
  };
  switch (element.kind) {
    case "shape":
      return [
        {
          kind: element.shape === "rectangle" ? "rectangle" : "ellipse",
          bounds,
          fill: element.fill,
        },
      ];
    case "text":
      return [
        {
          kind: "text",
          bounds,
          text: element.text,
          fontFamily: element.fontFamily,
          fontSizeMm: element.fontSizeMm,
          fill: element.fill,
        },
      ];
    case "path":
      return [
        {
          kind: "path",
          points: element.points.map((p) => ({ ...p })),
          closed: element.closed,
          stroke: element.stroke,
          strokeWidthMm: element.strokeWidthMm,
        },
      ];
    case "image":
      return [{ kind: "image", bounds, assetId: element.assetId }];
  }
}

/** A transient registry of v1 object representations. It cannot extend the document schema. */
export class PrimitiveRegistry {
  #factories = new Map<string, PrimitiveFactory>([["builtin", defaultFactory]]);
  #bindings = new Map<ObjectKind, string>(
    kinds.map((kind) => [kind, "builtin"]),
  );
  register(name: string, version: number, factory: PrimitiveFactory): void {
    if (version !== RENDERER_CONTRACT_VERSION)
      throw new Error(`Unsupported renderer contract version: ${version}`);
    if (
      !/^[A-Za-z][A-Za-z0-9._-]{0,63}$/.test(name) ||
      typeof factory !== "function"
    )
      throw new Error("Expected a valid primitive factory name and function");
    if (this.#factories.has(name))
      throw new Error(`Primitive factory already registered: ${name}`);
    this.#factories.set(name, factory);
  }
  bind(kind: ObjectKind, name: string): void {
    if (!kinds.includes(kind))
      throw new Error(`Unsupported document kind: ${String(kind)}`);
    if (!this.#factories.has(name))
      throw new Error(`Unknown primitive factory: ${name}`);
    this.#bindings.set(kind, name);
  }
  unregister(name: string): void {
    if (name === "builtin")
      throw new Error("The builtin factory cannot be unregistered");
    if ([...this.#bindings.values()].includes(name))
      throw new Error(`Primitive factory is still bound: ${name}`);
    if (!this.#factories.delete(name))
      throw new Error(`Unknown primitive factory: ${name}`);
  }
  /** @internal */
  resolve(element: Readonly<DesignElement>): Primitive[] {
    const name = this.#bindings.get(element.kind);
    const factory = name && this.#factories.get(name);
    if (!factory) throw new Error(`No primitive factory for ${element.kind}`);
    return primitiveListSchema.parse(factory(element));
  }
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/** Project only the requested print surface; no engine or document state is mutated. */
export function projectDesign(
  document: DesignDocument,
  input: ProjectionState,
  registry: PrimitiveRegistry = new PrimitiveRegistry(),
): RenderProjection {
  const doc = designDocumentSchema.parse(document);
  const state = stateSchema.parse(input);
  if (
    !Number.isFinite(state.pixelsPerMm * state.viewport.zoom) ||
    state.pixelsPerMm * state.viewport.zoom <= 0
  )
    throw new Error("Viewport scale must be finite and positive");
  const surface = doc.surfaces.find((item) => item.id === state.surfaceId);
  if (!surface) throw new Error(`Unknown surface: ${state.surfaceId}`);
  if (
    new Set(state.selection).size !== state.selection.length ||
    state.selection.some(
      (id) => !doc.elements.some((element) => element.id === id),
    )
  )
    throw new Error("Selection must contain unique existing element IDs");
  const layerIds = new Set(
    doc.layers
      .filter((layer) => layer.surfaceId === surface.id)
      .map((layer) => layer.id),
  );
  const assetIds = new Set(doc.assets.map((asset) => asset.id));
  const objects = doc.elements
    .filter((element) => layerIds.has(element.layerId))
    .map((element) => {
      const primitives = registry.resolve(deepFreeze(element));
      for (const primitive of primitives)
        if (primitive.kind === "image" && !assetIds.has(primitive.assetId))
          throw new Error(`Unknown asset: ${primitive.assetId}`);
      return {
        id: element.id,
        layerId: element.layerId,
        frame: { ...element.frame },
        rotation: element.rotation,
        selected: state.selection.includes(element.id),
        primitives,
      };
    });
  return {
    surfaceId: surface.id,
    clip: { ...surface.printableBounds },
    viewport: { ...state.viewport },
    pixelsPerMm: state.pixelsPerMm,
    objects,
  };
}

/** Coordinates are viewport-local screen pixels and surface-local physical millimetres. */
export interface RendererAdapter {
  render(projection: RenderProjection): void;
  hitTest(screen: Point): string | null;
  toScreen(mm: Point): Point;
  toDocument(screen: Point): Point;
  dispose(): void;
}
