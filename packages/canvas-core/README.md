# @clothing-kit/canvas-core

A private, Node-compatible, framework-independent editing engine over `@clothing-kit/design-types` v1. From the workspace root run `npm ci`, then `npm run build`; package builds/typechecks first build `design-types`. ESM and TypeScript declarations are exposed from `@clothing-kit/canvas-core`; CommonJS and publishing are not supported yet.

```ts
import {
  createCanvasEngine,
  type CanvasCommand,
} from "@clothing-kit/canvas-core";
const engine = createCanvasEngine(validDocument);
const command: CanvasCommand = {
  type: "element.translate",
  id: "shape_1",
  dx: 2.5,
  dy: 0,
};
engine.execute(command);
const { document, selection, viewport, canUndo, canRedo } = engine.snapshot();
engine.undo();
```

## Public API and state

Exports are `CanvasEngine`, `createCanvasEngine`, `parseCanvasCommand`, `CanvasError` and types `CanvasCommand`, `CanvasErrorCode`, `CanvasIssue`, `EditorSnapshot`, `Viewport`. Construction requires a valid **current v1** design document; it does not migrate legacy input. Parse/migrate using `design-types` first. Commands and document inputs are checked as plain JSON data, then the canonical schema validates the result. Returned snapshots and accepted inputs are detached copies: mutating them cannot mutate the engine. There are no subscriptions, resources, disposal method or async operations.

`snapshot()` returns the document plus transient selection (element IDs), viewport `{ x, y, zoom }` and history availability. Selection requires distinct existing IDs; viewport coordinates are finite transient numbers and zoom must be positive. `setSelection` and `replaceSelection` both replace the whole selection and validate it atomically; `replaceSelection` is the documented helper for one-step modifier/marquee selection updates in UI adapters. Changes to selection or viewport never enter the document or history. When a document change, undo or redo removes selected elements, selection is pruned; restoring an element does not restore selection. Viewport is unchanged by history.

## Commands and transactions

JSON command variants are `{type: "element.add", element}`, `{type: "element.replace", id, element}`, `{type: "element.remove", id}`, `{type: "element.translate", id, dx, dy}`, and `{type: "element.rotate", id, rotation}`. Replace uses a **complete** v1 element with the same ID, not a partial patch. Add/replace support all v1 element kinds; layers, surfaces and assets must already exist. `parseCanvasCommand` checks JSON, keys, element shape and delta precision; document-dependent IDs, references, uniqueness and printable bounds are checked on execution. Inputs containing functions, undefined, nonfinite numbers, negative zero, BigInt, symbols, class instances, accessors, holes or cycles are rejected rather than silently coerced by JSON. Plain objects and dense arrays only.

`execute(command)` and `transaction(commands)` synchronously return true on a document change and false for an empty or net-no-op batch. A transaction is a flat array (nested arrays/callback transactions are rejected); each intermediate document must be valid. Successful batches create exactly one undo step, failed batches change nothing, including history and transient state. No-op batches create no history and preserve redo. Undo/redo return false at boundaries; a successful new document change after undo clears redo. History is unbounded and in-memory; hosts should avoid unbounded editing sessions until a history limit is designed.

Translation deltas are mm with at most three decimals and are added in integer thousandths. `element.rotate` takes an **absolute** angle with at most two decimals; it is normalized into `[0, 360)` at hundredth-of-a-degree precision and then validated against the v1 schema, so a rotation that pushes the rotated frame outside the printable area fails atomically. Element frame rotation and printable bounds are validated by the existing v1 schema; no viewport/pixel conversions or implicit rounding are performed. A change that leaves the printable area, including its rotated frame, fails atomically. There is no standalone geometry or core extension registry. Milestone 3 will design and test custom object/primitive registration at the renderer-contract boundary, because rendering is an adapter concern rather than core state ownership. The v1 document stays a strict union: a new persisted kind first requires a separately reviewed, versioned `design-types` contract and migration strategy. Renderer registration alone cannot introduce a document kind or bypass validated core commands; future core-level semantics require separate review.

## Errors and limits

`CanvasError` exposes `code` and `issues` (`path`, `message`): `INVALID_JSON`, `INVALID_COMMAND`, `INVALID_DOCUMENT`, `NOT_FOUND` or `INVALID_TRANSIENT`. Document validation issues preserve schema paths; transaction errors prefix the command index. JSON validation errors on the entire transaction already contain array-index paths. Invalid input leaves engine state unchanged. Extremely deep or huge input and hostile proxies are not resource-limited or a security sandbox; hosts should impose input size and trust limits.

No renderer, UI, database, asset storage, AI, collaboration, persistence, command rebase, history limit or plugin framework is included. Runtime dependency checks inspect the installed npm tree and emitted entry import, but do not prove every dynamic import, transitive source, bundle or runtime environment is safe. See [ADR 0006](../../docs/architecture/adr/0006-canvas-core-commands.md).

## Local verification (2026-12-13)

Linux, Node `v22.22.3`, npm `10.9.8`; generated package `dist` directories were removed first, then these root commands ran serially:

