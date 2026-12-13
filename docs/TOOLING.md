# Workspace tooling and verification

Use Node 22 (`.nvmrc`) and npm 10. Install from the committed lockfile with `npm ci`. Root npm workspaces use `packages/*` and `apps/*`; `design-types` and `canvas-core` are present. No application workspace is implemented.

Run serially from the repository root:

```sh
npm ci
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm run check:boundaries
```

`npm run format` applies Prettier; the reference audit is intentionally ignored because it preserves exact command output. ESLint and TypeScript currently cover the root `.mjs` tooling, with Node's test runner for its tests. Build, lint, typecheck and test dispatch serially to each actual workspace and require each to define the corresponding script. With zero workspaces they explicitly say **skipped**, not passed package builds/tests. Each new workspace must add its own appropriate lint/typecheck/test/build config and meaningful tests; root ESLint/tsconfig do not automatically configure future package source.

The boundary guard checks discovered `packages/*` and `apps/*` manifests against the proposed internal graph, rejects unknown/missing/disallowed workspace edges, scans static imports/exports, TypeScript import types and literal `require`/dynamic imports for undeclared or disallowed imports, rejects relative paths escaping a workspace, and blocks common forbidden direct `canvas-core` dependencies/imports. The fixture tests exercise allow and deny cases. It is an early guard, **not proof of transitive dependency purity**: aliases, computed imports, symlinks, DOM globals, Node-only execution, bundled dependencies, package exports and all possible provider/vendor packages need further checks as implementations arrive. The root packed-consumer test additionally exercises both package tarballs and inspects the installed transitive runtime tree; see the [canvas-core README](../packages/canvas-core/README.md) for scope and limitations. Review dependencies and add further purity tests as packages grow.

GitHub Actions runs the same commands on pushes and PRs, with read-only repository permissions. Formatting does not certify the preserved reference log. CI becomes evidence only after the remote workflow runs; local checks do not prove GitHub Actions passed.

## Foundation verification evidence (2026-12-13)

Local Linux, Node `v22.22.3`, npm `10.9.8`, commands run serially:

| Command                    | Exit | Result                                                                                        |
| -------------------------- | ---: | --------------------------------------------------------------------------------------------- |
| `npm ci`                   |    0 | 91 packages installed, 92 audited, 0 vulnerabilities; npm warned ESLint 9.39.4 is deprecated. |
| `npm run format:check`     |    0 | All matched files passed; excluded files above are not checked.                               |
| `npm run lint`             |    0 | Root tooling passed; package lint skipped (no workspaces).                                    |
| `npm run typecheck`        |    0 | Root tooling passed; package typecheck skipped (no workspaces).                               |
| `npm test`                 |    0 | 2 boundary fixture tests passed; package tests skipped (no workspaces).                       |
| `npm run build`            |    0 | No workspaces; package build skipped.                                                         |
| `npm run check:boundaries` |    0 | No workspaces; package scan skipped. Fixture tests above exercised guard behavior.            |
| `git diff --check`         |    0 | No whitespace errors in tracked changes.                                                      |

These results cover the foundation, not the reference repository checks or a future package implementation. The current guard tests are fixtures and do not establish that a package has passed boundary review.
