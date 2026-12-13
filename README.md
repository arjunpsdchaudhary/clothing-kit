# Clothing Kit

A modular, developer-first toolkit for building custom apparel design experiences.

Clothing Kit is being developed as an independently integrable set of packages. Developers should be able to adopt only the layers they need:

- **Design types** — canonical, validated, versioned apparel design documents.
- **Canvas core** — framework-independent editing engine, commands, history and document operations.
- **Editor UI** — customizable React components and renderer adapters for building a complete editor.
- **Playground** — the reference implementation of the standard editor experience.
- **AI integrations** — provider-independent AI capabilities that can be configured and replaced without coupling the core engine to an AI vendor.
- **3D garment preview** — a separate preview layer that maps a 2D design onto garment models.
- **Export and integrations** — print-aware export and integration points for applications and production workflows.

The 2D authoring surface represents the printable design area. Garment mockups and 3D previews are separate from the printable canvas.

## Project status

The foundational document, engine and renderer/editor packages are implemented as private workspaces; the reference playground is an in-progress integration host. APIs remain experimental. See [PROJECT.md](./PROJECT.md), [the roadmap](./docs/ROADMAP.md), and [the architecture](./docs/architecture/OVERVIEW.md) for current proposals and status.

## Development approach

- Work is organized into milestones with explicit acceptance criteria.
- Every implementation change is tested and reviewed before it is considered complete.
- Public APIs, package boundaries, and architectural decisions are documented.
- AI-generated changes must follow the repository instructions and pass the same verification as human contributions.
- The playground demonstrates the default experience; it does not own the engine or define its architecture.

## Intended package adoption

A developer should be able to install only the design-types package, only the canvas-core package, or combine the React editor packages. Custom renderers and UI components must be supported through documented extension points.

## License

License has not yet been selected. Do not assume that this project is open-source licensed until a LICENSE file is added.

## Run the reference playground

With Node 22 and npm 10, run `npm ci` then `npm run dev --workspace @clothing-kit/playground`. The local-only sample uses validated commands; no design is saved. See the [playground README](apps/playground/README.md) for controls and limitations.

## Workspace verification

See [workspace tooling](./docs/TOOLING.md) for Node, install, formatting, checks, CI and current verification limitations. [Release conventions](./docs/RELEASING.md) do not authorize publication before licensing and owner approval.
