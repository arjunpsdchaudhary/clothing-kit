# Reference audit: canvas-studio

**Repository:** https://github.com/arjunpsdchaudhary/canvas-studio  
**Branch audited:** `main`  
**Audit type:** Source/documentation inspection through GitHub repository files  
**Status:** Partial source audit; runtime verification and visual screenshot review remain outstanding.

This audit records observed design and implementation patterns. It does not certify the reference repository as production-ready and does not recommend copying it wholesale.

## 1. Repository shape

The inspected repository contains 87 tracked files across:

- Engine: editor, store, commands, invariants, serialization, layers, geometry and snapping.
- Shape definitions: rect, circle, line, polygon, star, text, image and stroke.
- Renderer: Konva primitive registry and primitive implementations.
- React UI: app composition, toolbar, canvas, inspector, AI panel and hooks.
- AI: provider interface, OpenAI, Gemini, Ollama and mock implementations, prompt and tool execution.
- Next.js application routes and PostgreSQL/Drizzle persistence.
- Six Vitest test files covering engine, AI, purity, registry, serialization and snapping.
- Documentation for architecture, extending, AI, drawing and snapping.

The project is a combined Next.js application and editor implementation, not yet a clean independently publishable package workspace.

## 2. UI and interaction patterns worth carrying forward

### Overall workspace

The app composition uses a dark top bar, a narrow vertical tool dock, a central canvas workspace, and a right-side contextual panel. The layout is intentionally restrained: neutral backgrounds, fine borders, small typography, compact controls, and a violet accent for active actions.

The top bar includes document naming/save state, undo/redo, library, save and export. The tool dock groups navigation, creation and drawing actions. The right panel switches between Design, Layers and AI.

### Canvas

The canvas uses a dotted neutral workspace background, a centered artboard, zoom controls and a small status indicator. The canvas supports select, pan, marquee selection, drawing, erasing, text editing, snapping guides, zoom-to-pointer and fit-to-view.

Temporary pointer interactions (marquee and draft strokes) are kept outside persistent document state. Completed edits enter the editor through public methods.

### Toolbar and creation

The shape menu groups presets into categories. Text, image upload, drawing and eraser tools are separate actions. Drawing settings appear contextually when a drawing tool is active. Duplicate, delete and grid actions are available as secondary tools.

### Inspector and layers

The inspector derives type-specific controls from shape definitions instead of hardcoding every shape's properties. It exposes transform, opacity, style, alignment and layer operations. The layer panel includes selection, visibility, lock, reorder and delete controls.

### Responsive behavior

At narrower widths, the right inspector becomes a bottom sheet with backdrop and close action. Design and AI entry points remain available over the canvas. The top bar hides lower-priority actions and history controls on very small screens. Reduced-motion preferences are respected.

This is a useful responsive interaction pattern, but it is not evidence of complete mobile-first parity. Touch target sizes, keyboard alternatives, screen-reader behavior, mobile drawing ergonomics and real-device testing need separate acceptance criteria.

## 3. Engine architecture worth preserving

- One editor/store owns document state; React subscribes to snapshots rather than maintaining a second shape model.
- Persistent edits flow through editor methods and a command manager.
- Commands capture before/after state, support undo/redo and can be grouped in transactions.
- Selection and viewport are treated as non-undoable view state.
- Shape geometry/style are opaque to the base Shape type; each ShapeTypeDefinition owns bounds, translation, resizing, properties and render description.
- Definitions are intended to be pure and Node-safe.
- Shape definitions emit renderer-neutral RenderNode descriptions; a registry maps node kinds to Konva primitives.
- Shape and renderer primitive registries support extension without changing the main render dispatch.
- Asset references are queried through shape definitions to prevent removal of referenced assets.
- Serialization uses a versioned JSON envelope and checks document invariants.

The extension guide provides a concrete custom badge example, including engine definition and renderer primitive registration. This is one of the strongest ideas to retain for developers who want to build their own UI or renderer.

## 4. Test strategy observed

The repository includes Vitest tests for engine behavior, AI execution, definition purity, renderer registry dispatch, serialization and snapping. The purity tests explicitly check Node execution without browser globals and scan shape definition files for forbidden dependencies.

The package manifest has TypeScript, ESLint, Next.js, Vite and Vitest, but the inspected scripts do not include a `test` or `test:run` command. The project should expose a deterministic test script and CI workflow.

