import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  lstatSync,
  realpathSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
test("packed renderer packages work in an isolated offline consumer", (t) => {
  const temp = mkdtempSync(join(tmpdir(), "clothing-renderer-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const env = {
    ...process.env,
    npm_config_offline: "true",
    npm_config_cache: join(temp, "cache"),
    NODE_PATH: "",
    NODE_OPTIONS: "",
  };
  /** @param {string} cwd @param {string[]} args */
  const npm = (cwd, args) =>
    execFileSync("npm", args, {
      cwd,
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  npm(root, ["run", "build"]);
  const tarballs = [];
  for (const name of [
    "@clothing-kit/design-types",
    "@clothing-kit/renderer-contracts",
    "@clothing-kit/renderer-konva",
  ]) {
    /** @type {{filename: string, files: {path: string}[]}[]} */
    const [result] = JSON.parse(
      npm(root, [
        "pack",
        "--offline",
        "--ignore-scripts",
        "--json",
        "--pack-destination",
        temp,
        "--workspace",
        name,
      ]),
    );
    assert.ok(result.files.some((file) => file.path === "dist/index.d.ts"));
    assert.ok(result.files.some((file) => file.path === "dist/index.js"));
    tarballs.push(join(temp, result.filename));
  }
  for (const name of ["zod", "konva"]) {
    const [result] = JSON.parse(
      npm(root, [
        "pack",
        "--offline",
        "--ignore-scripts",
        "--json",
        "--pack-destination",
        temp,
        `./node_modules/${name}`,
      ]),
    );
    tarballs.push(join(temp, result.filename));
  }
  writeFileSync(
    join(temp, "package.json"),
    JSON.stringify({
      name: "consumer",
      version: "1.0.0",
      type: "module",
      private: true,
    }),
  );
  npm(temp, [
    "install",
    "--offline",
    "--ignore-scripts",
    "--legacy-peer-deps",
    "--no-audit",
    "--no-fund",
    ...tarballs,
  ]);
  for (const name of [
    "@clothing-kit/design-types",
    "@clothing-kit/renderer-contracts",
    "@clothing-kit/renderer-konva",
    "zod",
    "konva",
  ]) {
    const dir = join(temp, "node_modules", name);
    assert.equal(lstatSync(dir).isSymbolicLink(), false);
    assert.ok(realpathSync(dir).startsWith(`${temp}/`));
    const lock = JSON.parse(
      readFileSync(join(temp, "package-lock.json"), "utf8"),
    );
    assert.match(lock.packages[`node_modules/${name}`].resolved, /^file:/);
  }
  const script = `import { PrimitiveRegistry, RENDERER_CONTRACT_VERSION } from '@clothing-kit/renderer-contracts';\nimport { KonvaRenderer } from '@clothing-kit/renderer-konva';\nif (RENDERER_CONTRACT_VERSION !== 1 || typeof new PrimitiveRegistry().bind !== 'function' || typeof KonvaRenderer !== 'function') throw Error('bad exports');`;
  writeFileSync(join(temp, "consumer.mjs"), script);
  execFileSync(process.execPath, ["consumer.mjs"], { cwd: temp, env });
  writeFileSync(
    join(temp, "consumer.ts"),
    `import { KonvaRenderer } from '@clothing-kit/renderer-konva';\nimport { PrimitiveRegistry, type RendererAdapter } from '@clothing-kit/renderer-contracts';\nconst r: PrimitiveRegistry = new PrimitiveRegistry();\nconst adapter: typeof KonvaRenderer = KonvaRenderer;\nlet contract: RendererAdapter | undefined;\nvoid [r, adapter, contract];\n`,
  );
  writeFileSync(
    join(temp, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "NodeNext",
        moduleResolution: "NodeNext",
        strict: true,
        noEmit: true,
        skipLibCheck: false,
      },
      include: ["consumer.ts"],
    }),
  );
  const trace = execFileSync(
    process.execPath,
    [
      join(root, "node_modules/typescript/bin/tsc"),
      "-p",
      "tsconfig.json",
      "--traceResolution",
    ],
    { cwd: temp, env, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 },
  );
  for (const name of ["renderer-contracts", "renderer-konva"])
    assert.ok(
      trace.includes(
        join(temp, "node_modules/@clothing-kit", name, "dist/index.d.ts"),
      ),
    );
});
