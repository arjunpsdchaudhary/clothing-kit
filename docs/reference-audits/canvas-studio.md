# Reference audit: canvas-studio

**Status: evidence collected; visual and accessibility coverage remains partial.** This is a reference audit, not an architecture decision or approval. Milestone 0 remains in progress.

## Scope and environment

- Reference: `arjunpsdchaudhary/canvas-studio`, clean clone of default branch at `1a99174c23903526900c16f715f24141b6da5f12`, 2026-12-13 UTC. Node `v22.22.3`, npm `10.9.8`, Linux; no database, provider keys or Ollama configured. Commands below ran serially from the clone after `npm ci`; no fixes were applied to reference source. Next's build generated a change to `next-env.d.ts` (dev routes import changed to build routes) and TypeScript generated `tsconfig.tsbuildinfo`; these are tool side effects in the temporary clone, not changes committed or pushed to the reference.
- PR #5 originally found no audit document on its branch. The separate source-level audit from PR #3 is now consolidated below; that inspection did not record an exact reference commit.
- Browser exercise: standalone Vite with `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.e2b.app npx vite --host 0.0.0.0`, HTTP 200. The initial attempted `npx vite --host 0.0.0.0 --allowedHosts .e2b.app` exited 1 because Vite's CLI does not support that option; the environment-variable invocation started successfully. Headless Chromium via Playwright, 1x device scale, clean browser contexts; mobile used touch emulation. The standalone Vite version does **not** emulate the Next.js cloud or remote AI routes, per the reference README. It is not evidence that those integrations work.
- Only the requested audit document is retained in Clothing Kit. Screenshots were captured and inspected at `/tmp/canvas-desktop.png` (1440×900), `/tmp/canvas-tablet.png` (768×1024), and `/tmp/canvas-mobile.png` (390×844). These temporary paths are session-local and are **not durable PR artifacts**; recapture them in a browser for durable visual regression evidence. No screenshots were added because the task restricts changes to this document.

## Source-level architecture and implementation audit

