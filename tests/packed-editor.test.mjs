import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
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
test("packed editor works with React in an isolated offline consumer", (t) => {
  const temp = mkdtempSync(join(tmpdir(), "clothing-react-"));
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
    "@clothing-kit/canvas-core",
    "@clothing-kit/renderer-contracts",
    "@clothing-kit/editor-react",
  ]) {
    /** @type {{filename: string, files: {path: string}[]}[]} */
    const [item] = JSON.parse(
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
    assert.ok(item.files.some((file) => file.path === "dist/index.d.ts"));
    assert.ok(item.files.some((file) => file.path === "dist/index.js"));
    tarballs.push(join(temp, item.filename));
  }
  for (const name of [
    "zod",
    "react",
    "react-dom",
    "scheduler",
    "@types/react",
    "csstype",
  ]) {
    const [item] = JSON.parse(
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
    tarballs.push(join(temp, item.filename));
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
    "@clothing-kit/canvas-core",
    "@clothing-kit/renderer-contracts",
    "@clothing-kit/editor-react",
    "react",
  ]) {
    const dir = join(temp, "node_modules", name);
    assert.equal(lstatSync(dir).isSymbolicLink(), false);
    assert.ok(realpathSync(dir).startsWith(`${temp}/`));
  }
  writeFileSync(
    join(temp, "consumer.mjs"),
    `import React from 'react';\nimport {renderToString} from 'react-dom/server';\nimport {Editor} from '@clothing-kit/editor-react';\nimport {createCanvasEngine} from '@clothing-kit/canvas-core';\nconst doc = {schemaVersion:1,id:'doc',name:'Design',surfaces:[{id:'front',name:'Front',size:{width:100,height:100},printableBounds:{x:0,y:0,width:100,height:100},safeInsets:{top:0,right:0,bottom:0,left:0},bleedInsets:{top:0,right:0,bottom:0,left:0}}],layers:[],elements:[],assets:[]};\nconst html=renderToString(React.createElement(Editor,{engine:createCanvasEngine(doc),createRenderer:()=>{throw Error('SSR must not mount')},surfaceId:'front',pixelsPerMm:1}));\nif (!html.includes('Printable design surface')) throw Error('missing surface');`,
  );
  execFileSync(process.execPath, ["consumer.mjs"], { cwd: temp, env });
  writeFileSync(
    join(temp, "consumer.ts"),
    `import { Editor, type EditorProps } from '@clothing-kit/editor-react';\nconst component: typeof Editor = Editor;\nlet props: EditorProps | undefined; void [component, props];`,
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
  assert.ok(
    trace.includes(
      join(temp, "node_modules/@clothing-kit/editor-react/dist/index.d.ts"),
    ),
  );
});