**Important limitation:** This audit inspected source and configuration. Tests, lint, typecheck, build, runtime UI, mobile behavior and actual provider requests were not executed as part of this inspection. No green status is claimed.

## 5. Gaps to address in Clothing Kit

### Document and print model

- The reference uses a fixed `1200 × 760` artboard and pixel-like geometry.
- It does not provide a canonical apparel document contract with print surfaces, physical millimetre dimensions, print constraints, bleed/safe zones, or garment-specific metadata.
- Serialization versioning exists, but a formal migration registry and strongly validated schema boundary are not evident in the inspected implementation.
- The reference artboard should not become the Clothing Kit persisted geometry model.

### Package and framework boundaries

- Engine source appears thoughtfully separated from React/Konva, but it resides in a single application source tree.
- The base document types are TypeScript interfaces and opaque `unknown` geometry/style; Clothing Kit needs a validated, public document schema and a clear extension contract.
- The repository combines app routes, UI, engine, providers and database dependencies in one project. Clothing Kit must turn the valuable boundaries into independently consumable packages with tested package exports.
- Consumers should be able to import design-types or canvas-core without installing React, Konva, Next.js, database drivers or AI SDKs.

### AI architecture

- The reference has three concrete adapters (OpenAI, Gemini, Ollama) and a common `generate` interface.
- This is a useful starting point, but the common interface mainly covers prompt, document, abort signal, message and tool calls.
- Provider/model capability discovery, normalized error categories, configurable routing/fallback, quota policy, retry rules, usage accounting and image-generation capabilities are not represented as a complete provider-neutral platform contract.
- The tool parser performs useful boundary checks, but validation is not a complete schema-validation system for every tool argument.
- Clothing Kit must keep provider SDKs and credentials outside canvas-core and route all accepted AI edits through validated commands/transactions.
- A deterministic mock adapter should support playground and CI without requiring API keys.

### Apparel-specific UX and production

- The reference is a general-purpose graphic editor, not a garment print editor.
- Clothing Kit needs explicit print-surface selection (for example front/back), print-area dimensions and constraints, print preflight, physical export, and a separate Three.js garment preview.
- The 2D authoring area must show only the printable surface, not a T-shirt mockup.
- Uploads and image assets need a scalable storage abstraction; base64/local storage is not a production asset pipeline.

### Operational and developer experience

- Add CI for formatting, lint, typecheck, unit tests, package builds, dependency-boundary checks and UI end-to-end tests.
- Add package-specific READMEs and examples, public API documentation, versioning/release policy and install-from-tarball tests.
- Add accessibility and responsive visual regression coverage.
- Separate the reusable editor from commerce, auth, user accounts and production operations.

## 6. Recommended Clothing Kit decisions to approve

1. Use `design-types` as the canonical Zod-backed, versioned document contract.
2. Use millimetres as canonical print-surface geometry; keep viewport and UI state separate.
3. Keep `canvas-core` plain Node-compatible and framework/vendor independent.
4. Use renderer-neutral render descriptions and pluggable renderer adapters.
5. Offer a customizable React editor as an optional package, with documented component slots and extension APIs.
6. Treat the playground as a reference host application that consumes the public packages.
7. Put provider-neutral AI contracts/orchestration in `ai-core`; isolate each provider in its own adapter; apply validated proposals through core commands.
8. Keep 3D garment preview and print export separate from the 2D engine.
9. Prove each package boundary with automated dependency and consumer tests, not documentation alone.

## 7. Follow-up audit work

- [ ] Execute the reference project's documented test, lint, typecheck and build commands in a safe local environment.
- [ ] Inspect complete AI panel/provider selection and server API key handling.
- [ ] Inspect API route validation and persistence schema.
- [ ] Run the UI and capture desktop, tablet and mobile screenshots for direct visual review.
- [ ] Inspect accessibility and keyboard/touch interactions manually.
- [ ] Record any source-level defects discovered during execution.

## Source files inspected

Selected files include `README.md`, `package.json`, `vite.config.ts`, `tsconfig.json`, `docs/ARCHITECTURE.md`, `docs/EXTENDING.md`, `docs/AI.md`, `docs/DRAWING.md`, `src/engine/editor.ts`, `src/engine/commands.ts`, `src/engine/invariants.ts`, `src/engine/serialization.ts`, `src/engine/types.ts`, `src/react/App.tsx`, `Toolbar.tsx`, `Canvas.tsx`, `Inspector.tsx`, `src/app/globals.css`, provider implementations and selected tests.
