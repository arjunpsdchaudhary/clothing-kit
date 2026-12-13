import {
  type DesignDocument,
  CURRENT_SCHEMA_VERSION,
  parseDesignDocument,
} from "@clothing-kit/design-types";

export function consume(input: unknown): DesignDocument {
  const document = parseDesignDocument(input);
  if (document.schemaVersion !== CURRENT_SCHEMA_VERSION)
    throw new Error("Unexpected version");
  return document;
}
