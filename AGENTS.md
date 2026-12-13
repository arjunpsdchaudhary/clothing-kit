# Repository instructions for coding agents

Read this file before making changes. Then read `PROJECT.md`, the current milestone in `docs/ROADMAP.md`, the relevant architecture documents, and the issue or task specification.

## Non-negotiable principles

1. Preserve package boundaries. `canvas-core` must run in plain Node.js and must not depend on DOM APIs, React, Konva, Next.js, databases, authentication, or AI SDKs.
2. Keep the canonical design document versioned, validated, and print-aware. Use physical design coordinates (millimetres) for apparel print geometry; keep viewport/pan/zoom outside saved design coordinates.
3. All persistent edits must pass through serializable, validated commands so undo/redo, collaboration, persistence, and AI edits share one mutation path.
4. AI providers are adapters. Provider SDKs, credentials, HTTP clients, model names, and vendor-specific request formats must not leak into the core engine or public provider-neutral contracts.
5. AI output is untrusted input. Validate it, check capabilities and permissions, and apply it through the same command pipeline as manual edits.
6. The 2D editor canvas represents the printable area only. Do not place a T-shirt mockup inside the authoring canvas. Garment/3D preview is a separate package and experience.
7. Keep the editor reusable. Do not couple editor packages to the Clothing Kit commerce application, database schema, auth system, or deployment provider.
8. Do not use `any`. Prefer explicit types, runtime validation at trust boundaries, and actionable errors.
9. Make small, coherent changes. Do not implement future milestones opportunistically.
10. Do not silently change public APIs, persisted document formats, or package dependency direction.

## Required workflow

- Identify the active milestone and its acceptance criteria.
- Inspect existing code before editing; do not assume a file or API exists.
- State the intended change and affected packages.
- Add or update tests with implementation changes.
- Run relevant checks serially when build steps write generated package output.
- Report exact commands and results. Never claim a check passed unless it was run.
- Update documentation, changelog/release notes, and milestone status when behavior or public APIs change.
- Do not merge pull requests. Leave merge decisions to the repository owner.

## Pull request expectations

Every PR must state: problem, scope, design decisions, packages affected, public API impact, tests/checks run, limitations, and follow-up work. Include screenshots or a short recording for visible playground/UI changes. Keep one bounded milestone task per PR whenever practical.

## When requirements are unclear

Do not invent product behavior. Record the ambiguity and ask for clarification or propose a documented decision before implementing a public contract.
