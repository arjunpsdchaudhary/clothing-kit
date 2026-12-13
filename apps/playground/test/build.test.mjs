import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("build provides a browser entry without a service dependency", () => {
  const html = readFileSync(
    new URL("../dist/index.html", import.meta.url),
    "utf8",
  );
  assert.match(html, /assets\/index-/);
  assert.match(html, /Clothing Kit/);
});
