import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { TEST_DATABASE_URL } from "./tests/global-setup";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // "server-only" tira error fuera de Next; en tests lo reemplazamos por un módulo vacío.
      "server-only": fileURLToPath(new URL("./tests/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Base propia de los tests: nunca se usa la de DATABASE_URL, porque se vacía en cada test.
    env: {
      DATABASE_URL: TEST_DATABASE_URL,
      AUTH_SECRET: "secreto-solo-para-los-tests-0123456789",
      APP_URL: "http://localhost:3000",
      CRON_SECRET: "secreto-del-cron-de-los-tests",
    },
    globalSetup: ["tests/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
    // next-auth importa "next/server" sin extensión: se procesa con Vite para que lo resuelva.
    server: { deps: { inline: ["next-auth"] } },
  },
});
