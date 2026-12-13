import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkBoundaries } from "../scripts/check-boundaries.mjs";

/** @param {string} root @param {string} name @param {object} deps @param {string} source */
function pkg(root, name, deps, source = "") {
  const dir = join(root, "packages", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ name: `@clothing-kit/${name}`, dependencies: deps }),
  );
  writeFileSync(join(dir, "index.ts"), source);
}

test("boundary checker accepts documented edges and catches violations", (t) => {
  const root = mkdtempSync(join(tmpdir(), "clothing-boundaries-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  pkg(root, "design-types", {}, "export const doc = 1;");
  pkg(
    root,
    "canvas-core",
    { "@clothing-kit/design-types": "*" },
    'import { doc } from "@clothing-kit/design-types"; export { doc };',
  );
  assert.deepEqual(checkBoundaries(root), []);
  pkg(
    root,
    "canvas-core",
    { react: "*", "@clothing-kit/design-types": "*" },
    'import React from "react"; import "../design-types/index";',
  );
  const errors = checkBoundaries(root).join("\n");
  assert.match(errors, /forbidden dependency react/);
  assert.match(errors, /forbidden core import react/);
  assert.match(errors, /relative import escapes workspace/);
});

test("boundary checker rejects forbidden, missing and undeclared edges", (t) => {
  const root = mkdtempSync(join(tmpdir(), "clothing-boundaries-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  pkg(
    root,
    "design-types",
    { "@clothing-kit/canvas-core": "*" },
    'export * from "@clothing-kit/canvas-core"; import "lodash";',
  );
  const errors = checkBoundaries(root).join("\n");
  assert.match(errors, /disallowed or missing internal dependency/);
  assert.match(errors, /disallowed internal import/);
  assert.match(errors, /undeclared import lodash/);
});
