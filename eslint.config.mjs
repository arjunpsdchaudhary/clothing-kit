import js from "@eslint/js";
import globals from "globals";

export default [
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/build/**",
      "**/coverage/**",
    ],
  },
  { ...js.configs.recommended, files: ["scripts/**/*.mjs", "tests/**/*.mjs"] },
  {
    files: ["scripts/**/*.mjs", "tests/**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["tests/browser.test.mjs", "tests/playground.test.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
