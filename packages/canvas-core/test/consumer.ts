import {
  createCanvasEngine,
  type CanvasCommand,
  type EditorSnapshot,
} from "@clothing-kit/canvas-core";

export function edit(
  document: unknown,
  command: CanvasCommand,
): EditorSnapshot {
  const engine = createCanvasEngine(document);
  engine.execute(command);
  return engine.snapshot();
}
