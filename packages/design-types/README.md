# @clothing-kit/design-types

Node-compatible, Zod-backed canonical print document contract. The package is private and not published; the root workspace builds it. Public entry: `@clothing-kit/design-types` (ESM plus declarations). No CommonJS export is promised. Runtime dependency: Zod. There is no renderer, UI, DOM, database, provider or engine dependency.

## Usage

```ts
import {
  parseDesignDocument,
  serializeDesignDocument,
  deserializeDesignDocument,
} from "@clothing-kit/design-types";

const design = parseDesignDocument(untrustedValue);
const json = serializeDesignDocument(design);
const restored = deserializeDesignDocument(json);
```

Exports: `CURRENT_SCHEMA_VERSION`, `designDocumentSchema` (Zod v1 validation), `DesignDocument` and `DesignElement` types, and the three functions above. Parsing/serialization throw `ZodError` with an `issues` array of `code`, `path` and `message`; use `designDocumentSchema.safeParse` for non-throwing current-version validation. Invalid JSON and unsupported versions also produce structured `ZodError` issues. Serialization accepts current v1 only and sorts object keys recursively; array order is preserved and meaningful. Parsing migrates supported versions first. Neither operation saves data.

## Contract and geometry

See [document contract](../../docs/architecture/design-document.md) for the exact units, coordinates, geometry, bounds, migration and safety rules. Strict schemas reject unknown fields, including viewport, UI, asset URLs, and renderer nodes. Asset IDs resolve through host adapters; metadata is not proof of ownership or safe content. The current extension mechanism is a versioned discriminated `kind` union: new kinds require a schema/version and migration decision, not arbitrary unvalidated payloads. All persisted edits in future engines must go through validated commands.

## Checks

From the root: `npm ci`, `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:boundaries`. Package test builds and tests the declared ESM and TypeScript entry points in Node. No browser is required. This package is not release-ready until license and publication policy are resolved.

## Local verification (2026-12-13)

Linux, Node `v22.22.3`, npm `10.9.8`; commands run serially from the root:

| Command                    | Exit | Result                                                                                                           |
| -------------------------- | ---: | ---------------------------------------------------------------------------------------------------------------- |
| `npm ci`                   |    0 | 115 packages installed, 117 audited, 0 vulnerabilities; ESLint 9.39.4 deprecation warning.                       |
| `npm run format:check`     |    0 | All matched files passed (root exclusions apply).                                                                |
| `npm run lint`             |    0 | Root tooling and `design-types` lint passed.                                                                     |
| `npm run typecheck`        |    0 | Root tooling and `design-types` TypeScript passed.                                                               |
| `npm test`                 |    0 | 2 root boundary tests and 10 package tests passed; package test built and typechecked its public-entry consumer. |
| `npm run build`            |    0 | `design-types` ESM and declaration build passed.                                                                 |
| `npm run check:boundaries` |    0 | One workspace passed the existing guard.                                                                         |
| `git diff --check`         |    0 | No whitespace errors.                                                                                            |

The boundary guard and dependency test do not prove all possible transitive runtime or supply-chain properties. No published tarball or remote CI success is claimed.
