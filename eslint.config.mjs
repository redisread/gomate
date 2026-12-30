import eslint from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.nsh/**",
      "**/.turbo/**",
      "**/target/**",
      "**/*.d.ts",
      "packages/api-client/src/generated.ts",
      "packages/api-client/contract/openapi.json",
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx}"],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        __MAP_WORKER_URL__: "readonly",
      },
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    rules: {
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": "off",
      // Existing product copy and compatibility code intentionally use these forms.
      "no-irregular-whitespace": "off",
      "no-regex-spaces": "off",
      "prefer-const": "off",
      "no-control-regex": "off",
      "no-loss-of-precision": "off",
      "@typescript-eslint/no-namespace": "off",
      "@typescript-eslint/no-unused-expressions": "off",
    },
  },
);
