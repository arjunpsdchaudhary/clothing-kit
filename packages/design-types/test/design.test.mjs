import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  CURRENT_SCHEMA_VERSION,
  designDocumentSchema,
  deserializeDesignDocument,
  parseDesignDocument,
  serializeDesignDocument,
} from "@clothing-kit/design-types";

const inset = { top: 5, right: 5, bottom: 5, left: 5 };
const frame = { x: 20, y: 20, width: 20, height: 10 };
const doc = () =>
  structuredClone({
    schemaVersion: 1,
    id: "design",
    name: "Test",
    surfaces: [
      {
        id: "front",
        name: "Front",
        size: { width: 120, height: 100 },
        printableBounds: { x: 10, y: 10, width: 100, height: 80 },
        safeInsets: inset,
        bleedInsets: inset,
      },
      {
        id: "back",
        name: "Back",
        size: { width: 100, height: 100 },
        printableBounds: { x: 0, y: 0, width: 100, height: 100 },
        safeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
        bleedInsets: { top: 0, right: 0, bottom: 0, left: 0 },
      },
    ],
    layers: [{ id: "layer", name: "Layer", surfaceId: "front" }],
    assets: [
      {
        id: "asset",
        name: "Art",
        mimeType: "image/png",
        pixelWidth: 300,
        pixelHeight: 400,
      },
    ],
    elements: [
      {
        id: "text",
        layerId: "layer",
        kind: "text",
        frame,
        rotation: 0,
        text: "Hello",
        fontFamily: "Inter",
        fontSizeMm: 4,
        fill: "#000000ff",
      },
      {
        id: "shape",
        layerId: "layer",
        kind: "shape",
        shape: "rectangle",
        frame,
        rotation: 90,
        fill: "#ffffffff",
      },
      {
        id: "path",
        layerId: "layer",
        kind: "path",
        frame,
        rotation: 0,
        points: [
          { x: 0, y: 0 },
          { x: 20, y: 10 },
        ],
        closed: false,
        stroke: "#112233ff",
        strokeWidthMm: 1,
      },
      {
        id: "image",
        layerId: "layer",
        kind: "image",
        frame,
        rotation: 0,
        assetId: "asset",
      },
    ],
  });
const fail = (d, expected) => {
  const result = designDocumentSchema.safeParse(d);
  assert.equal(result.success, false);
  if (!result.success)
    assert.ok(
      result.error.issues.some((issue) =>
        issue.path.join(".").includes(expected),
      ),
      JSON.stringify(result.error.issues),
    );
};

test("all element kinds validate and round-trip deterministically from public entry", () => {
  const input = doc();
  assert.equal(CURRENT_SCHEMA_VERSION, 1);
  assert.equal(typeof globalThis.window, "undefined");
  assert.equal(typeof globalThis.document, "undefined");
  const parsed = parseDesignDocument(input);
  assert.deepEqual(
    deserializeDesignDocument(serializeDesignDocument(parsed)),
    parsed,
  );
  assert.equal(
    serializeDesignDocument(parsed),
    serializeDesignDocument(JSON.parse(JSON.stringify(parsed))),
  );
  input.elements[1].shape = "ellipse";
  assert.equal(designDocumentSchema.safeParse(input).success, true);
});

test("valid boundary equality, rotations, and back surface", () => {
  const d = doc();
  d.layers[0].surfaceId = "back";
  d.elements[0].frame = { x: 0, y: 0, width: 100, height: 100 };
  d.elements[0].rotation = 0;
  assert.equal(designDocumentSchema.safeParse(d).success, true);
  d.elements[0].frame = { x: 45, y: 40, width: 10, height: 20 };
  d.elements[0].rotation = 90;
  assert.equal(designDocumentSchema.safeParse(d).success, true);
});

test("surface dimensions, printable, safe and bleed constraints", () => {
  for (const value of [0, -1, Infinity, NaN, 0.0001]) {
    const d = doc();
    d.surfaces[0].size.width = value;
    fail(d, "surfaces.0.size.width");
  }
  let d = doc();
  d.surfaces[0].printableBounds.width = 111;
  fail(d, "surfaces.0.printableBounds");
  d = doc();
  d.surfaces[0].safeInsets.left = 95;
  fail(d, "surfaces.0.safeInsets");
  d = doc();
  d.surfaces[0].bleedInsets.left = 11;
  fail(d, "surfaces.0.bleedInsets");
  d = doc();
  d.surfaces[0].bleedInsets.left = -1;
  fail(d, "surfaces.0.bleedInsets.left");
});

