# Changelog

## 0.1.0 (unreleased)

- Add an experimental optional React editor with injected renderer lifecycle, command-based actions, accessible default controls and replaceable composition slots.
- Add visible selected-object styling and keep the surface focus outline inside its scroll container; verify a host-sized Konva stage in Chromium.
- Add transient pointer move/resize previews and single-command commits for text and shapes, with accessible resize controls.
- Render artwork continuously in transient move/resize previews without mutating the document.
- Add multi-selection, marquee selection, group move, rotation handles and snapping guides with one validated transaction per gesture (Issue #23).
- Add transient zoom-at-pointer, zoom controls, fit-to-print-area, wheel/pan navigation, pinch zoom on touch, and compact responsive controls.
- Document `design-types` as an explicit `editor-react` dependency for command equivalence checks.
