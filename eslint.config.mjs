import js from "@eslint/js";
import ts from "typescript-eslint";
import effectRules from "eslint-plugin-react-you-might-not-need-an-effect";
import hooks from "eslint-plugin-react-hooks";
import react from "eslint-plugin-react";
import a11y from "eslint-plugin-jsx-a11y";

export default ts.config(
  {
    ignores: [
      "**/node_modules/**",
      "apps/mobile/{ios,android,.expo}/**",
      "out/**",
      "release/**",
      ".cache/**",
      ".pnpm-store/**",
      "coverage/**",
    ],
  },
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  { files: ["**/*.{mjs,cjs,js}"], extends: [js.configs.recommended] },
  {
    files: [
      "apps/mobile/**/*.{ts,tsx}",
      "packages/**/*.ts",
      "apps/server/**/*.ts",
      "src/**/*.{ts,tsx}",
      "evals/**/*.ts",
      "electron.vite.config.ts",
      "vitest.config.ts",
    ],
    extends: [js.configs.recommended, ...ts.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        project: [
          "./apps/mobile/tsconfig.json",
          "./tsconfig.renderer.json",
          "./tsconfig.host.json",
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: { "@typescript-eslint/switch-exhaustiveness-check": "error" },
  },
  {
    files: ["src/renderer/**/*.{ts,tsx}", "apps/mobile/**/*.{ts,tsx}"],
    extends: [effectRules.configs.recommended],
    plugins: { "react-hooks": hooks },
    rules: {
      ...hooks.configs.flat.recommended.rules,
      "react-hooks/exhaustive-deps": "error",
    },
  },
  {
    files: ["src/renderer/**/*.tsx"],
    plugins: { "jsx-a11y": a11y },
    rules: a11y.flatConfigs.recommended.rules,
  },
  {
    files: ["src/renderer/**/*.tsx", "apps/mobile/**/*.tsx"],
    plugins: { react },
    settings: { react: { version: "detect" } },
    rules: {
      curly: ["error", "all"],
      "no-nested-ternary": "error",
      "max-statements-per-line": ["error", { max: 1 }],
      "padding-line-between-statements": [
        "error",
        { blankLine: "always", prev: "import", next: "*" },
        { blankLine: "any", prev: "import", next: "import" },
        { blankLine: "always", prev: "export", next: "*" },
        { blankLine: "always", prev: "*", next: "export" },
        { blankLine: "always", prev: "*", next: "return" },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector:
            ":matches(FunctionDeclaration, FunctionExpression, ArrowFunctionExpression) > :matches(ObjectPattern, Identifier).params > TSTypeAnnotation > TSTypeLiteral[members.1]",
          message:
            "Give multi-field component props a named type or interface above the component.",
        },
      ],
      "react/jsx-key": "error",
      "react/jsx-no-duplicate-props": "error",
      "react/jsx-no-undef": "error",
      "react/no-array-index-key": "error",
      "react/no-unstable-nested-components": "error",
      "react/button-has-type": "error",
    },
  },
);
