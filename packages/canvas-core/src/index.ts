import {
  designDocumentSchema,
  serializeDesignDocument,
  type DesignDocument,
  type DesignElement,
} from "@clothing-kit/design-types";

export type CanvasCommand =
  | { type: "element.add"; element: DesignElement }
  | { type: "element.replace"; id: string; element: DesignElement }
  | { type: "element.remove"; id: string }
  | { type: "element.translate"; id: string; dx: number; dy: number }
  | { type: "element.rotate"; id: string; rotation: number };

export interface CanvasIssue {
  path: (string | number)[];
  message: string;
}
export type CanvasErrorCode =
  | "INVALID_JSON"
  | "INVALID_COMMAND"
  | "INVALID_DOCUMENT"
  | "NOT_FOUND"
  | "INVALID_TRANSIENT";
export class CanvasError extends Error {
  readonly code: CanvasErrorCode;
  readonly issues: CanvasIssue[];
  constructor(
    code: CanvasErrorCode,
    message: string,
    issues: CanvasIssue[] = [],
  ) {
    super(message);
    this.name = "CanvasError";
    this.code = code;
    this.issues = issues;
  }
}

/** Reject values that JSON would omit/coerce, including class instances and accessors. */
function assertJson(
  value: unknown,
  path: (string | number)[] = [],
  stack = new Set<object>(),
): void {
  const fail = (message: string): never => {
    throw new CanvasError("INVALID_JSON", message, [{ path, message }]);
  };
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Object.is(value, -0))
      fail("Numbers must be finite and not negative zero");
    return;
  }
  if (typeof value !== "object") return fail("Value must be JSON data");
  if (stack.has(value)) return fail("Circular JSON data is not supported");
  const proto = Object.getPrototypeOf(value);
  if (
    Array.isArray(value)
      ? proto !== Array.prototype
      : proto !== Object.prototype && proto !== null
  )
    return fail("Only plain JSON objects and arrays are allowed");
  if (Object.getOwnPropertySymbols(value).length)
    return fail("Symbol keys are not JSON data");
  stack.add(value);
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Array.isArray(value)) {
    const keys = Object.keys(descriptors).filter((key) => key !== "length");
    if (
      keys.length !== value.length ||
      keys.some((key, i) => key !== String(i))
    )
      fail("Sparse arrays or extra array properties are not JSON data");
  }
  for (const [key, descriptor] of Object.entries(descriptors)) {
    if (Array.isArray(value) && key === "length") continue;
    if (!("value" in descriptor) || !descriptor.enumerable)
      fail("Accessors and non-enumerable properties are not JSON data");
    assertJson(
      descriptor.value,
      [...path, Array.isArray(value) ? Number(key) : key],
      stack,
    );
  }
  stack.delete(value);
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
function validateDocument(input: unknown): DesignDocument {
  const result = designDocumentSchema.safeParse(input);
  if (!result.success)
    throw new CanvasError(
      "INVALID_DOCUMENT",
      "Document validation failed",
      result.error.issues.map((issue) => ({
        path: issue.path.map((part) =>
          typeof part === "number" ? part : String(part),
        ),
        message: issue.message,
      })),
    );
  return result.data;
}
function invalidCommand(
  message: string,
  path: (string | number)[] = [],
): never {
  throw new CanvasError("INVALID_COMMAND", message, [{ path, message }]);
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function exactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return (
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}
function validDelta(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    !Object.is(value, -0) &&
    Math.abs(value) <= 1_000_000 &&
    Number(value.toFixed(3)) === value
  );
}
/** Absolute rotations use hundredth-of-a-degree precision. */
function validRotation(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    !Object.is(value, -0) &&
    Math.abs(value) <= 1_000_000 &&
    Math.round(value * 100) / 100 === value
  );
}
/** Normalize an angle to [0, 360) at hundredth-of-a-degree precision. */
function normalizeRotation(value: number): number {
  const wrapped = Math.round(value * 100) / 100;
  const bounded = ((wrapped % 360) + 360) % 360;
  return Number(bounded.toFixed(2));
}

