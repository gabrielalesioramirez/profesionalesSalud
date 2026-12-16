import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

const ok = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  AUTH_SECRET: "a".repeat(40),
  APP_URL: "https://consultorio.test",
};

describe("validación del entorno", () => {
  it("con lo obligatorio alcanza y las opcionales vacías cuentan como ausentes", () => {
    const env = parseEnv({ ...ok, SMTP_HOST: "", SMTP_PORT: "", WHATSAPP_TEMPLATE_LANG: "" });
    expect(env.SMTP_HOST).toBeUndefined();
    expect(env.SMTP_PORT).toBe(587);
    expect(env.WHATSAPP_TEMPLATE_LANG).toBe("es_AR");
  });

  it("nombra todo lo que falta en un solo error", () => {
    const run = () => parseEnv({ NODE_ENV: "production", AUTH_SECRET: "" });
    expect(run).toThrow(/DATABASE_URL: falta/);
    expect(run).toThrow(/AUTH_SECRET: falta/);
    expect(run).toThrow(/APP_URL: falta/);
  });

  it("APP_URL es obligatoria solo en producción", () => {
    expect(parseEnv({ ...ok, NODE_ENV: "development", APP_URL: "" }).APP_URL).toBe("http://localhost:3000");
    expect(() => parseEnv({ ...ok, APP_URL: "consultorio.test" })).toThrow(/APP_URL: tiene que ser una URL/);
  });

  it("S3 a medias es un error que nombra lo que falta", () => {
    const s3 = {
      S3_BUCKET: "fotos",
      S3_ACCESS_KEY_ID: "a",
      S3_SECRET_ACCESS_KEY: "b",
      S3_PUBLIC_URL: "https://fotos.test",
    };
    expect(parseEnv({ ...ok, ...s3 }).S3_REGION).toBe("auto");
    expect(() => parseEnv({ ...ok, ...s3, S3_PUBLIC_URL: "" })).toThrow(/S3_PUBLIC_URL: falta/);
  });

  it("AUDIT_RETENTION_DAYS: 730 por defecto, admite 0 y rechaza negativos", () => {
    expect(parseEnv({ ...ok, AUDIT_RETENTION_DAYS: "" }).AUDIT_RETENTION_DAYS).toBe(730);
    expect(parseEnv({ ...ok, AUDIT_RETENTION_DAYS: "0" }).AUDIT_RETENTION_DAYS).toBe(0);
    expect(() => parseEnv({ ...ok, AUDIT_RETENTION_DAYS: "-1" })).toThrow(/AUDIT_RETENTION_DAYS/);
  });

  it("rechaza SQLite y secretos cortos sin mostrar el valor", () => {
    expect(() => parseEnv({ ...ok, DATABASE_URL: "file:./dev.db" })).toThrow(/DATABASE_URL: tiene que empezar/);
    try {
      parseEnv({ ...ok, AUTH_SECRET: "cortito" });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).toMatch(/AUTH_SECRET: es muy corto/);
      expect((e as Error).message).not.toContain("cortito");
    }
  });
});
