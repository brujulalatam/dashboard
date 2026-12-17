import js from "@eslint/js"
import astro from "eslint-plugin-astro"
import reactHooks from "eslint-plugin-react-hooks"
import globals from "globals"
import tseslint from "typescript-eslint"

/** Imports go through the `@/` alias (`src/`), never a relative path. */
const noRelativeImports = {
  "no-restricted-imports": [
    "error",
    {
      patterns: [
        {
          group: ["./*", "../*"],
          message: "Import through the @/ alias (src/) instead of a relative path.",
        },
      ],
    },
  ],
}

export default tseslint.config(
  { ignores: ["dist/", ".astro/", "node_modules/", "coverage/"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...astro.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      ...noRelativeImports,
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  {
    // The marketplace screens are ported as they were in the Next app (their
    // behaviour is pinned by the tests); their `any`s get types when touched.
    files: ["src/screens/**"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    // Tests mock modules with loose shapes on purpose.
    files: ["**/*.test.{ts,tsx}", "src/test/**"],
    languageOptions: { globals: { ...globals.vitest } },
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
)
