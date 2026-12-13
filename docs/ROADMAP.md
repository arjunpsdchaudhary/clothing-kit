# Roadmap and milestone tracking

Milestones are completed by evidence, not by elapsed time. A milestone is not complete until its acceptance criteria are met, tests are green, documentation is updated, and the review is accepted.

## Milestone 0 — Product and repository foundation

**Status:** Complete (foundation scope)

- [x] Establish project purpose and package adoption levels.
- [x] Define agent and contributor workflow.
- [x] Establish roadmap and architecture documentation locations.
- [x] Complete and document the source-level reference audit and available runtime/visual verification; record remaining coverage gaps as deferred QA.
- [x] Approve [package map and dependency graph](architecture/OVERVIEW.md) (owner approval recorded 2026-12-13).
- [x] Approve [initial ADRs](architecture/OVERVIEW.md#decisions-and-further-work) (ADRs 0001–0005 accepted 2026-12-13).
- [x] Establish [workspace and CI conventions](TOOLING.md) for formatting, linting, typecheck, tests, builds and boundary checks. Package-specific checks remain to be added when packages exist; post-merge GitHub Actions CI passed for merge commit `d833ae2`.
- [x] Establish [release/versioning conventions](RELEASING.md); publication remains blocked on license, ownership and package readiness.

**Evidence and remaining limitations:** The [reference audit](reference-audits/canvas-studio.md) records source inspection and partial runtime/visual verification (PR #5). Reference lint reported 24 errors and one warning; the build passed only with a dummy `DATABASE_URL`, not a real database. Visual screenshots were temporary, not retained artifacts. Real-device accessibility, complete keyboard/touch coverage, export fidelity, live database and remote AI integration remain unverified and are deferred to the relevant implementation/QA milestones. The owner approved the package map and ADRs on 2026-12-13. PR #6 established tooling; post-merge GitHub Actions CI passed on `d833ae2`. There are no implementation packages yet, so package-specific build and dependency checks skip rather than prove package behavior. Release readiness remains blocked on license, ownership and package readiness.

**Exit criteria:** A developer can understand the product, its package layers, boundaries, milestone process and contribution workflow from repository docs alone. Architecture is approved before foundational code is generated.

## Milestone 1 — Design document contract

**Status:** Complete. The [v1 contract](architecture/design-document.md) was merged in [PR #9](https://github.com/arjunpsdchaudhary/clothing-kit/pull/9); [PR CI run #15](https://github.com/arjunpsdchaudhary/clothing-kit/actions/runs/49093612283) and [post-merge CI run #16](https://github.com/arjunpsdchaudhary/clothing-kit/actions/runs/49093852311) passed. The [package README](../packages/design-types/README.md) records local checks. Publication remains blocked on license and release readiness.

- Canonical Zod-backed design document schema.
- Physical print-area dimensions and units.
- Front/back/other print surfaces and print constraints.
- Stable asset references and asset metadata.
- Cross-reference validation (objects, layers, surfaces, assets).
- Explicit schema version and migration registry.
- Serialization/deserialization tests and invalid-document fixtures.

**Exit criteria:** Valid documents round-trip; invalid references and print constraints are rejected with useful structured errors; schema evolution has an explicit migration path.

## Milestone 2 — Framework-independent canvas core

**Status:** Complete. The headless engine implementation is in [PR #11](https://github.com/arjunpsdchaudhary/clothing-kit/pull/11), and packed-consumer/runtime-boundary hardening is in [PR #13](https://github.com/arjunpsdchaudhary/clothing-kit/pull/13). The final Milestone 2 acceptance review is recorded in [issue #10](https://github.com/arjunpsdchaudhary/clothing-kit/issues/10). PR-head CI and post-merge CI for PR #13 passed. The [canvas-core README](../packages/canvas-core/README.md) and [ADR 0006](architecture/adr/0006-canvas-core-commands.md) document the public API, verification evidence and remaining limitations. Custom object/primitive registration remains deferred to Milestone 3; v1 remains a strict union and renderer extensibility must not bypass canonical validation.

- Node-compatible TypeScript package.
- Editor engine and immutable document state.
- Serializable commands and command validation.
- Undo/redo, transaction grouping and rollback.
- Selection and viewport separated from persistent document.
- Geometry operations in canonical units.
- No DOM/React/Konva/Next/database/auth/AI SDK dependency.

**Exit criteria:** Core tests run in plain Node test environment; package dependency audit proves the boundary; consumers can create/edit/serialize a document without importing UI packages.

## Milestone 3 — Renderer and customizable React editor

**Status:** Implementation-complete for the current editor slice. Renderer contracts and the optional Konva adapter were merged in [PR #16](https://github.com/arjunpsdchaudhary/clothing-kit/pull/16); the customizable React editor was merged and reviewed in [PR #18](https://github.com/arjunpsdchaudhary/clothing-kit/pull/18). The current documented slots support the exit criteria for custom UI composition. Physical-device, screen-reader and cross-browser verification remain outstanding follow-up QA, not completed acceptance evidence. See the [renderer contracts](../packages/renderer-contracts/README.md), [Konva adapter](../packages/renderer-konva/README.md) and [React editor](../packages/editor-react/README.md).

- Renderer-neutral render descriptions.
- Renderer adapter contract.
- Konva adapter as an implementation, not a core dependency.
- Design and test custom object/primitive registration at the renderer-contract boundary; a new persisted kind first requires a reviewed, versioned `design-types` schema and migration strategy. Renderer registration alone cannot add document kinds or bypass validated core commands.
- React editor package with replaceable panels, toolbar actions and slots.
- Responsive desktop/tablet/mobile layouts and accessible interactions.

**Exit criteria:** A developer can use the engine with a custom UI, or mount the standard React editor and replace/extend documented components without forking the package.

## Milestone 4 — Playground and product-quality UX

**Status:** In progress. Issue #19 delivered an initial command-based reference playground in PR #20. Issue #21 adds direct move and resize interactions for text and shapes; broader milestone work and accessibility/device QA remain outstanding.

- Reference editor experience based on the audited `canvas-studio` interaction patterns.
- Printable area only in the 2D authoring canvas.
- Assets, uploads, shapes, drawing, text, layers, inspector, alignment and history.
- Front/back print-surface switching.
- Responsive mobile-first workflows.
- Visual regression and end-to-end tests.
- Multi-selection, group manipulation, rotation and alignment snapping with visible guides (implemented for text/shape in the reference playground via Issue #23).
- Zoom, fit-to-print-area and panning that stay outside the persisted document (implemented as transient viewport state via Issue #23).

**Exit criteria:** The playground demonstrates the public packages, and key editing flows work across desktop and mobile.

## Milestone 5 — AI core and provider adapters

- Provider-neutral task/request/response contracts.
- Capability discovery (text, tool calling, image generation, structured output, etc.).
- Provider/model configuration independent from document format.
- At least two interchangeable provider adapters plus deterministic mock.
- Retry, timeout, cancellation, rate-limit and provider error normalization.
- Fallback/routing policy configurable by host application.
- Strict validation and command-based application of AI action plans.

**Exit criteria:** Switching providers requires configuration/adapter selection, not changes to canvas-core, document schema or editor UI. Missing provider capabilities fail gracefully.

## Milestone 6 — Print export and preflight

- Print-size raster/vector export.
- DPI and pixel dimension calculations.
- Transparent background and color handling policy.
- Font/asset embedding or packaging strategy.
- Bleed/safe-area/print-boundary checks where supported.
- Preflight report with actionable warnings/errors.

**Exit criteria:** Exported output is reproducible and validated against the selected print surface and export profile.

## Milestone 7 — 3D garment preview

- Separate Three.js package.
- Garment model and print-surface definitions.
- UV/texture mapping from canonical design document.
- Front/back garment views and material configuration.
- Preview quality and performance tests.

**Exit criteria:** 3D preview consumes the same canonical design document without importing or changing canvas-core.

## Milestone 8 — Integration, persistence and production workflows

- Host-injected persistence and asset storage adapters.
- Integration examples for Next.js and a plain React application.
- Commerce and order handoff boundaries.
- Production files, order snapshots and manufacturing metadata.
- Security, operational and deployment documentation.

**Exit criteria:** An external developer can integrate the chosen package level using docs and examples; production workflows do not leak into the reusable editor packages.

## Milestone 9 — Package hardening and release

- Public API review and semver policy.
- Package-level README and API reference.
- ESM/CJS policy decision, type declarations and package exports.
- Bundle/dependency checks and install-from-tarball integration tests.
- Changelog, license, security policy and release automation.

**Exit criteria:** Each intended package can be installed and used independently according to its documented dependency requirements.

## Current execution rule

Work only on the active milestone. Keep future work as roadmap items or issues. Update this document when a milestone changes status, with links to the PRs and verification evidence.
