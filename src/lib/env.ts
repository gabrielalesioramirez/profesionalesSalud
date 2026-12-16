import { z } from "zod";

/**
 * Variables de entorno validadas. Es el único lugar de `src` que lee `process.env`
 * (Prisma y Auth.js leen las suyas por su cuenta: acá se controla que estén).
 * `src/instrumentation.ts` lo carga al arrancar el servidor: si falta algo
 * obligatorio, el sitio no arranca.
 */

const optional = z.string().optional();
const url = z.url({ protocol: /^https?$/, error: "tiene que ser una URL completa, por ejemplo https://tudominio.com" });

const S3_REQUIRED = ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_PUBLIC_URL"] as const;

function buildSchema(production: boolean) {
  return z.object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z
      .string({ error: "falta la cadena de conexión a Postgres" })
      .regex(/^postgres(ql)?:\/\//, "tiene que empezar con postgresql:// (SQLite ya no se usa)"),
    AUTH_SECRET: z
      .string({ error: "falta. Generalo con: npx auth secret" })
      .min(32, "es muy corto (mínimo 32 caracteres). Generalo con: npx auth secret"),
    // Va en los enlaces de los emails: en producción no puede quedar en localhost por descuido.
    APP_URL: production
      ? z.string({ error: "falta la URL pública del sitio" }).pipe(url)
      : url.default("http://localhost:3000"),

    AUTH_GOOGLE_ID: optional,
    AUTH_GOOGLE_SECRET: optional,
    TURNSTILE_SITE_KEY: optional,
    TURNSTILE_SECRET_KEY: optional,

    SMTP_HOST: optional,
    SMTP_PORT: z.coerce.number({ error: "tiene que ser un número" }).int().positive().default(587),
    SMTP_USER: optional,
    SMTP_PASS: optional,
    EMAIL_FROM: optional,

    WHATSAPP_TOKEN: optional,
    WHATSAPP_PHONE_NUMBER_ID: optional,
    WHATSAPP_TEMPLATE: optional,
    WHATSAPP_REMINDER_TEMPLATE: optional,
    WHATSAPP_TEMPLATE_LANG: z.string().default("es_AR"),
    WHATSAPP_API_VERSION: z.string().default("v26.0"),

    // Sin él, las rutas de /api/cron rechazan todos los pedidos.
    CRON_SECRET: z.string().min(16, "es muy corto (mínimo 16 caracteres)").optional(),

    // Sin él se deriva de AUTH_SECRET.
    RATE_LIMIT_SECRET: z.string().min(32, "es muy corto (mínimo 32 caracteres)").optional(),
    AUDIT_RETENTION_DAYS: z.coerce
      .number({ error: "tiene que ser un número" })
      .int("tiene que ser un número entero")
      .min(0, "no puede ser negativo (0 = no borrar)")
      .default(730),

    S3_BUCKET: optional,
    S3_ACCESS_KEY_ID: optional,
    S3_SECRET_ACCESS_KEY: optional,
    S3_PUBLIC_URL: url.optional(),
    S3_ENDPOINT: url.optional(),
    S3_REGION: z.string().default("auto"),

    SENTRY_DSN: url.optional(),
  });
}

export type Env = z.infer<ReturnType<typeof buildSchema>>;

/** Valida y devuelve el entorno. El error nombra las variables, nunca sus valores. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  // En .env.example las opcionales van como "": vacía es lo mismo que ausente.
  const filled = Object.fromEntries(Object.entries(source).filter(([, v]) => v?.trim()));
  const result = buildSchema(filled.NODE_ENV === "production").safeParse(filled);
  const lines = result.success ? [] : result.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
  // Con S3 a medias las fotos irían al disco sin avisar (y en muchos hostings se pierden).
  const missing = S3_REQUIRED.filter((k) => !filled[k]);
  if (missing.length > 0 && missing.length < S3_REQUIRED.length) {
    lines.push(...missing.map((k) => `  - ${k}: falta para usar S3/R2 (o vaciá todas las S3_*)`));
  }
  if (result.success && lines.length === 0) return result.data;
  throw new Error(`Configuración inválida. Revisá el archivo .env (guía en .env.example):\n${lines.join("\n")}`);
}

// `next build` carga los módulos sin necesitar los secretos (por ejemplo, en una imagen
// de Docker): ahí se completan con valores de relleno y la validación real corre al arrancar.
const building = process.env.NEXT_PHASE === "phase-production-build";
const placeholders = {
  DATABASE_URL: "postgresql://build",
  AUTH_SECRET: "x".repeat(32),
  APP_URL: "http://localhost:3000",
};

export const env = parseEnv(building ? { ...process.env, ...placeholders } : process.env);
