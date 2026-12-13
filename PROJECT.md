# Project definition

## Vision

Clothing Kit is a modular toolkit and platform foundation for creating production-ready custom apparel designs. Its reusable editor should be useful independently of the accompanying playground or commerce application.

## Primary users

- Developers who need a validated apparel design document model.
- Developers who want a headless canvas engine and will build their own UI.
- React developers who want a ready-made but customizable editor.
- Product teams integrating an editor into e-commerce, print-on-demand, or internal production systems.
- Operators who need print-ready output and reliable production handoff.

## Product layers

| Layer | Responsibility | Must remain independent of |
|---|---|---|
| design-types | Document schemas, validation, versioning and migrations | UI, renderer, database, AI provider |
| canvas-core | Editing state, commands, history, geometry and engine APIs | DOM, React, Konva, Next.js, persistence vendor, AI SDK |
| editor-ui | React editor components, interactions, panels and extension APIs | Commerce application and provider-specific AI |
| renderer adapters | Render canonical document content in supported rendering technologies | Core mutation/state ownership |
| playground | Reference UI, demos, integration examples and manual QA | Ownership of core contracts |
| ai-core | Provider-neutral AI tasks, capability contracts and validated action plans | Vendor SDKs in its public core |
| ai-provider-* | Vendor-specific adapters and configuration | Canvas-core internals |
| garment-preview-3d | Separate Three.js garment visualization and print mapping | 2D core and editor UI internals |
| export-engine | Print-aware raster/vector output and preflight checks | Commerce and AI vendor |
| commerce/production apps | Accounts, catalog, checkout, orders and manufacturing workflows | Reusable editor package internals |

## Core product rules

- The printable canvas is a print-area workspace, not a garment mockup.
- Garment preview is a separate view that consumes the canonical design document and garment/print-area specifications.
- Physical print geometry uses millimetres. Pixel dimensions are derived for rendering/export using explicit scale and DPI.
- Viewport, zoom, pan, panel state and selection are transient editor state, not physical design coordinates.
- Assets are referenced through stable identifiers and explicit metadata; persistence/storage is injected by the host application.
- The core engine is usable without React. The React editor is optional.
- AI is optional. All manual editing must work with no AI provider configured.
- Provider changes must not require changes to saved designs or canvas-core.

## Quality attributes

Correctness, deterministic editing, extensibility, accessibility, responsive behavior, print fidelity, security at trust boundaries, package-level tree-shaking, clear documentation, and maintainable public APIs.

## Out of scope for the first editor milestones

A complete marketplace, multi-tenant billing, production ERP, real-time multiplayer collaboration, and provider-specific AI features that do not fit the shared task contract. These may be planned as later application-level capabilities.
