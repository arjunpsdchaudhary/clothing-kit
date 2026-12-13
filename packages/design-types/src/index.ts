import { z } from "zod";

/** Version 1 is the only current persisted format. */
export const CURRENT_SCHEMA_VERSION = 1 as const;
const id = z
  .string()
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/,
    "Expected a stable ID (1–64 ASCII letters, digits, _ or -)",
  );
const value = z
  .number()
  .finite()
  .min(-1_000_000)
  .max(1_000_000)
  .refine(
    (n) => !Object.is(n, -0) && Number(n.toFixed(3)) === n,
    "Use at most three decimal places and do not use negative zero",
  );
const positive = value.refine((n) => n > 0, "Must be greater than zero");
const nonnegative = value.refine((n) => n >= 0, "Must be non-negative");
const point = z.object({ x: nonnegative, y: nonnegative }).strict();
const rect = z
  .object({ x: nonnegative, y: nonnegative, width: positive, height: positive })
  .strict();
const insets = z
  .object({
    top: nonnegative,
    right: nonnegative,
    bottom: nonnegative,
    left: nonnegative,
  })
  .strict();
const size = z.object({ width: positive, height: positive }).strict();
const surface = z
  .object({
    id,
    name: z.string().min(1).max(200),
    size,
    printableBounds: rect,
    safeInsets: insets,
    bleedInsets: insets,
  })
  .strict();
const layer = z
  .object({ id, surfaceId: id, name: z.string().min(1).max(200) })
  .strict();
const asset = z
  .object({
    id,
    mimeType: z.enum([
      "image/png",
      "image/jpeg",
      "image/webp",
      "image/svg+xml",
    ]),
    name: z.string().min(1).max(255),
    pixelWidth: z.number().int().positive().max(1_000_000),
    pixelHeight: z.number().int().positive().max(1_000_000),
  })
  .strict();
const elementBase = {
  id,
  layerId: id,
  frame: rect,
  rotation: value.refine(
    (n) => n >= 0 && n < 360,
    "Rotation must be in [0, 360) degrees",
  ),
};
const color = z.string().regex(/^#[0-9A-Fa-f]{8}$/, "Expected #RRGGBBAA");
const text = z
  .object({
    ...elementBase,
    kind: z.literal("text"),
    text: z.string().max(100_000),
    fontFamily: z.string().min(1).max(200),
    fontSizeMm: positive,
    fill: color,
  })
  .strict();
const shape = z
  .object({
    ...elementBase,
    kind: z.literal("shape"),
    shape: z.enum(["rectangle", "ellipse"]),
    fill: color,
  })
  .strict();
const path = z
  .object({
    ...elementBase,
    kind: z.literal("path"),
    points: z.array(point).min(2).max(10_000),
    closed: z.boolean(),
    stroke: color,
    strokeWidthMm: positive,
  })
  .strict();
const image = z
  .object({ ...elementBase, kind: z.literal("image"), assetId: id })
  .strict();
const element = z.discriminatedUnion("kind", [text, shape, path, image]);
const EPSILON = 1e-9;
const documentBase = z
  .object({
    schemaVersion: z.literal(1),
    id,
    name: z.string().min(1).max(200),
    surfaces: z.array(surface).min(1),
    layers: z.array(layer),
    elements: z.array(element),
    assets: z.array(asset),
  })
  .strict();

/** Validate structure, physical constraints and references; issues retain Zod paths. */
export const designDocumentSchema = documentBase.superRefine((doc, ctx) => {
  const used = new Set<string>();
  const unique = (value: string, path: (string | number)[]) => {
    if (used.has(value))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path,
        message: `Duplicate ID: ${value}`,
      });
    else used.add(value);
  };
  unique(doc.id, ["id"]);
  for (const key of ["surfaces", "layers", "elements", "assets"] as const)
    doc[key].forEach((item, i) => unique(item.id, [key, i, "id"]));
  const surfaces = new Map(doc.surfaces.map((item) => [item.id, item]));
  const layers = new Map(doc.layers.map((item) => [item.id, item]));
  const assets = new Map(doc.assets.map((item) => [item.id, item]));
  doc.surfaces.forEach((s, i) => {
    const b = s.printableBounds;
    if (
      b.x + b.width > s.size.width + EPSILON ||
      b.y + b.height > s.size.height + EPSILON
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["surfaces", i, "printableBounds"],
        message: "Printable bounds must fit inside surface size",
      });
    if (
      Math.round(s.safeInsets.left * 1000) +
        Math.round(s.safeInsets.right * 1000) >=
        Math.round(b.width * 1000) ||
      Math.round(s.safeInsets.top * 1000) +
        Math.round(s.safeInsets.bottom * 1000) >=
        Math.round(b.height * 1000)
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["surfaces", i, "safeInsets"],
        message:
          "Safe insets must leave a positive area inside printable bounds",
      });
    const v = s.bleedInsets;
    if (
      v.left > b.x + EPSILON ||
      v.top > b.y + EPSILON ||
      b.x + b.width + v.right > s.size.width + EPSILON ||
      b.y + b.height + v.bottom > s.size.height + EPSILON
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["surfaces", i, "bleedInsets"],
        message: "Bleed must fit within surface outside printable bounds",
      });
  });
  doc.layers.forEach((l, i) => {
    if (!surfaces.has(l.surfaceId))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["layers", i, "surfaceId"],
        message: `Unknown surface ID: ${l.surfaceId}`,
      });
  });
  doc.elements.forEach((e, i) => {
    const l = layers.get(e.layerId);
    if (!l)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["elements", i, "layerId"],
        message: `Unknown layer ID: ${e.layerId}`,
      });
    if (e.kind === "image" && !assets.has(e.assetId))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["elements", i, "assetId"],
        message: `Unknown asset ID: ${e.assetId}`,
      });
    if (e.kind === "path")
      e.points.forEach((p, j) => {
        if (p.x > e.frame.width || p.y > e.frame.height)
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["elements", i, "points", j],
            message: "Path point must fit inside its local frame",
          });
      });
    const s = l && surfaces.get(l.surfaceId);
    if (!s) return;
    const b = s.printableBounds;
    const r = (e.rotation * Math.PI) / 180;
    const w =
      (Math.abs(Math.cos(r)) * e.frame.width +
        Math.abs(Math.sin(r)) * e.frame.height) /
      2;
    const h =
      (Math.abs(Math.sin(r)) * e.frame.width +
        Math.abs(Math.cos(r)) * e.frame.height) /
      2;
    const x = e.frame.x + e.frame.width / 2;
    const y = e.frame.y + e.frame.height / 2;
    if (
      x - w < b.x - EPSILON ||
      y - h < b.y - EPSILON ||
      x + w > b.x + b.width + EPSILON ||
      y + h > b.y + b.height + EPSILON
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["elements", i, "frame"],
        message: "Rotated frame must fit inside printable bounds",
      });
  });
});
export type DesignDocument = z.infer<typeof designDocumentSchema>;
export type DesignElement = DesignDocument["elements"][number];

