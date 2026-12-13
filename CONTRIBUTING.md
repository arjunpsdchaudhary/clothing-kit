# Contributing

## Before starting

Read [AGENTS.md](./AGENTS.md), [PROJECT.md](./PROJECT.md), [the roadmap](./docs/ROADMAP.md), and the architecture document relevant to your task. Work against an issue or an explicitly approved milestone task.

## Changes

- Keep PRs small and focused.
- Preserve package boundaries and public API stability.
- Add tests for behavior and update docs for public APIs.
- Include migration notes for persisted document changes.
- Do not add provider SDKs to core packages.
- Do not add React/DOM/renderer dependencies to canvas-core.
- Include screenshots or recordings for UI changes.

## Verification

See [workspace tooling](./docs/TOOLING.md) for the exact root commands, current coverage and required scripts for new workspaces. Run the package-specific checks first, then the relevant workspace checks. Run build/typecheck/test steps serially if they write to shared generated output. Include exact commands and outcomes in the PR.

## Pull requests

Use the PR template. Link the issue, describe acceptance criteria, list packages changed, identify breaking changes, and disclose unverified behavior. PRs require review; agents must not merge their own changes.
