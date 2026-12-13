import Konva from "konva";
import type {
  Point,
  Primitive,
  RendererAdapter,
  RenderObject,
  RenderProjection,
} from "@clothing-kit/renderer-contracts";

/** Images are supplied by the host; the adapter never fetches or owns them. */
export type ImageResolver = (assetId: string) => CanvasImageSource | undefined;

/** Owns one layer within the supplied stage; the caller retains ownership of the stage. */
export class KonvaRenderer implements RendererAdapter {
  #stage: Konva.Stage;
  #layer: Konva.Layer | undefined;
  #projection: RenderProjection | undefined;
  #disposed = false;
  #resolveImage: ImageResolver;

  constructor(
    stage: Konva.Stage,
    resolveImage: ImageResolver = () => undefined,
  ) {
    this.#stage = stage;
    this.#resolveImage = resolveImage;
  }
  #assertLive(): void {
    if (this.#disposed) throw new Error("Renderer is disposed");
  }
  #state(): RenderProjection {
    this.#assertLive();
    if (!this.#projection) throw new Error("Render a projection first");
    return this.#projection;
  }
  render(projection: RenderProjection): void {
    this.#assertLive();
    const scale = projection.pixelsPerMm * projection.viewport.zoom;
    if (
      !Number.isFinite(scale) ||
      scale <= 0 ||
      !Number.isFinite(projection.viewport.x) ||
      !Number.isFinite(projection.viewport.y)
    )
      throw new Error("Invalid viewport");
    const snapshot = structuredClone(projection);
    const layer = new Konva.Layer();
    try {
      const root = new Konva.Group({
        x: projection.viewport.x,
        y: projection.viewport.y,
        scaleX: scale,
        scaleY: scale,
        clipX: projection.clip.x,
        clipY: projection.clip.y,
        clipWidth: projection.clip.width,
        clipHeight: projection.clip.height,
      });
      layer.add(root);
      for (const object of projection.objects)
        root.add(this.#makeObject(object));
      this.#stage.add(layer);
      layer.draw();
    } catch (error) {
      layer.destroy();
      throw error;
    }
    this.#layer?.destroy();
    this.#layer = layer;
    this.#projection = snapshot;
  }
  #makeObject(object: RenderObject): Konva.Group {
    const { frame } = object;
    const group = new Konva.Group({
      x: frame.x + frame.width / 2,
      y: frame.y + frame.height / 2,
      offsetX: frame.width / 2,
      offsetY: frame.height / 2,
      rotation: object.rotation,
      clipX: 0,
      clipY: 0,
      clipWidth: frame.width,
      clipHeight: frame.height,
      name: "clothing-kit-object",
    });
    group.setAttr("clothingKitId", object.id);
    for (const primitive of object.primitives)
      group.add(this.#makePrimitive(primitive));
    return group;
  }
  #makePrimitive(primitive: Primitive): Konva.Shape {
    switch (primitive.kind) {
      case "rectangle":
        return new Konva.Rect({ ...primitive.bounds, fill: primitive.fill });
      case "ellipse":
        return new Konva.Ellipse({
          x: primitive.bounds.x + primitive.bounds.width / 2,
          y: primitive.bounds.y + primitive.bounds.height / 2,
          radiusX: primitive.bounds.width / 2,
          radiusY: primitive.bounds.height / 2,
          fill: primitive.fill,
        });
      case "text":
        return new Konva.Text({
          ...primitive.bounds,
          text: primitive.text,
          fontFamily: primitive.fontFamily,
          fontSize: primitive.fontSizeMm,
          fill: primitive.fill,
          wrap: "word",
        });
      case "path":
        return new Konva.Line({
          points: primitive.points.flatMap(({ x, y }) => [x, y]),
          closed: primitive.closed,
          stroke: primitive.stroke,
          strokeWidth: primitive.strokeWidthMm,
        });
      case "image": {
        const image = this.#resolveImage(primitive.assetId);
        if (!image) throw new Error(`Image unavailable: ${primitive.assetId}`);
        return new Konva.Image({ ...primitive.bounds, image });
      }
    }
  }
  hitTest(screen: Point): string | null {
    this.#state();
    const shape = this.#layer?.getIntersection(screen);
    const object = shape?.findAncestor(".clothing-kit-object");
    const id: unknown = object?.getAttr("clothingKitId");
    return typeof id === "string" ? id : null;
  }
  toScreen(mm: Point): Point {
    const p = this.#state();
    const scale = p.pixelsPerMm * p.viewport.zoom;
    return { x: p.viewport.x + mm.x * scale, y: p.viewport.y + mm.y * scale };
  }
  toDocument(screen: Point): Point {
    const p = this.#state();
    const scale = p.pixelsPerMm * p.viewport.zoom;
    return {
      x: (screen.x - p.viewport.x) / scale,
      y: (screen.y - p.viewport.y) / scale,
    };
  }
  dispose(): void {
    if (this.#disposed) return;
    this.#layer?.destroy();
    this.#layer = undefined;
    this.#projection = undefined;
    this.#disposed = true;
  }
}
