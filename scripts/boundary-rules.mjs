// Edges are consumer -> permitted internal dependencies; no package is created by this map.
export const allowed = /** @type {Record<string, string[]>} */ ({
  "design-types": [],
  "canvas-core": ["design-types"],
  "renderer-contracts": ["design-types"],
  "renderer-konva": ["design-types", "renderer-contracts"],
  "editor-react": ["design-types", "canvas-core", "renderer-contracts"],
  "ai-core": ["design-types", "canvas-core"],
  "ai-provider-openai": ["ai-core"],
  "ai-provider-google": ["ai-core"],
  "ai-provider-ollama": ["ai-core"],
  "export-engine": ["design-types", "renderer-contracts"],
  "garment-preview-three": ["design-types"],
  playground: [
    "design-types",
    "canvas-core",
    "renderer-contracts",
    "renderer-konva",
    "editor-react",
    "ai-core",
    "ai-provider-openai",
    "ai-provider-google",
    "ai-provider-ollama",
    "export-engine",
    "garment-preview-three",
  ],
});

/** @param {string} name */
export function shortName(name) {
  return name.startsWith("@clothing-kit/")
    ? name.slice("@clothing-kit/".length)
    : "";
}

/** @param {string} consumer @param {string} dependency */
export function internalEdgeAllowed(consumer, dependency) {
  const from = shortName(consumer);
  const to = shortName(dependency);
  return Boolean(
    from && to && Object.hasOwn(allowed, from) && allowed[from].includes(to),
  );
}

/** @param {string} name */
export function isCoreForbiddenExternal(name) {
  return /^(react(?:-dom|-konva)?|konva|next|pg|drizzle-orm|three|@types\/react(?:-dom)?|@ai-sdk\/[^/]+|openai|@google\/generative-ai|ollama)(?:\/|$)/.test(
    name,
  );
}
