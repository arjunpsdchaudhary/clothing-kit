import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { importsIn } from "../scripts/check-boundaries.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/** @param {string} cwd @param {string[]} args @param {string} [cache] */
function npm(cwd, args, cache) {
  return execFileSync("npm", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      npm_config_offline: "true",
      ...(cache ? { npm_config_cache: cache } : {}),
      NODE_PATH: "",
      NODE_OPTIONS: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
}
/** @param {string} path */
function json(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}
/** @param {string} base @param {string} path */
function within(base, path) {
  const rel = relative(base, path);
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/** Walk statically discoverable emitted JS imports in the two installed tarballs. */
/** @param {string} packageDir @param {string} entry @param {string[]} allowed */
function inspectEntry(packageDir, entry, allowed) {
  const visited = new Set();
  /** @param {string} file */
  function walk(file) {
    assert.ok(
      within(packageDir, realpathSync(file)),
      `Entry or relative import escapes package: ${file}`,
    );
    if (visited.has(file)) return;
    visited.add(file);
    for (const spec of importsIn(file)) {
      if (spec.startsWith(".")) walk(resolve(dirname(file), spec));
      else
        assert.ok(
          allowed.includes(spec),
          `Unexpected emitted import ${spec} in ${file}`,
        );
    }
  }
  walk(entry);
  return visited.size;
}

test("npm-packed ESM and declarations work in an offline external consumer with a headless dependency graph", (t) => {
  const temp = mkdtempSync(join(tmpdir(), "clothing-packed-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  assert.equal(
    within(root, temp),
    false,
    "Consumer must live outside the workspace",
  );
  npm(root, ["run", "build"]);
  /** @type {{filename: string, files: {path: string}[]}[]} */
  const packed = [];
  for (const name of [
    "@clothing-kit/design-types",
    "@clothing-kit/canvas-core",
  ]) {
    const result = JSON.parse(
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
    assert.equal(result.length, 1);
    packed.push(result[0]);
  }
  assert.deepEqual(
    packed.map((item) => item.filename),
    [
      "clothing-kit-design-types-0.1.0.tgz",
      "clothing-kit-canvas-core-0.1.0.tgz",
    ],
  );
  for (const item of packed) {
    const files = item.files.map((file) => file.path);
    assert.ok(files.includes("package.json"));
    assert.ok(files.includes("dist/index.js"));
    assert.ok(files.includes("dist/index.d.ts"));
    assert.equal(
      files.some((file) => /(^|\/)(node_modules|src|test)(\/|$)/.test(file)),
      false,
    );
  }
  // npm ci installs Zod from the lockfile, but its cache need not contain registry
  // metadata. Repack that installed dependency locally, with lifecycle scripts disabled.
  const installedZod = json(join(root, "node_modules", "zod", "package.json"));
  assert.equal(installedZod.name, "zod");
  assert.equal(installedZod.version, "4.6.7");
  const zodPack = JSON.parse(
    npm(root, [
      "pack",
      "--offline",
      "--ignore-scripts",
      "--json",
      "--pack-destination",
      temp,
      "./node_modules/zod",
    ]),
  );
  assert.equal(zodPack.length, 1);
  assert.equal(zodPack[0].filename, "zod-4.6.7.tgz");
  writeFileSync(
    join(temp, "package.json"),
    JSON.stringify({
      name: "external-consumer",
      version: "1.0.0",
      private: true,
      type: "module",
    }),
  );
  npm(
    temp,
    [
      "install",
      "--offline",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      ...packed.map((item) => join(temp, item.filename)),
      join(temp, zodPack[0].filename),
    ],
    join(temp, "empty-cache"),
  );
  const consumerLock = json(join(temp, "package-lock.json"));
  for (const [name, artifact] of [
    ["@clothing-kit/design-types", packed[0]?.filename],
    ["@clothing-kit/canvas-core", packed[1]?.filename],
    ["zod", zodPack[0].filename],
  ]) {
    const resolved = consumerLock.packages[`node_modules/${name}`]?.resolved;
    assert.equal(
      resolved,
      `file:${artifact}`,
      `Expected local tarball resolution for ${name}`,
    );
  }
  const modules = join(temp, "node_modules");
  const dirs = [
    join(modules, "@clothing-kit", "design-types"),
    join(modules, "@clothing-kit", "canvas-core"),
    join(modules, "zod"),
  ];
  for (const dir of dirs) {
    assert.equal(
      lstatSync(dir).isSymbolicLink(),
      false,
      `Not a tarball-installed directory: ${dir}`,
    );
    assert.ok(
      within(temp, realpathSync(dir)),
      `Dependency resolved outside consumer: ${dir}`,
    );
  }
  const [designDir, coreDir, zodDir] = dirs;
  assert.ok(designDir && coreDir && zodDir);
  const design = json(join(designDir, "package.json"));
  const core = json(join(coreDir, "package.json"));
  const zod = json(join(zodDir, "package.json"));
  assert.equal(core.name, "@clothing-kit/canvas-core");
  assert.equal(core.version, "0.1.0");
  assert.equal(design.name, "@clothing-kit/design-types");
  assert.equal(design.version, "0.1.0");
  assert.equal(zod.name, "zod");
  assert.equal(zod.version, "4.6.7");
  assert.deepEqual(core.dependencies, {
    "@clothing-kit/design-types": "0.1.0",
  });
  assert.deepEqual(design.dependencies, { zod: "4.6.7" });
  assert.deepEqual(zod.dependencies ?? {}, {});
  for (const manifest of [core, design, zod]) {
    assert.deepEqual(manifest.optionalDependencies ?? {}, {});
    assert.deepEqual(manifest.peerDependencies ?? {}, {});
    assert.deepEqual(manifest.bundledDependencies ?? [], []);
    assert.deepEqual(manifest.bundleDependencies ?? [], []);
  }
  for (const [dir, manifest, allowed] of [
    [designDir, design, ["zod"]],
    [coreDir, core, ["@clothing-kit/design-types"]],
  ]) {
    assert.deepEqual(Object.keys(manifest.exports), ["."]);
    assert.deepEqual(Object.keys(manifest.exports["."]).sort(), [
      "import",
      "types",
    ]);
    for (const target of Object.values(manifest.exports["."])) {
      assert.equal(typeof target, "string");
      const file = resolve(dir, /** @type {string} */ (target));
      assert.ok(
        existsSync(file) && within(dir, realpathSync(file)),
        `Invalid packed export: ${file}`,
      );
    }
    assert.ok(
      inspectEntry(dir, resolve(dir, manifest.exports["."].import), allowed) >=
        1,
    );
  }
  const tree = JSON.parse(
    npm(
      temp,
      ["ls", "--omit=dev", "--all", "--json"],
      join(temp, "empty-cache"),
    ),
  );
  const installedCore = tree.dependencies["@clothing-kit/canvas-core"];
  const installedDesign = tree.dependencies["@clothing-kit/design-types"];
  assert.deepEqual(Object.keys(installedCore.dependencies), [
    "@clothing-kit/design-types",
  ]);
  assert.equal(
    installedCore.dependencies["@clothing-kit/design-types"].version,
    "0.1.0",
  );
  assert.deepEqual(Object.keys(installedDesign.dependencies), ["zod"]);
  assert.equal(installedDesign.dependencies.zod.version, "4.6.7");
  const names = new Set();
  /** @param {{dependencies?: Record<string, object>}} node */
  function visit(node) {
    for (const [name, child] of Object.entries(node.dependencies ?? {})) {
      names.add(name);
      visit(child);
    }
  }
  visit(tree);
  assert.deepEqual(
    [...names].sort(),
    ["@clothing-kit/canvas-core", "@clothing-kit/design-types", "zod"].sort(),
  );
  for (const [source, target] of [
    ["consumer.mjs.txt", "consumer.mjs"],
    ["consumer.ts.txt", "consumer.ts"],
  ])
    copyFileSync(
      join(root, "tests", "fixtures", "packed-consumer", source),
      join(temp, target),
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
        esModuleInterop: true,
        skipLibCheck: false,
      },
      include: ["consumer.ts"],
    }),
  );
  const nodeOutput = execFileSync(process.execPath, ["consumer.mjs"], {
    cwd: temp,
    encoding: "utf8",
    env: { ...process.env, NODE_PATH: "", NODE_OPTIONS: "" },
  });
  assert.match(
    nodeOutput,
    /validate, add, undo, redo and serialization passed/,
  );
  const trace = execFileSync(
    process.execPath,
    [
      join(root, "node_modules", "typescript", "bin", "tsc"),
      "-p",
      "tsconfig.json",
      "--traceResolution",
    ],
    {
      cwd: temp,
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
      env: { ...process.env, NODE_PATH: "", NODE_OPTIONS: "" },
    },
  );
  for (const dir of [designDir, coreDir]) {
    assert.ok(
      trace.includes(join(dir, "dist", "index.d.ts")),
      `Types must resolve from installed tarball: ${dir}`,
    );
  }
  console.log(
    `Packed ${packed.map((item) => item.filename).join(", ")} and ${zodPack[0].filename}; empty-cache offline ESM, strict declarations and runtime tree passed.`,
  );
});
