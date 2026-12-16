import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Prisma ya no lee el .env por su cuenta. Las variables que ya están definidas tienen prioridad.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // Sin env(), que falla si la variable no está: `prisma generate` corre al instalar y no la necesita.
  datasource: { url: process.env.DATABASE_URL },
});
