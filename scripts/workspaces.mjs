import { spawnSync } from "node:child_process";
import { discoverWorkspaces } from "./workspace-utils.mjs";

const task = process.argv[2];
if (!task || !["lint", "typecheck", "test", "build"].includes(task)) {
  throw new Error("Expected lint, typecheck, test, or build");
}
const workspaces = discoverWorkspaces(process.cwd());
if (workspaces.length === 0)
  console.log(`No workspaces found; package ${task} skipped.`);
for (const { dir, manifest } of workspaces) {
  if (!manifest.scripts?.[task]) {
    console.error(`${manifest.name ?? dir}: missing required ${task} script`);
    process.exit(1);
  }
  console.log(`Running ${task} in ${manifest.name}`);
  const result = spawnSync("npm", ["run", task], {
    cwd: dir,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