The following source/documentation inspection is preserved from [PR #3](https://github.com/arjunpsdchaudhary/clothing-kit/pull/3) (head `349b05451a70f0fa7e77db90677334d96b5b6870`). It inspected the reference `main` through GitHub repository files; the exact reference commit was not recorded in that audit, so do not assume it matches the later runtime checkout. The recommendations are proposals for review, not approved architecture. This audit does not certify production readiness or recommend copying the reference wholesale.

### 1. Repository shape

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

### 2. UI and interaction patterns worth carrying forward

#### Overall workspace

The app composition uses a dark top bar, a narrow vertical tool dock, a central canvas workspace, and a right-side contextual panel. The layout is intentionally restrained: neutral backgrounds, fine borders, small typography, compact controls, and a violet accent for active actions.

The top bar includes document naming/save state, undo/redo, library, save and export. The tool dock groups navigation, creation and drawing actions. The right panel switches between Design, Layers and AI.

#### Canvas

The canvas uses a dotted neutral workspace background, a centered artboard, zoom controls and a small status indicator. The canvas supports select, pan, marquee selection, drawing, erasing, text editing, snapping guides, zoom-to-pointer and fit-to-view.

Temporary pointer interactions (marquee and draft strokes) are kept outside persistent document state. Completed edits enter the editor through public methods.

#### Toolbar and creation

The shape menu groups presets into categories. Text, image upload, drawing and eraser tools are separate actions. Drawing settings appear contextually when a drawing tool is active. Duplicate, delete and grid actions are available as secondary tools.

#### Inspector and layers

The inspector derives type-specific controls from shape definitions instead of hardcoding every shape's properties. It exposes transform, opacity, style, alignment and layer operations. The layer panel includes selection, visibility, lock, reorder and delete controls.

#### Responsive behavior

Source inspection indicates that at narrower widths, the right inspector becomes a bottom sheet with backdrop and close action. Design and AI entry points remain available over the canvas. The top bar hides lower-priority actions and history controls on very small screens. A reduced-motion CSS rule is present; see the runtime spot check below.

This is a useful responsive interaction pattern, but it is not evidence of complete mobile-first parity. Touch target sizes, keyboard alternatives, screen-reader behavior, mobile drawing ergonomics and real-device testing need separate acceptance criteria.

### 3. Engine architecture worth preserving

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

### 4. Test strategy observed

The repository includes Vitest tests for engine behavior, AI execution, definition purity, renderer registry dispatch, serialization and snapping. The purity tests explicitly check Node execution without browser globals and scan shape definition files for forbidden dependencies.

The package manifest has TypeScript, ESLint, Next.js, Vite and Vitest, but the inspected scripts do not include a `test` or `test:run` command. The project should expose a deterministic test script and CI workflow.

**Source-audit limitation:** PR #3 inspected source and configuration only; it did not run tests, lint, typecheck, build, the runtime UI, mobile behavior or actual provider requests. Subsequent runtime evidence and its limitations are reported separately below; it does not make every source-level observation a verified behavior.

### 5. Gaps to address in Clothing Kit

#### Document and print model

- The reference uses a fixed `1200 × 760` artboard and pixel-like geometry.
- It does not provide a canonical apparel document contract with print surfaces, physical millimetre dimensions, print constraints, bleed/safe zones, or garment-specific metadata.
- Serialization versioning exists, but a formal migration registry and strongly validated schema boundary are not evident in the inspected implementation.
- The reference artboard should not become the Clothing Kit persisted geometry model.

#### Package and framework boundaries

- Engine source appears thoughtfully separated from React/Konva, but it resides in a single application source tree.
- The base document types are TypeScript interfaces and opaque `unknown` geometry/style; Clothing Kit needs a validated, public document schema and a clear extension contract.
- The repository combines app routes, UI, engine, providers and database dependencies in one project. Clothing Kit must turn the valuable boundaries into independently consumable packages with tested package exports.
- Consumers should be able to import design-types or canvas-core without installing React, Konva, Next.js, database drivers or AI SDKs.

#### AI architecture

- The reference has three concrete adapters (OpenAI, Gemini, Ollama) and a common `generate` interface.
- This is a useful starting point, but the common interface mainly covers prompt, document, abort signal, message and tool calls.
- Provider/model capability discovery, normalized error categories, configurable routing/fallback, quota policy, retry rules, usage accounting and image-generation capabilities are not represented as a complete provider-neutral platform contract.
- The tool parser performs useful boundary checks, but validation is not a complete schema-validation system for every tool argument.
- Clothing Kit must keep provider SDKs and credentials outside canvas-core and route all accepted AI edits through validated commands/transactions.
- A deterministic mock adapter should support playground and CI without requiring API keys.

#### Apparel-specific UX and production

- The reference is a general-purpose graphic editor, not a garment print editor.
- Clothing Kit needs explicit print-surface selection (for example front/back), print-area dimensions and constraints, print preflight, physical export, and a separate Three.js garment preview.
- The 2D authoring area must show only the printable surface, not a T-shirt mockup.
- Uploads and image assets need a scalable storage abstraction; base64/local storage is not a production asset pipeline.

#### Operational and developer experience

- Add CI for formatting, lint, typecheck, unit tests, package builds, dependency-boundary checks and UI end-to-end tests.
- Add package-specific READMEs and examples, public API documentation, versioning/release policy and install-from-tarball tests.
- Add accessibility and responsive visual regression coverage.
- Separate the reusable editor from commerce, auth, user accounts and production operations.

### 6. Proposed Clothing Kit decisions (not approved)

1. Use `design-types` as the canonical Zod-backed, versioned document contract.
2. Use millimetres as canonical print-surface geometry; keep viewport and UI state separate.
3. Keep `canvas-core` plain Node-compatible and framework/vendor independent.
4. Use renderer-neutral render descriptions and pluggable renderer adapters.
5. Offer a customizable React editor as an optional package, with documented component slots and extension APIs.
6. Treat the playground as a reference host application that consumes the public packages.
7. Put provider-neutral AI contracts/orchestration in `ai-core`; isolate each provider in its own adapter; apply validated proposals through core commands.
8. Keep 3D garment preview and print export separate from the 2D engine.
9. Prove each package boundary with automated dependency and consumer tests, not documentation alone.

### Source files inspected

Selected files include `README.md`, `package.json`, `vite.config.ts`, `tsconfig.json`, `docs/ARCHITECTURE.md`, `docs/EXTENDING.md`, `docs/AI.md`, `docs/DRAWING.md`, `src/engine/editor.ts`, `src/engine/commands.ts`, `src/engine/invariants.ts`, `src/engine/serialization.ts`, `src/engine/types.ts`, `src/react/App.tsx`, `Toolbar.tsx`, `Canvas.tsx`, `Inspector.tsx`, `src/app/globals.css`, provider implementations and selected tests.

## Automated check results

| Command | Exit | Actual result |
| --- | ---: | --- |
| `npm ci` | 0 | 425 packages installed, 426 audited; 7 vulnerabilities (4 moderate, 2 high, 1 critical); three deprecation warnings. No audit fix was run. |
| `npm run lint` | 1 | 24 errors and 1 warning. Source/config lint failures, not an install or database failure: React ref reads during render, synchronous effect state updates, a dynamically resolved component flagged by `react-hooks/static-components`, `react/no-children-prop` in a test, and one missing-alt warning. Full diagnostics below. |
| `npm run typecheck` | 0 | `tsc --noEmit` succeeded. |
| `npx vitest run` | 0 | 6 files, 35 tests passed; Vite warned about ESM syntax in a config loaded as CommonJS. The tests use the Node environment, not a browser. |
| `npm run build` | 1 | Compile and TypeScript passed; page-data collection failed for `/api/documents/[id]` with `Error: DATABASE_URL is required`. `src/db/index.ts` throws on import when the variable is missing. |
| `DATABASE_URL='postgresql://audit:audit@127.0.0.1:5432/audit' npm run build` | 0 | Diagnostic retry with a syntactically valid **dummy** URL, no database service. Build completed and listed routes. This shows page-data collection needs a value, not that PostgreSQL is reachable or cloud routes work. Real cloud use requires PostgreSQL and schema setup (`npx drizzle-kit push` per README); no credentials or real DB were supplied. |

The complete captured command output follows below (terminal ANSI color escape sequences removed for readability). Durations and npm notices are as observed, not reproducibility guarantees.

## Visual and interaction evidence

- **Desktop 1440×900:** top document/history/export bar, vertical tool dock, central 1200×760 artboard at 79% and persistent right inspector with Design/Layers/AI tabs. The starter renders an editorial composition, not an apparel print area. The image region displayed “Image unavailable”: the starter photo is externally hosted on Pexels and this environment restricts outbound hosts. This does not establish that the reference image is broken on an unrestricted network.
- **Tablet 768×1024:** artboard at 56%; tools move to a horizontal bottom dock; Design/AI open the inspector as a sheet. **Mobile 390×844:** same arrangement at 24%, with a small artboard and truncated title; undo/redo and cloud actions are hidden at this width. Initial screenshots showed no document-level horizontal overflow at these exact dimensions (scroll width equaled viewport width). This does not cover every breakpoint or landscape orientation.
- **Shape/text and history:** selecting Shapes → Rectangle increased the autosaved shape count 10→11, then Text 11→12. Ctrl+Z returned it to 11; Ctrl+Shift+Z restored 12. The inspector exposed object properties. A selected text object's X field accepted 228→250 via Enter. Clicking and dragging a canvas object selected it and left a selected text inspector; the drag was exercised but its coordinate delta was not independently asserted. Resize/rotation handles and multi-selection were not independently verified.
- **Upload/draw/erase:** a generated 1×1 PNG uploaded via the file input, produced an Image inspector and toast, and increased count 12→13. A mouse-drawn stroke and an eraser stroke increased counts to 14 and 15 respectively. This confirms stroke creation, not pixel-accurate erasure or export fidelity.
- **Layers:** the Layers tab displayed four starter layers; hide and lock changed their controls to Show and Unlock, and Add created a visible empty “New layer”. Reordering, rename, delete and undo of layer operations were not exercised.
- **AI:** local provider accepted `add 3 violet rectangles`, displayed a three-operation receipt and increased count 15→18. Hosted providers and Ollama were not verified: the Vite playground has no API routes, and no services or credentials were configured. An AI action undo was not independently checked.
- **Export:** browser download events succeeded for `chromatic-spaces.formfolio.json` and `chromatic-spaces@2x.png`. Content, dimensions, transparency, cross-origin image behavior, and JSON re-import were not independently checked.
- **Accessibility/responsive:** at mobile size with touch emulation, tapping Shapes → Rectangle and Design opened the selected-object sheet; Layers and AI tabs opened; close dismissed the sheet. A Tab-focused button had a visible computed solid 3px outline. Under emulated reduced motion, the sheet's computed transition duration was `0.00001s`, consistent with the CSS rule. This is a spot check only: touch dragging, pinch zoom, screen readers, full keyboard traversal/focus trapping, contrast and real-device behavior remain unverified. The toolbar controls are only 33px wide at ≤500px per CSS, worth checking against target-size accessibility requirements.

## Remaining work / limitations

Repeat visual and touch flows on actual devices and browsers, retain approved screenshots outside the restricted one-file scope, validate transforms and eraser/export pixels, complete keyboard and screen-reader testing, and exercise real database and remote AI integrations in an appropriately configured environment. Further inspect the complete AI panel/provider selection and server API key handling, and API route validation and persistence schema; the source-level audit identified these as follow-up review areas. The Vite fallback and dummy-URL build are not substitutes for those checks. Nothing here finalizes the proposed Clothing Kit package architecture or authorizes copying reference code.

## Captured command output

### `npm ci`

```text
npm warn deprecated @esbuild-kit/esm-loader@2.6.5: Merged into tsx: https://tsx.hirok.io
npm warn deprecated @esbuild-kit/core-utils@3.3.2: Merged into tsx: https://tsx.hirok.io
npm warn deprecated eslint@9.39.4: This version is no longer supported. Please see https://eslint.org/version-support for other options.

added 425 packages, and audited 426 packages in 17s

158 packages are looking for funding
  run `npm fund` for details

7 vulnerabilities (4 moderate, 2 high, 1 critical)

To address all issues (including breaking changes), run:
  npm audit fix --force

Run `npm audit` for details.
npm notice
npm notice New major version of npm available! 10.9.8 -> 12.2.3
npm notice Changelog: https://github.com/npm/cli/releases/tag/v12.2.3
npm notice To update run: npm install -g npm@12.2.3
npm notice
```

### `npm run lint`

```text

> lint
> eslint .


/tmp/canvas-studio-audit/src/__tests__/registry.test.ts
  26:39  error  Do not pass children as props. Instead, pass them as additional arguments to React.createElement  react/no-children-prop

/tmp/canvas-studio-audit/src/react/AiPanel.tsx
  44:26  error  Error: Calling setState synchronously within an effect can trigger cascading renders

Effects are intended to synchronize state between React and external systems such as manually updating the DOM, state management libraries, or other platform APIs. In general, the body of an effect should do one or both of the following:
* Update external systems with the latest state from React.
* Subscribe for updates from some external system, calling setState in a callback function when external state changes.

Calling setState synchronously within an effect body causes cascading renders that can hurt performance, and is not recommended. (https://react.dev/learn/you-might-not-need-an-effect).

/tmp/canvas-studio-audit/src/react/AiPanel.tsx:44:26
  42 |   }, []);
  43 |
> 44 |   useEffect(() => { void discoverProviders(); }, [discoverProviders]);
     |                          ^^^^^^^^^^^^^^^^^ Avoid calling setState() directly within an effect
  45 |
  46 |   const ollamaReady = ollama.available && Boolean(ollama.model) && !checkingOllama;
  47 |   const providerReady = provider === "local" || (provider === "openai" && openAIConfigured) || (provider === "gemini" && geminiConfigured) || (provider === "ollama" && ollamaReady);  react-hooks/set-state-in-effect

/tmp/canvas-studio-audit/src/react/App.tsx
   44:8    error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:44:8
  42 | export default function App() {
  43 |   const editorRef = useRef<Editor | null>(null);
> 44 |   if (!editorRef.current) editorRef.current = initialEditor();
     |        ^^^^^^^^^^^^^^^^^ Cannot access ref value during render
  45 |   const editor = editorRef.current;
  46 |   const state = useEditorState(editor);
  47 |   const canvas = useRef<CanvasHandle>(null);

To initialize a ref only once, check that the ref is null with the pattern `if (ref.current == null) { ref.current = ... }`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  react-hooks/refs
   45:18   error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:45:18
  43 |   const editorRef = useRef<Editor | null>(null);
  44 |   if (!editorRef.current) editorRef.current = initialEditor();
> 45 |   const editor = editorRef.current;
     |                  ^^^^^^^^^^^^^^^^^ Cannot access ref value during render
  46 |   const state = useEditorState(editor);
  47 |   const canvas = useRef<CanvasHandle>(null);
  48 |   const importInput = useRef<HTMLInputElement>(null);                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              react-hooks/refs
   45:18   error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:45:18
  43 |   const editorRef = useRef<Editor | null>(null);
  44 |   if (!editorRef.current) editorRef.current = initialEditor();
> 45 |   const editor = editorRef.current;
     |                  ^^^^^^^^^^^^^^^^^ Cannot access ref value during render
  46 |   const state = useEditorState(editor);
  47 |   const canvas = useRef<CanvasHandle>(null);
  48 |   const importInput = useRef<HTMLInputElement>(null);                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              react-hooks/refs
   45:18   error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:45:18
  43 |   const editorRef = useRef<Editor | null>(null);
  44 |   if (!editorRef.current) editorRef.current = initialEditor();
> 45 |   const editor = editorRef.current;
     |                  ^^^^^^^^^^^^^^^^^ Cannot access ref value during render
  46 |   const state = useEditorState(editor);
  47 |   const canvas = useRef<CanvasHandle>(null);
  48 |   const importInput = useRef<HTMLInputElement>(null);                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              react-hooks/refs
   85:6    error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:85:6
  83 |     });
  84 |     return () => { unsubscribe(); window.clearTimeout(timeout); };
> 85 |   }, [editor, name, notify]);
     |      ^^^^^^^^^^^^^^^^^^^^^^ Cannot access ref value during render
  86 |
  87 |   const saveCloud = useCallback(async () => {
  88 |     setSaveStatus("saving");                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 react-hooks/refs
  176:6    error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:176:6
  174 |     window.addEventListener("keydown", keyboard);
  175 |     return () => window.removeEventListener("keydown", keyboard);
> 176 |   }, [addKeyboardShape, editor, saveCloud]);
      |      ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^ Cannot access ref value during render
  177 |
  178 |   return <main className="editor-app">
  179 |     <header className="topbar">                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      react-hooks/refs
  185:28   error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:185:28
  183 |       </div>
  184 |       <div className="history-controls">
> 185 |         <button disabled={!editor.canUndo} onClick={() => editor.undo()} title={editor.undoLabel ? `Undo ${editor.undoLabel}` : "Nothing to undo"}><Undo2 size={17} /><span>Undo</span></button>
      |                            ^^^^^^^^^^^^^^ Cannot access ref value during render
  186 |         <button disabled={!editor.canRedo} onClick={() => editor.redo()} title={editor.redoLabel ? `Redo ${editor.redoLabel}` : "Nothing to redo"}><Redo2 size={17} /></button>
  187 |       </div>
  188 |       <div className="top-actions">                                                                                                                                                                                                                                                                                                                                                                                      react-hooks/refs
  185:81   error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:185:81
  183 |       </div>
  184 |       <div className="history-controls">
> 185 |         <button disabled={!editor.canUndo} onClick={() => editor.undo()} title={editor.undoLabel ? `Undo ${editor.undoLabel}` : "Nothing to undo"}><Undo2 size={17} /><span>Undo</span></button>
      |                                                                                 ^^^^^^^^^^^^^^^^ Cannot access ref value during render
  186 |         <button disabled={!editor.canRedo} onClick={() => editor.redo()} title={editor.redoLabel ? `Redo ${editor.redoLabel}` : "Nothing to redo"}><Redo2 size={17} /></button>
  187 |       </div>
  188 |       <div className="top-actions">                                                                                                                                                                                                                                                                                                                               react-hooks/refs
  185:108  error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:185:108
  183 |       </div>
  184 |       <div className="history-controls">
> 185 |         <button disabled={!editor.canUndo} onClick={() => editor.undo()} title={editor.undoLabel ? `Undo ${editor.undoLabel}` : "Nothing to undo"}><Undo2 size={17} /><span>Undo</span></button>
      |                                                                                                            ^^^^^^^^^^^^^^^^ Cannot access ref value during render
  186 |         <button disabled={!editor.canRedo} onClick={() => editor.redo()} title={editor.redoLabel ? `Redo ${editor.redoLabel}` : "Nothing to redo"}><Redo2 size={17} /></button>
  187 |       </div>
  188 |       <div className="top-actions">                                                                                                                                                                                                                                                                                                   react-hooks/refs
  186:28   error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:186:28
  184 |       <div className="history-controls">
  185 |         <button disabled={!editor.canUndo} onClick={() => editor.undo()} title={editor.undoLabel ? `Undo ${editor.undoLabel}` : "Nothing to undo"}><Undo2 size={17} /><span>Undo</span></button>
> 186 |         <button disabled={!editor.canRedo} onClick={() => editor.redo()} title={editor.redoLabel ? `Redo ${editor.redoLabel}` : "Nothing to redo"}><Redo2 size={17} /></button>
      |                            ^^^^^^^^^^^^^^ Cannot access ref value during render
  187 |       </div>
  188 |       <div className="top-actions">
  189 |         <button className="top-action" onClick={() => void openLibrary()}><FolderOpen size={16} /><span>Library</span></button>                                                                                                                                                                                                                                                                   react-hooks/refs
  186:81   error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:186:81
  184 |       <div className="history-controls">
  185 |         <button disabled={!editor.canUndo} onClick={() => editor.undo()} title={editor.undoLabel ? `Undo ${editor.undoLabel}` : "Nothing to undo"}><Undo2 size={17} /><span>Undo</span></button>
> 186 |         <button disabled={!editor.canRedo} onClick={() => editor.redo()} title={editor.redoLabel ? `Redo ${editor.redoLabel}` : "Nothing to redo"}><Redo2 size={17} /></button>
      |                                                                                 ^^^^^^^^^^^^^^^^ Cannot access ref value during render
  187 |       </div>
  188 |       <div className="top-actions">
  189 |         <button className="top-action" onClick={() => void openLibrary()}><FolderOpen size={16} /><span>Library</span></button>                                                                                                                                                                                                            react-hooks/refs
  186:108  error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:186:108
  184 |       <div className="history-controls">
  185 |         <button disabled={!editor.canUndo} onClick={() => editor.undo()} title={editor.undoLabel ? `Undo ${editor.undoLabel}` : "Nothing to undo"}><Undo2 size={17} /><span>Undo</span></button>
> 186 |         <button disabled={!editor.canRedo} onClick={() => editor.redo()} title={editor.redoLabel ? `Redo ${editor.redoLabel}` : "Nothing to redo"}><Redo2 size={17} /></button>
      |                                                                                                            ^^^^^^^^^^^^^^^^ Cannot access ref value during render
  187 |       </div>
  188 |       <div className="top-actions">
  189 |         <button className="top-action" onClick={() => void openLibrary()}><FolderOpen size={16} /><span>Library</span></button>                                                                                                                                                                                react-hooks/refs
  192:82   warning  Image elements must have an alt prop, either with meaningful text, or an empty string for decorative images                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 jsx-a11y/alt-text
  203:24   error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:203:24
  201 |     }} />
  202 |     <div className="workspace">
> 203 |       <Toolbar editor={editor} artboard={ARTBOARD} tool={tool} setTool={setTool} showGrid={showGrid} setShowGrid={setShowGrid} drawing={drawing} setDrawing={setDrawing} onNotice={notify} />
      |                        ^^^^^^ Cannot access ref value during render
  204 |       <section className="canvas-area"><Canvas ref={canvas} editor={editor} artboard={ARTBOARD} tool={tool} showGrid={showGrid} drawing={drawing} />
  205 |         <div className="mobile-panel-buttons"><button onClick={() => { setPanel("design"); setMobilePanelOpen(true); }}><SlidersHorizontal size={15} /> Design</button><button onClick={() => { setPanel("ai"); setMobilePanelOpen(true); }}><Sparkles size={15} /> AI</button></div>
  206 |       </section>                                                                                                                                                                                      react-hooks/refs
  204:69   error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:204:69
  202 |     <div className="workspace">
  203 |       <Toolbar editor={editor} artboard={ARTBOARD} tool={tool} setTool={setTool} showGrid={showGrid} setShowGrid={setShowGrid} drawing={drawing} setDrawing={setDrawing} onNotice={notify} />
> 204 |       <section className="canvas-area"><Canvas ref={canvas} editor={editor} artboard={ARTBOARD} tool={tool} showGrid={showGrid} drawing={drawing} />
      |                                                                     ^^^^^^ Cannot access ref value during render
  205 |         <div className="mobile-panel-buttons"><button onClick={() => { setPanel("design"); setMobilePanelOpen(true); }}><SlidersHorizontal size={15} /> Design</button><button onClick={() => { setPanel("ai"); setMobilePanelOpen(true); }}><Sparkles size={15} /> AI</button></div>
  206 |       </section>
  207 |       {mobilePanelOpen ? <button className="mobile-sheet-backdrop" aria-label="Close panel" onClick={() => setMobilePanelOpen(false)} /> : null}  react-hooks/refs
  215:74   error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:215:74
  213 |           <button className={panel === "ai" ? "active" : ""} onClick={() => setPanel("ai")}><Sparkles size={14} /> AI</button>
  214 |         </nav>
> 215 |         <div className="panel-scroll">{panel === "ai" ? <AiPanel editor={editor} onNotice={notify} /> : <Inspector editor={editor} panel={panel} artboard={ARTBOARD} />}</div>
      |                                                                          ^^^^^^ Cannot access ref value during render
  216 |         <footer className="engine-footer"><span className="live-dot" /> ENGINE SYNCED <span>{state.shapeOrder.length} NODES</span></footer>
  217 |       </aside>
  218 |     </div>                                                                                                                                                                                                                                                                                                                                     react-hooks/refs
  215:124  error    Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/App.tsx:215:124
  213 |           <button className={panel === "ai" ? "active" : ""} onClick={() => setPanel("ai")}><Sparkles size={14} /> AI</button>
  214 |         </nav>
> 215 |         <div className="panel-scroll">{panel === "ai" ? <AiPanel editor={editor} onNotice={notify} /> : <Inspector editor={editor} panel={panel} artboard={ARTBOARD} />}</div>
      |                                                                                                                            ^^^^^^ Cannot access ref value during render
  216 |         <footer className="engine-footer"><span className="live-dot" /> ENGINE SYNCED <span>{state.shapeOrder.length} NODES</span></footer>
  217 |       </aside>
  218 |     </div>                                                                                                                                                                                                                                                                                  react-hooks/refs

/tmp/canvas-studio-audit/src/react/Inspector.tsx
  79:19  error  Error: Calling setState synchronously within an effect can trigger cascading renders

Effects are intended to synchronize state between React and external systems such as manually updating the DOM, state management libraries, or other platform APIs. In general, the body of an effect should do one or both of the following:
* Update external systems with the latest state from React.
* Subscribe for updates from some external system, calling setState in a callback function when external state changes.

Calling setState synchronously within an effect body causes cascading renders that can hurt performance, and is not recommended. (https://react.dev/learn/you-might-not-need-an-effect).

/tmp/canvas-studio-audit/src/react/Inspector.tsx:79:19
  77 | function NumberField({ label, value, onCommit, min, disabled }: { label: string; value: number; onCommit: (value: number) => void; min?: number; disabled?: boolean }) {
  78 |   const [draft, setDraft] = useState(String(Math.round(value * 100) / 100));
> 79 |   useEffect(() => setDraft(String(Math.round(value * 100) / 100)), [value]);
     |                   ^^^^^^^^ Avoid calling setState() directly within an effect
  80 |   const commit = () => { const next = Number(draft); if (Number.isFinite(next)) onCommit(min === undefined ? next : Math.max(min, next)); };
  81 |   return <label className="number-field"><span>{label}</span><input type="number" value={draft} min={min} disabled={disabled}
  82 |     onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} /></label>;  react-hooks/set-state-in-effect
  88:19  error  Error: Calling setState synchronously within an effect can trigger cascading renders

Effects are intended to synchronize state between React and external systems such as manually updating the DOM, state management libraries, or other platform APIs. In general, the body of an effect should do one or both of the following:
* Update external systems with the latest state from React.
* Subscribe for updates from some external system, calling setState in a callback function when external state changes.

Calling setState synchronously within an effect body causes cascading renders that can hurt performance, and is not recommended. (https://react.dev/learn/you-might-not-need-an-effect).

/tmp/canvas-studio-audit/src/react/Inspector.tsx:88:19
  86 |   const [draft, setDraft] = useState(property.value);
  87 |   const textArea = useRef<HTMLTextAreaElement>(null);
> 88 |   useEffect(() => setDraft(property.value), [property.value]);
     |                   ^^^^^^^^ Avoid calling setState() directly within an effect
  89 |   useEffect(() => {
  90 |     if (!textArea.current) return;
  91 |     textArea.current.style.height = "auto";                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       react-hooks/set-state-in-effect

/tmp/canvas-studio-audit/src/react/hooks.ts
  13:8   error  Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/hooks.ts:13:8
  11 | export function useEditor(options?: EditorOptions): Editor {
  12 |   const ref = useRef<Editor | null>(null);
> 13 |   if (!ref.current) ref.current = new Editor(options);
     |        ^^^^^^^^^^^ Cannot access ref value during render
  14 |   return ref.current;
  15 | }
  16 |

To initialize a ref only once, check that the ref is null with the pattern `if (ref.current == null) { ref.current = ... }`  react-hooks/refs
  14:10  error  Error: Cannot access refs during render

React refs are values that are not needed for rendering. Refs should only be accessed outside of render, such as in event handlers or effects. Accessing a ref value (the `current` property) during render can cause your component not to update as expected (https://react.dev/reference/react/useRef).

/tmp/canvas-studio-audit/src/react/hooks.ts:14:10
  12 |   const ref = useRef<Editor | null>(null);
  13 |   if (!ref.current) ref.current = new Editor(options);
> 14 |   return ref.current;
     |          ^^^^^^^^^^^ Cannot access ref value during render
  15 | }
  16 |                                                                                                                                                                                                react-hooks/refs

/tmp/canvas-studio-audit/src/react/useImage.ts
  8:17  error  Error: Calling setState synchronously within an effect can trigger cascading renders

Effects are intended to synchronize state between React and external systems such as manually updating the DOM, state management libraries, or other platform APIs. In general, the body of an effect should do one or both of the following:
* Update external systems with the latest state from React.
* Subscribe for updates from some external system, calling setState in a callback function when external state changes.

Calling setState synchronously within an effect body causes cascading renders that can hurt performance, and is not recommended. (https://react.dev/learn/you-might-not-need-an-effect).

/tmp/canvas-studio-audit/src/react/useImage.ts:8:17
   6 |   const [result, setResult] = useState<LoadedImage>({ image: null, status: src ? "loading" : "idle" });
   7 |   useEffect(() => {
>  8 |     if (!src) { setResult({ image: null, status: "idle" }); return; }
     |                 ^^^^^^^^^ Avoid calling setState() directly within an effect
   9 |     let active = true;
  10 |     const image = new window.Image();
  11 |     image.crossOrigin = crossOrigin;  react-hooks/set-state-in-effect

/tmp/canvas-studio-audit/src/render/konva/RenderNodeToKonva.tsx
  8:11  error  Error: Cannot create components during render

Components created during render will reset their state each time they are created. Declare components outside of render.

/tmp/canvas-studio-audit/src/render/konva/RenderNodeToKonva.tsx:8:11
   6 | export function RenderNodeToKonva({ node }: { node: RenderNode }) {
   7 |   const Primitive = usePrimitiveRegistry().resolve(node.kind);
>  8 |   return <Primitive node={node} />;
     |           ^^^^^^^^^ This component is created during render
   9 | }
  10 |

/tmp/canvas-studio-audit/src/render/konva/RenderNodeToKonva.tsx:7:21
   5 |
   6 | export function RenderNodeToKonva({ node }: { node: RenderNode }) {
>  7 |   const Primitive = usePrimitiveRegistry().resolve(node.kind);
     |                     ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^ The component is created during render here
   8 |   return <Primitive node={node} />;
   9 | }
  10 |  react-hooks/static-components

✖ 25 problems (24 errors, 1 warning)
```

### `npm run typecheck`

```text

> typecheck
> tsc --noEmit
```

### `npx vitest run`

```text
(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (vite.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

 RUN  v5.1.2 /tmp/canvas-studio-audit

 ✓ src/__tests__/engine.test.ts (12 tests) 21ms
 ✓ src/__tests__/ai.test.ts (8 tests) 44ms
 ✓ src/__tests__/purity.test.ts (4 tests) 13ms
 ✓ src/__tests__/serialization.test.ts (3 tests) 9ms
 ✓ src/__tests__/snapping.test.ts (5 tests) 8ms
 ✓ src/__tests__/registry.test.ts (3 tests) 11ms

 Test Files  6 passed (6)
      Tests  35 passed (35)
   Start at  08:53:53
   Duration  1.20s (transform 49%, import 28%, tests 19%, worker 4%)

    Isolate  6 workers spawned · ~101ms startup each (spawn + environment, per file)
             at least ~503ms faster with isolate: false — reuses workers across files instead of one per file
```

### `npm run build (DATABASE_URL unset)`

```text

> build
> next build

Attention: Next.js now collects completely anonymous telemetry regarding usage.
This information is used to shape Next.js' roadmap and prioritize features.
You can learn more, including how to opt-out if you'd not like to participate in this anonymous program, by visiting the following URL:
https://nextjs.org/telemetry

▲ Next.js 16.2.6 (Turbopack)

  Creating an optimized production build ...
✓ Compiled successfully in 4.7s
  Running TypeScript ...
  Finished TypeScript in 5.5s ...
  Collecting page data using 1 worker ...
Error: DATABASE_URL is required
    at <unknown> (.next/server/chunks/[root-of-the-server]__0r7yeez._.js:8:47561)

> Build error occurred
Error: Failed to collect page data for /api/documents/[id]
    at ignore-listed frames {
  type: 'Error'
}
```

### `DATABASE_URL='postgresql://audit:audit@127.0.0.1:5432/audit' npm run build (diagnostic retry)`

```text

> build
> next build

▲ Next.js 16.2.6 (Turbopack)

  Creating an optimized production build ...
✓ Compiled successfully in 5.1s
  Running TypeScript ...
  Finished TypeScript in 5.8s ...
  Collecting page data using 1 worker ...
  Generating static pages using 1 worker (0/5) ...
  Generating static pages using 1 worker (1/5)
  Generating static pages using 1 worker (2/5)
  Generating static pages using 1 worker (3/5)
✓ Generating static pages using 1 worker (5/5) in 138ms
  Finalizing page optimization ...

Route (app)
┌ ○ /
├ ○ /_not-found
├ ƒ /api/ai
├ ƒ /api/documents
├ ƒ /api/documents/[id]
└ ƒ /api/health


○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
```
