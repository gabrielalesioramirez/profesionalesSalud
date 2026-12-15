import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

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
    // Base SQLite propia de los tests (prisma/test.db), recreada en cada corrida.
    env: { DATABASE_URL: "file:./test.db", APP_URL: "http://localhost:3000" },
    globalSetup: ["tests/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
    // next-auth importa "next/server" sin extensión: se procesa con Vite para que lo resuelva.
    server: { deps: { inline: ["next-auth"] } },
  },
});
