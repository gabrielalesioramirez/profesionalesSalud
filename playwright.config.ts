import { defineConfig, devices } from "@playwright/test";

/**
 * Pruebas de punta a punta contra el build de producción (`npm run build` antes).
 * Usan una base propia, que se vacía y se recarga con los datos de ejemplo en cada corrida.
 */
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL || "postgresql://consultorio:consultorio@127.0.0.1:5432/consultorio_e2e";
export const SMTP_PORT = 2526;
const baseURL = "http://localhost:3100";

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    locale: "es-AR",
    // PLAYWRIGHT_CHANNEL=msedge (o chrome) usa el navegador instalado en vez del que descarga Playwright.
    channel: process.env.PLAYWRIGHT_CHANNEL,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npx prisma migrate deploy && npx prisma db seed && npx next start -p 3100",
    url: `${baseURL}/api/health`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      AUTH_SECRET: "secreto-solo-para-las-pruebas-e2e-0123456789",
      AUTH_TRUST_HOST: "true",
      AUTH_URL: baseURL,
      APP_URL: baseURL,
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(SMTP_PORT),
      EMAIL_FROM: "Consultorio <turnos@ejemplo.test>",
      // Vacías a propósito: pisan las de un .env local, para no usar nunca servicios reales.
      ...Object.fromEntries(
        [
          "SMTP_USER",
          "SMTP_PASS",
          "WHATSAPP_TOKEN",
          "TURNSTILE_SITE_KEY",
          "TURNSTILE_SECRET_KEY",
          "SENTRY_DSN",
          "S3_BUCKET",
          "S3_ACCESS_KEY_ID",
          "S3_SECRET_ACCESS_KEY",
          "S3_PUBLIC_URL",
        ].map((name) => [name, ""]),
      ),
    },
  },
});
