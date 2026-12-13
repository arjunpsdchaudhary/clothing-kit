# Architecture overview

## Proposed package map

The exact workspace layout will be approved after the reference audit. The current target is:

```text
apps/
  playground/                 # Reference editor experience and integration demos
  docs/                        # Developer documentation site (later)
packages/
  design-types/                # Canonical Zod document contract and migrations
  canvas-core/                  # Framework-independent editor engine
  renderer-contracts/           # Renderer-neutral render descriptions (if needed)
  renderer-konva/               # Konva adapter
  editor-react/                 # Customizable React editor and UI components
  ai-core/                      # Provider-neutral AI contracts and orchestration
  ai-provider-openai/            # Optional provider adapter
  ai-provider-google/            # Optional provider adapter
  ai-provider-ollama/            # Optional local provider adapter
  export-engine/                 # Print preflight and export
  garment-preview-three/         # Separate 3D garment preview
```

This is a proposed map, not a commitment to create every package immediately. Avoid splitting packages unless there is a real independent adoption or dependency-boundary benefit.

## Dependency direction

```text
design-types
    ↑
canvas-core
    ↑
renderer-contracts ← renderer adapters
    ↑
editor-react
    ↑
playground

ai-core → provider adapters
    │
    └── validated action plans → canvas-core command API

design-types → export-engine
design-types → garment-preview-three
```

Arrows indicate allowed dependency direction/consumption. The core must not import renderer, React, AI provider, commerce, database or auth packages.

## Canonical document vs runtime state

Persisted design state contains physical design content: print surfaces, dimensions, objects, layers, asset references, metadata and schema version. Runtime editor state contains selection, viewport, active tool, hover, panels and temporary drag state. Runtime state must not contaminate the persisted design document.

## Units and transforms

Use millimetres as the canonical physical coordinate unit for apparel print surfaces. Convert to screen pixels through an explicit viewport transform. Export converts millimetres to output pixels using the selected DPI. Rotation units and transform conventions must be explicitly specified in the design contract and architecture decision records.

## Extensibility

Consumers should be able to register custom object types, geometry/operations, renderer primitives, toolbar tools, inspector controls and editor panels through stable public interfaces. A custom renderer or UI must not need to fork canvas-core. Extension APIs must be versioned and tested as public contracts.

## AI isolation

AI provider adapters implement provider-neutral capabilities. AI returns validated intent/action plans; the host's AI orchestration applies them through canvas-core commands. API keys stay in the host's trusted server environment. The playground may demonstrate provider setup, but must not require a provider to use the editor.

## 3D separation

The garment preview package consumes a canonical document and garment/print-surface mapping data. It owns model loading, UV mapping, texture composition and Three.js rendering. It does not own the 2D design document or editing history.

## Architecture status

This document describes the intended direction. Decisions affecting persisted data, public API shape, package dependencies, provider routing and rendering contracts require ADRs before implementation.
