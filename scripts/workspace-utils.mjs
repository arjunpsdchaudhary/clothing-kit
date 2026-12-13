import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** @param {string} root */
export function discoverWorkspaces(root) {
  return ["packages", "apps"].flatMap((group) => {
    const base = join(root, group);
    if (!existsSync(base)) return [];
    return readdirSync(base, { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isDirectory() &&
          existsSync(join(base, entry.name, "package.json")),
      )
      .map((entry) => {
        const dir = join(base, entry.name);
        return {
          dir,
          manifest: JSON.parse(readFileSync(join(dir, "package.json"), "utf8")),
        };
      });
  });
}
