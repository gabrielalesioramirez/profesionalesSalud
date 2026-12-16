import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { clientIp, limit } from "@/lib/rate-limit";
import { resetDb } from "./helpers";

beforeEach(resetDb);

describe("rate limit", () => {
  it("deja pasar hasta el máximo y frena el siguiente", async () => {
    const now = new Date("2026-01-01T12:00:00Z");
    const opts = { max: 3, windowSec: 60 };
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await limit("k", opts, now)).ok);
    expect(results).toEqual([true, true, true, false]);
    const blocked = await limit("k", opts, now);
    expect(blocked.retryAfterSec).toBe(60);
  });

  it("vuelve a contar desde cero al vencer la ventana", async () => {
    const now = new Date("2026-01-01T12:00:00Z");
    const opts = { max: 1, windowSec: 60 };
    expect((await limit("k", opts, now)).ok).toBe(true);
    expect((await limit("k", opts, now)).ok).toBe(false);
    expect((await limit("k", opts, new Date(now.getTime() + 61_000))).ok).toBe(true);
  });

  it("cada clave cuenta por separado", async () => {
    const opts = { max: 1, windowSec: 60 };
    expect((await limit("a", opts)).ok).toBe(true);
    expect((await limit("b", opts)).ok).toBe(true);
  });

  it("en la base no queda la IP ni el email, y la misma clave da siempre el mismo código", async () => {
    const opts = { max: 5, windowSec: 60 };
    await limit("login:203.0.113.7:ana@test.test", opts);
    await limit("login:203.0.113.7:ana@test.test", opts);
    const rows = await prisma.rateLimit.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].count).toBe(2);
    expect(rows[0].key).toMatch(/^[0-9a-f]{64}$/);
    // Un SHA-256 sin secreto se podría adivinar probando IPs y emails.
    const plain = createHash("sha256").update("login:203.0.113.7:ana@test.test").digest("hex");
    expect(rows[0].key).not.toBe(plain);
  });

  it("al reutilizar una clave vencida, los pedidos simultáneos se cuentan todos", async () => {
    const now = new Date("2026-01-01T12:00:00Z");
    const opts = { max: 3, windowSec: 60 };
    await limit("k", opts, now);
    const later = new Date(now.getTime() + 61_000);
    const results = await Promise.all(Array.from({ length: 6 }, () => limit("k", opts, later)));
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    expect(await prisma.rateLimit.findMany()).toMatchObject([
      { count: 6, resetAt: new Date(later.getTime() + 60_000) },
    ]);
  });

  it("toma la primera IP de x-forwarded-for", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers())).toBe("sin-ip");
  });
});