| Command                    | Exit | Result                                                                                            |
| -------------------------- | ---: | ------------------------------------------------------------------------------------------------- |
| `npm ci`                   |    0 | 116 packages installed, 119 audited, 0 vulnerabilities; ESLint 9.39.4 deprecation warning.        |
| `npm run format:check`     |    0 | All matched files passed; root exclusions apply.                                                  |
| `npm run lint`             |    0 | Root and both workspaces passed.                                                                  |
| `npm run typecheck`        |    0 | Root and both workspaces passed; dependency built first.                                          |
| `npm test`                 |    0 | 2 root, 9 canvas-core and 10 design-types tests passed; public TypeScript consumer checks passed. |
| `npm run build`            |    0 | Both workspace builds passed.                                                                     |
| `npm run check:boundaries` |    0 | Existing guard passed for 2 workspaces.                                                           |
| `git diff --check`         |    0 | No tracked whitespace errors.                                                                     |

This is local evidence, not a claim that the PR's remote CI or package publication has passed.

## Packed consumer and dependency verification

Root `npm test` includes `tests/packed-consumer.test.mjs`. It builds both workspaces, uses `npm pack --offline --ignore-scripts` to create `clothing-kit-design-types-0.1.0.tgz` and `clothing-kit-canvas-core-0.1.0.tgz`, and repacks the already-installed, lockfile-pinned Zod 4.6.7 directory into `zod-4.6.7.tgz` using `npm pack --offline --ignore-scripts`. It installs all three local tarballs with `npm install --offline --ignore-scripts` in a fresh temporary directory outside the repository, using a separate initially empty npm cache. The consumer lockfile must resolve each package from its local tarball; no registry metadata is needed during the test. Zod is repacked from installed files, not the original registry archive. The test never publishes, verifies package directories are not workspace symlinks and removes the directory and cache afterwards. `NODE_PATH` and `NODE_OPTIONS` are cleared for the external consumer. The Node ESM fixture resolves both imports from the installed tarballs, validates a document, adds an element, undoes/redoes and serializes it. The root-installed TypeScript compiler checks a strict NodeNext fixture from that external directory with `skipLibCheck: false`; its resolution trace must point to the installed `dist/index.d.ts` files.

The test inspects pack file lists, public ESM/type export targets, reachable static/literal emitted JS imports and the consumer's full `npm ls --omit=dev --all --json` production tree. It asserts the observed allowlisted graph `canvas-core@0.1.0 → design-types@0.1.0 → zod@4.6.7` and no runtime dependencies for Zod, rejecting extra production/optional/peer/bundled dependencies. Boundary-guard fixtures independently cover allowed imports, forbidden core imports, missing declarations, disallowed internal edges, relative workspace escapes, literal dynamic imports, `require`, export-from and TypeScript import types; generated output and `node_modules` are excluded.

The root `npm ci` is a separate prerequisite and may access the registry when its cache is cold; building, packing and installing during this test use npm offline mode. This is not a network or security sandbox. Static import inspection cannot prove absence of computed dynamic imports, unexecuted code paths, eval, malicious dependency behavior, symlink tricks, aliases, `.d.ts` imports ignored by the guard, or all browser globals. The strict consumer tests the documented ESM path only; it does not establish CJS, publishing, other Node/npm versions or registry availability. Run `node --test tests/packed-consumer.test.mjs` and `node --test tests/boundaries.test.mjs` separately when debugging; both already run in root `npm test`.

### Issue #12 local verification (2026-12-13)

Linux, Node `v22.22.3`, npm `10.9.8`; the root command sequence was rerun serially with a fresh temporary npm cache after reproducing the earlier `ENOTCACHED` failure. The external consumer additionally used its own initially empty cache. Root `npm ci` populated dependencies and may use the network; the packed-consumer npm operations ran offline.

| Command                    | Exit | Result                                                                                                 |
| -------------------------- | ---: | ------------------------------------------------------------------------------------------------------ |
| `npm ci`                   |    0 | 116 packages installed, 119 audited, 0 vulnerabilities; ESLint 9.39.4 deprecation warning.             |
| `npm run format:check`     |    0 | All matched files passed; root exclusions apply.                                                       |
| `npm run lint`             |    0 | Root and both workspaces passed.                                                                       |
| `npm run typecheck`        |    0 | Root and both workspaces passed.                                                                       |
| `npm test`                 |    0 | 5 root tests (4 boundary and 1 packed consumer), 9 canvas-core tests and 10 design-types tests passed. |
| `npm run build`            |    0 | Both workspace builds passed.                                                                          |
| `npm run check:boundaries` |    0 | Existing guard passed for 2 workspaces.                                                                |
| `git diff --check`         |    0 | No tracked whitespace errors.                                                                          |

Separate debugging runs of `node --test tests/boundaries.test.mjs` (4 passed) and `node --test tests/packed-consumer.test.mjs` (1 passed) also completed; they are included in `npm test`. CI/review and Milestone 2 acceptance are separate from these local results.
