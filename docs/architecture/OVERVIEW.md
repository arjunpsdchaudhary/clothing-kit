# Architecture overview

**Status: approved architecture direction (2026-12-13); not yet a public API.** The owner approved the package map and five ADRs. The map is the intended target, not an instruction to create all packages now. Names are planning names, not published artifacts.

## Package map and adoption

| Workspace (`@clothing-kit/` prefix)                              | Responsibility / independent adoption                                                                         | Allowed direct internal dependencies                |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `design-types`                                                   | Versioned, validated print document, migrations and stable asset references                                   | none                                                |
| `canvas-core`                                                    | Node-safe commands, history, geometry and editing state; usable without UI                                    | `design-types`                                      |
| `renderer-contracts`                                             | Renderer-neutral render descriptions and extension contracts; create only if a separate boundary is justified | `design-types`                                      |
| `renderer-konva`                                                 | Konva implementation of renderer contracts                                                                    | `design-types`, `renderer-contracts`                |
| `editor-react`                                                   | Optional React editor, injected renderer and replaceable tools/panels                                         | `design-types`, `canvas-core`, `renderer-contracts` |
| `ai-core`                                                        | Provider-neutral tasks, capabilities, action plans and orchestration; optional                                | `design-types`, `canvas-core`                       |
| `ai-provider-openai`, `ai-provider-google`, `ai-provider-ollama` | Separate optional vendor adapters; examples, not mandatory first providers                                    | `ai-core`                                           |
| `export-engine`                                                  | Print preflight and physical output                                                                           | `design-types`, `renderer-contracts`                |
| `garment-preview-three`                                          | Separate 3D garment mapping and preview                                                                       | `design-types`                                      |
| `playground` (app)                                               | Reference host, demo and manual QA; composition root                                                          | any of the above                                    |

No commerce, auth, database or provider implementation is owned by the reusable editor. A host injects persistence and asset adapters rather than making the core depend on a storage vendor. Storage contracts belong initially with the consuming host/integration boundary; create a separate contract package only if real independent reuse warrants it. A docs site or commerce application is future work and needs a reviewed map/rule change before adding a workspace.

## Dependency graph

Arrows **always mean “imports/depends on”**; arrows are not data flow. Only listed edges are permitted, not mandatory. Internal dependencies must be declared and use public package entry points, not relative cross-package paths.

```text
canvas-core --------------------------> design-types
renderer-contracts -------------------> design-types
renderer-konva -----------------------> renderer-contracts, design-types
editor-react -------------------------> canvas-core, renderer-contracts, design-types
ai-core ------------------------------> canvas-core, design-types
ai-provider-{openai,google,ollama} ---> ai-core
export-engine ------------------------> renderer-contracts, design-types
garment-preview-three ----------------> design-types
playground ---------------------------> chosen packages above
```

The host wires an AI proposal to validation and commands; this is a runtime data flow, **not** a reverse dependency from `canvas-core` to AI. Likewise the 3D preview consumes document snapshots, not editor internals. A renderer does not own mutations. Provider packages do not import canvas-core internals. No saved document contains viewport/selection, provider configuration or credentials.

## Audit-informed decisions

The [canvas-studio audit](../reference-audits/canvas-studio.md) supports a single command path, undoable transactions, pure shape definitions, renderer-neutral descriptions, registry-driven extensions and an optional React UI. Its fixed pixel-like 1200×760 artboard is not our physical document model; base64/local storage is not a production asset pipeline; its single application tree is not proof of independently installable packages. Source observations and limited runtime checks are not production or accessibility certification. Keep 2D authoring limited to the printable surface, with garment previews separate.

## Decisions and further work

- [ADR 0001: physical geometry](adr/0001-geometry-units.md)
- [ADR 0002: renderer and extensions](adr/0002-renderer-extensions.md)
- [ADR 0003: package boundaries](adr/0003-package-boundaries.md)
- [ADR 0004: persistence and assets](adr/0004-persistence-assets.md)
- [ADR 0005: provider-independent AI](adr/0005-provider-independent-ai.md)
- [ADR 0006: headless commands and atomic history](adr/0006-canvas-core-commands.md) (proposed)

ADRs 0001–0005 are accepted as architectural direction; ADR 0006 is proposed. The v1 document decisions are specified below; renderer extension signatures are described in the renderer-contracts README; other package export formats remain deferred and must not be inferred as implemented contracts. See [tooling](../TOOLING.md), [release policy](../RELEASING.md) and [roadmap](../ROADMAP.md).

## Design document contract

The initial implemented v1 contract and its coordinate, precision, validation and migration rules are documented in [design-document.md](design-document.md). Milestone 1 is complete: [PR #9](https://github.com/arjunpsdchaudhary/clothing-kit/pull/9) was merged and [PR CI run #15](https://github.com/arjunpsdchaudhary/clothing-kit/actions/runs/49093612283) and [post-merge CI run #16](https://github.com/arjunpsdchaudhary/clothing-kit/actions/runs/49093852311) passed.

## Extension responsibility

Milestone 3A implements renderer-contract registration for custom object/primitive representations. This is not a Milestone 2 `canvas-core` registry: rendering extensions belong at the renderer boundary, while core owns validated commands and state. The v1 document is a strict union; a new persisted kind requires a separately reviewed, versioned `design-types` contract and migration strategy before core can accept it. A renderer registration alone cannot add document kinds or bypass validation, and any future core-level semantics require separate review. The renderer contract introduces trusted transient representation factories, not opaque persisted payloads.