function validateElement(input: unknown): void {
  const result = designDocumentSchema.shape.elements.element.safeParse(input);
  if (!result.success)
    throw new CanvasError(
      "INVALID_COMMAND",
      "Invalid command element",
      result.error.issues.map((issue) => ({
        path: [
          "element",
          ...issue.path.map((part) =>
            typeof part === "number" ? part : String(part),
          ),
        ],
        message: issue.message,
      })),
    );
}

/** Parse a command without accepting silently dropped JSON fields. Document-dependent validation happens on execution. */
export function parseCanvasCommand(input: unknown): CanvasCommand {
  // Rotation input is finite JSON; normalize after the shape checks below.
  assertJson(input);
  if (!record(input) || typeof input.type !== "string")
    return invalidCommand("Expected a command object with type", ["type"]);
  switch (input.type) {
    case "element.add":
      if (!exactKeys(input, ["type", "element"]) || !record(input.element))
        return invalidCommand("element.add requires only an element object");
      validateElement(input.element);
      return cloneJson(input) as CanvasCommand;
    case "element.replace":
      if (
        !exactKeys(input, ["type", "id", "element"]) ||
        typeof input.id !== "string" ||
        !input.id ||
        !record(input.element)
      )
        return invalidCommand("element.replace requires id and element");
      if (input.element.id !== input.id)
        return invalidCommand("Replacement element ID must match id", [
          "element",
          "id",
        ]);
      validateElement(input.element);
      return cloneJson(input) as CanvasCommand;
    case "element.remove":
      if (
        !exactKeys(input, ["type", "id"]) ||
        typeof input.id !== "string" ||
        !input.id
      )
        return invalidCommand("element.remove requires only id");
      return cloneJson(input) as CanvasCommand;
    case "element.translate":
      if (
        !exactKeys(input, ["type", "id", "dx", "dy"]) ||
        typeof input.id !== "string" ||
        !input.id ||
        !validDelta(input.dx) ||
        !validDelta(input.dy)
      )
        return invalidCommand(
          "element.translate requires id and finite mm deltas with at most three decimal places",
        );
      return cloneJson(input) as CanvasCommand;
    case "element.rotate":
      if (
        !exactKeys(input, ["type", "id", "rotation"]) ||
        typeof input.id !== "string" ||
        !input.id ||
        !validRotation(input.rotation)
      )
        return invalidCommand(
          "element.rotate requires id and a finite absolute rotation with at most two decimal places",
        );
      return { type: "element.rotate", id: input.id, rotation: input.rotation };
    default:
      return invalidCommand(`Unknown command type: ${input.type}`, ["type"]);
  }
}

function apply(
  document: DesignDocument,
  command: CanvasCommand,
): DesignDocument {
  const next = cloneJson(document);
  if (command.type === "element.add") {
    next.elements.push(command.element);
  } else {
    const index = next.elements.findIndex(
      (element) => element.id === command.id,
    );
    if (index < 0)
      throw new CanvasError("NOT_FOUND", `Unknown element ID: ${command.id}`, [
        { path: ["id"], message: `Unknown element ID: ${command.id}` },
      ]);
    const current = next.elements[index];
    if (!current)
      throw new CanvasError("NOT_FOUND", `Unknown element ID: ${command.id}`);
    if (command.type === "element.remove") next.elements.splice(index, 1);
    if (command.type === "element.replace")
      next.elements[index] = command.element;
    if (command.type === "element.translate") {
      // Integer thousandths avoid silently rounding beyond the v1 precision.
      current.frame.x =
        (Math.round(current.frame.x * 1000) + Math.round(command.dx * 1000)) /
        1000;
      current.frame.y =
        (Math.round(current.frame.y * 1000) + Math.round(command.dy * 1000)) /
        1000;
    }
    if (command.type === "element.rotate")
      current.rotation = normalizeRotation(command.rotation);
  }
  return validateDocument(next);
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}
export interface EditorSnapshot {
  document: DesignDocument;
  selection: string[];
  viewport: Viewport;
  canUndo: boolean;
  canRedo: boolean;
}