// Version 0 is a documented pre-release interchange fixture, not a claim of a prior public release.
const legacySurface = surface
  .omit({ size: true })
  .extend({ widthMm: positive, heightMm: positive })
  .strict();
const legacyV0 = documentBase
  .omit({ surfaces: true, schemaVersion: true })
  .extend({
    schemaVersion: z.literal(0),
    surfaces: z.array(legacySurface).min(1),
  })
  .strict();
const versionHeader = z
  .object({ schemaVersion: z.number().int().nonnegative() })
  .passthrough();
const migrations: Readonly<Record<number, (value: unknown) => unknown>> = {
  0: (input) => {
    const old = legacyV0.parse(input);
    return {
      ...old,
      schemaVersion: 1,
      surfaces: old.surfaces.map(({ widthMm, heightMm, ...rest }) => ({
        ...rest,
        size: { width: widthMm, height: heightMm },
      })),
    };
  },
};

/** Parses a current document, or explicitly migrates supported older versions. Throws ZodError. */
export function parseDesignDocument(input: unknown): DesignDocument {
  const { schemaVersion } = versionHeader.parse(input);
  if (schemaVersion === CURRENT_SCHEMA_VERSION)
    return designDocumentSchema.parse(input);
  const migrate = migrations[schemaVersion];
  if (!migrate)
    throw new z.ZodError([
      {
        code: z.ZodIssueCode.custom,
        path: ["schemaVersion"],
        message: `Unsupported schema version: ${schemaVersion}`,
      },
    ]);
  return designDocumentSchema.parse(migrate(input));
}

/** Deterministically serializes a validated current-version document using sorted object keys. */
export function serializeDesignDocument(input: unknown): string {
  const doc = designDocumentSchema.parse(input);
  return JSON.stringify(doc, (_key, v: unknown) => {
    if (v !== null && typeof v === "object" && !Array.isArray(v))
      return Object.fromEntries(
        Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      );
    return v;
  });
}

/** Invalid JSON or invalid documents throw structured ZodError issues. */
export function deserializeDesignDocument(json: string): DesignDocument {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new z.ZodError([
      { code: z.ZodIssueCode.custom, path: [], message: "Invalid JSON" },
    ]);
  }
  return parseDesignDocument(data);
}
