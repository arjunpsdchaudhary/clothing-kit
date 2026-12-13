import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { extname, join, relative, resolve, sep } from "node:path";
import ts from "typescript";
import {
  allowed,
  internalEdgeAllowed,
  isCoreForbiddenExternal,
  shortName,
} from "./boundary-rules.mjs";
import { discoverWorkspaces } from "./workspace-utils.mjs";

/** @param {string} dir @returns {string[]} */
function sources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return ["node_modules", "dist", "build", "coverage", ".next"].includes(
        entry.name,
      )
        ? []
        : sources(path);
    return entry.isFile() &&
      /\.(?:[cm]?[jt]sx?)$/.test(entry.name) &&
      !entry.name.endsWith(".d.ts")
      ? [path]
      : [];
  });
}

/** @param {string} file @returns {string[]} */
export function importsIn(file) {
  const tree = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    extname(file).includes("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  /** @type {string[]} */
  const found = [];
  /** @param {import('typescript').Node} node */
  function visit(node) {
    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteralLike(node.argument.literal)
    )
      found.push(node.argument.literal.text);
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    )
      found.push(node.moduleSpecifier.text);
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) &&
          node.expression.text === "require")) &&
      node.arguments.length &&
      ts.isStringLiteralLike(node.arguments[0])
    )
      found.push(node.arguments[0].text);
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return found;
}

/** @param {string} value */
function packageName(value) {
  return value.startsWith("@")
    ? value.split("/").slice(0, 2).join("/")
    : value.split("/")[0];
}

/** @param {string} root @returns {string[]} */
export function checkBoundaries(root) {
  const workspaces = discoverWorkspaces(root);
  /** @type {string[]} */
  const errors = [];
  const names = new Set(workspaces.map(({ manifest }) => manifest.name));
  if (names.size !== workspaces.length)
    errors.push("Workspace names must be unique.");
  for (const { dir, manifest } of workspaces) {
    const name = manifest.name;
    if (typeof name !== "string" || !Object.hasOwn(allowed, shortName(name))) {
      errors.push(
        `${dir}: unknown workspace name; update the reviewed package map and boundary rules`,
      );
      continue;
    }
    const declared = {
      ...manifest.dependencies,
      ...manifest.peerDependencies,
      ...manifest.optionalDependencies,
    };
    const allDeclared = { ...declared, ...manifest.devDependencies };
    for (const dep of Object.keys(allDeclared)) {
      if (
        dep.startsWith("@clothing-kit/") &&
        (!names.has(dep) || !internalEdgeAllowed(name, dep))
      )
        errors.push(
          `${name}: disallowed or missing internal dependency ${dep}`,
        );
      if (name === "@clothing-kit/canvas-core" && isCoreForbiddenExternal(dep))
        errors.push(`${name}: forbidden dependency ${dep}`);
    }
    for (const file of sources(dir)) {
      for (const spec of importsIn(file)) {
        if (spec.startsWith(".")) {
          const target = resolve(file, "..", spec);
          const rel = relative(dir, target);
          if (rel === ".." || rel.startsWith(`..${sep}`))
            errors.push(`${file}: relative import escapes workspace: ${spec}`);
          continue;
        }
        if (spec.startsWith("node:") || builtinModules.includes(spec)) continue;
        const dep = packageName(spec);
        if (dep === name) continue;
        if (!Object.hasOwn(allDeclared, dep))
          errors.push(`${file}: undeclared import ${spec}`);
        if (
          dep.startsWith("@clothing-kit/") &&
          (!names.has(dep) || !internalEdgeAllowed(name, dep))
        )
          errors.push(`${file}: disallowed internal import ${spec}`);
        if (
          name === "@clothing-kit/canvas-core" &&
          isCoreForbiddenExternal(dep)
        )
          errors.push(`${file}: forbidden core import ${spec}`);
      }
    }
  }
  return errors;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(import.meta.filename)
) {
  const workspaces = discoverWorkspaces(process.cwd());
  const errors = checkBoundaries(process.cwd());
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else
    console.log(
      workspaces.length
        ? `Boundary checks passed for ${workspaces.length} workspace(s).`
        : "No workspaces found; package boundary checks skipped.",
    );
}