/** A single synchronous owner of document and transient editor state. */
export class CanvasEngine {
  #document: DesignDocument;
  #past: DesignDocument[] = [];
  #future: DesignDocument[] = [];
  #selection: string[] = [];
  #viewport: Viewport = { x: 0, y: 0, zoom: 1 };

  constructor(document: unknown) {
    assertJson(document);
    this.#document = validateDocument(cloneJson(document));
  }

  snapshot(): EditorSnapshot {
    return cloneJson({
      document: this.#document,
      selection: this.#selection,
      viewport: this.#viewport,
      canUndo: this.#past.length > 0,
      canRedo: this.#future.length > 0,
    });
  }

  execute(command: unknown): boolean {
    return this.transaction([command]);
  }

  /** Validate each command and intermediate document; commit the batch once or not at all. */
  transaction(input: unknown): boolean {
    assertJson(input);
    if (!Array.isArray(input))
      return invalidCommand("Transaction must be an array of commands");
    let next = this.#document;
    for (let index = 0; index < input.length; index++) {
      try {
        next = apply(next, parseCanvasCommand(input[index]));
      } catch (error) {
        if (error instanceof CanvasError)
          throw new CanvasError(
            error.code,
            `Command ${index}: ${error.message}`,
            error.issues.map((issue) => ({
              ...issue,
              path: [index, ...issue.path],
            })),
          );
        throw error;
      }
    }
    if (
      serializeDesignDocument(next) === serializeDesignDocument(this.#document)
    )
      return false;
    this.#past.push(this.#document);
    this.#document = next;
    this.#future = [];
    this.#pruneSelection();
    return true;
  }

  undo(): boolean {
    const previous = this.#past.pop();
    if (!previous) return false;
    this.#future.push(this.#document);
    this.#document = previous;
    this.#pruneSelection();
    return true;
  }

  redo(): boolean {
    const next = this.#future.pop();
    if (!next) return false;
    this.#past.push(this.#document);
    this.#document = next;
    this.#pruneSelection();
    return true;
  }

  setSelection(input: unknown): void {
    assertJson(input);
    if (
      !Array.isArray(input) ||
      input.some((id) => typeof id !== "string") ||
      new Set(input).size !== input.length ||
      input.some(
        (id) => !this.#document.elements.some((element) => element.id === id),
      )
    )
      throw new CanvasError(
        "INVALID_TRANSIENT",
        "Selection must contain unique existing element IDs",
      );
    this.#selection = [...input] as string[];
  }

  /**
   * Replace a whole selection as one validated transient change. Unlike
   * `setSelection`, this cannot half-apply a modifier gesture (for example a
   * toggle whose removal and addition straddle a stale ID list).
   */
  replaceSelection(input: unknown): void {
    this.setSelection(input);
  }

  setViewport(input: unknown): void {
    assertJson(input);
    if (
      !record(input) ||
      !exactKeys(input, ["x", "y", "zoom"]) ||
      typeof input.x !== "number" ||
      typeof input.y !== "number" ||
      typeof input.zoom !== "number" ||
      input.zoom <= 0
    )
      throw new CanvasError(
        "INVALID_TRANSIENT",
        "Viewport requires finite x, y and positive zoom",
      );
    this.#viewport = { x: input.x, y: input.y, zoom: input.zoom };
  }

  #pruneSelection(): void {
    this.#selection = this.#selection.filter((id) =>
      this.#document.elements.some((element) => element.id === id),
    );
  }
}

export function createCanvasEngine(document: unknown): CanvasEngine {
  return new CanvasEngine(document);
}
