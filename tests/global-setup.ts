import { execSync } from "node:child_process";

/** Por defecto, otra base dentro del Postgres de docker-compose.yml. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL || "postgresql://consultorio:consultorio@127.0.0.1:5432/consultorio_test";

/** Crea la base de los tests si no existe y le aplica las migraciones. Cada test la vacía con `resetDb`. */
export default function setup() {
  try {
    execSync("npx prisma migrate deploy", {
      env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
      stdio: "pipe",
    });
  } catch (e) {
    const detail = String((e as { stderr?: Buffer }).stderr ?? e);
    throw new Error(
      `No se pudo preparar la base de los tests. ¿Está corriendo Postgres? (docker compose up -d --wait)\n${detail}`,
    );
  }
}