test("non-finite, precision, rotated frame and path geometry are rejected", () => {
  let d = doc();
  d.elements[0].frame.x = Infinity;
  fail(d, "elements.0.frame.x");
  d = doc();
  d.elements[0].frame.width = 0;
  fail(d, "elements.0.frame.width");
  d = doc();
  d.elements[0].frame.x = 9.999;
  fail(d, "elements.0.frame");
  d = doc();
  d.elements[0].frame = { x: 10, y: 10, width: 20, height: 10 };
  d.elements[0].rotation = 90;
  fail(d, "elements.0.frame");
  d = doc();
  d.elements[0].rotation = 360;
  fail(d, "elements.0.rotation");
  d = doc();
  d.elements[2].points[1].x = 20.001;
  fail(d, "elements.2.points.1");
  d = doc();
  d.elements[2].points = [{ x: 0, y: 0 }];
  fail(d, "elements.2.points");
});

test("duplicate IDs, dangling references, invalid assets and unknown state", () => {
  let d = doc();
  d.assets[0].id = "front";
  fail(d, "assets.0.id");
  d = doc();
  d.layers[0].surfaceId = "missing";
  fail(d, "layers.0.surfaceId");
  d = doc();
  d.elements[0].layerId = "missing";
  fail(d, "elements.0.layerId");
  d = doc();
  d.elements[3].assetId = "missing";
  fail(d, "elements.3.assetId");
  d = doc();
  d.assets[0].id = "https://example.com/file?token=secret";
  fail(d, "assets.0.id");
  d = doc();
  d.assets[0].url = "https://example.com";
  fail(d, "assets.0");
  d = doc();
  d.viewport = { zoom: 2 };
  fail(d, "");
  d = doc();
  d.elements[0].kind = "unknown";
  fail(d, "elements.0.kind");
});

test("migration validates v0 explicitly and rejects unsupported versions and invalid JSON", () => {
  const d = doc();
  d.schemaVersion = 0;
  d.surfaces = d.surfaces.map(({ size, ...rest }) => ({
    ...rest,
    widthMm: size.width,
    heightMm: size.height,
  }));
  const migrated = parseDesignDocument(d);
  assert.equal(migrated.schemaVersion, 1);
  assert.deepEqual(migrated.surfaces[0].size, { width: 120, height: 100 });
  d.surfaces[0].widthMm = -1;
  assert.throws(
    () => parseDesignDocument(d),
    (e) => e.issues.some((i) => i.path.join(".") === "surfaces.0.widthMm"),
  );
  assert.throws(
    () => parseDesignDocument({ ...doc(), schemaVersion: 2 }),
    (e) =>
      e.issues.some(
        (i) =>
          i.path.join(".") === "schemaVersion" && /Unsupported/.test(i.message),
      ),
  );
  assert.throws(
    () => deserializeDesignDocument("{"),
    (e) => e.issues[0].message === "Invalid JSON",
  );
  assert.throws(() => serializeDesignDocument(d));
});

test("runtime dependencies and emitted imports are limited to zod", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(Object.keys(manifest.dependencies), ["zod"]);
  const source = readFileSync(
    new URL("../dist/index.js", import.meta.url),
    "utf8",
  );
  const imports = [
    ...source.matchAll(/\b(?:from|import)\s+["']([^"']+)["']/g),
  ].map((match) => match[1]);
  assert.deepEqual(imports, ["zod"]);
  const zodManifest = JSON.parse(
    readFileSync(
      new URL("../../../node_modules/zod/package.json", import.meta.url),
      "utf8",
    ),
  );
  assert.deepEqual(zodManifest.dependencies ?? {}, {});
});

test("precision and print constraint boundaries", () => {
  let d = doc();
  d.surfaces[0].safeInsets = { left: 10, right: 90, top: 0, bottom: 0 };
  fail(d, "surfaces.0.safeInsets");
  d.surfaces[0].safeInsets.right = 89.999;
  assert.equal(designDocumentSchema.safeParse(d).success, true);
  d = doc();
  d.elements[0].frame.x = 20.0000000001;
  fail(d, "elements.0.frame.x");
  d = doc();
  d.elements[0].frame.x = -0;
  fail(d, "elements.0.frame.x");
  d.elements[0].frame.x = 20.001;
  assert.equal(designDocumentSchema.safeParse(d).success, true);
  d.surfaces = [];
  fail(d, "surfaces");
});

test("missing required references and version do not silently default", () => {
  let d = doc();
  delete d.layers[0].surfaceId;
  fail(d, "layers.0.surfaceId");
  d = doc();
  delete d.elements[3].assetId;
  fail(d, "elements.3.assetId");
  d = doc();
  delete d.schemaVersion;
  assert.throws(
    () => parseDesignDocument(d),
    (e) => e.issues.some((i) => i.path.join(".") === "schemaVersion"),
  );
  assert.throws(
    () => parseDesignDocument({ ...doc(), schemaVersion: 999 }),
    (e) => e.issues.some((i) => i.path.join(".") === "schemaVersion"),
  );
});

test("serialization sorts object keys independently of input insertion order", () => {
  const original = doc();
  const reordered = Object.fromEntries(Object.entries(original).reverse());
  reordered.surfaces = original.surfaces.map((s) =>
    Object.fromEntries(Object.entries(s).reverse()),
  );
  assert.equal(
    serializeDesignDocument(original),
    serializeDesignDocument(reordered),
  );
});
