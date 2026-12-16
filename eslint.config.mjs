import nextVitals from "eslint-config-next/core-web-vitals";
import prettier from "eslint-config-prettier/flat";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores([
    "node_modules/",
    ".next/",
    "out/",
    "next-env.d.ts",
    "src/generated/",
    "playwright-report/",
    "test-results/",
  ]),
  ...nextVitals,
  {
    files: ["**/*.{ts,tsx}"],
    // Reglas con información de tipos: detectan, por ejemplo, una promesa sin await.
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      // Las Server Actions con useActionState reciben el estado previo como primer argumento aunque no lo usen.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", ignoreRestSiblings: true }],
      // React admite funciones async en `action` y en los manejadores de eventos.
      "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }],
    },
  },
  {
    // En los tests, los mocks imitan funciones async y los comparadores de Vitest devuelven `any`.
    files: ["tests/**/*.ts"],
    rules: { "@typescript-eslint/require-await": "off", "@typescript-eslint/no-unsafe-assignment": "off" },
  },
  // Último: apaga las reglas de formato, que son de Prettier.
  prettier,
]);
