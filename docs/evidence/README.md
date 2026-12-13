# React editor browser evidence

The test-only fixture in `tests/browser/` composes the editor, real Konva adapter and a host-owned `ResizeObserver`; it is not a product application. Its stage uses a host-selected fixed height and resizes its width to the editor container. The editor does not own stage sizing, asset loading, or custom slot accessibility.

On Linux x64, Node 22/npm 10, `npm ci` then `npm test` builds the packages and runs `tests/browser.test.mjs` as part of the root suite. To run the browser check separately and refresh these screenshots:

```sh
BROWSER_SCREENSHOTS_DIR=docs/evidence node --test tests/browser.test.mjs
```

The pinned `@sparticuz/chromium` binary requires NSS and NSPR shared libraries (for example Debian `libnss3` and `libnspr4`). It is installed via npm; the test does not download a browser. The harness runs headless Chromium 143 on a 1280×800 desktop viewport and a 320×720 touch-emulated mobile viewport. It checks page overflow, actual canvas and stage width/height, host stage resizing, keyboard focus and its visible outline, object selection, modifier multi-selection, marquee selection, group movement with live artwork tracking, pointer rotation with 15° snapping, snap guides, zoom/fit/reset and pan without moving artwork, Escape/pointer-cancel rollback, keyboard movement and Ctrl+A selection, and axe automated accessibility checks in unselected and selected states. Screenshots were captured after these interactions:

- [Desktop](editor-desktop.png)
- [Mobile](editor-mobile.png)

This is one engine and two emulated viewports, not real-device, cross-browser or screen-reader testing. Axe is an automated check, not a comprehensive accessibility audit. The fixture uses a deterministic sample document and a single rectangle; it does not test image assets or production performance.

## Reference playground

`PLAYGROUND_SCREENSHOTS_DIR=docs/evidence node --test tests/playground.test.mjs` builds and serves the actual playground, exercising sample editing, history, front/back switching, shape creation, canvas selection, invalid geometry, deletion and reset in Chromium at desktop and touch-emulated 320px mobile sizes. It checks document overflow, stage sizing, page/console errors and automated axe findings. Captured after the shape editing workflow:

- [Playground desktop](playground-desktop.png)
- [Playground mobile](playground-mobile.png)

The same browser and system-library limitations described above apply.

The playground screenshots and browser flow also cover mouse and touch-emulated movement, resize, rotation, invalid bounds, undo/redo, Escape cancellation and keyboard alternatives for Issue #21, and multi-object group selection, group move, 15° group rotation, marquee selection, zoom/fit/reset and snapping guides for Issue #23.
