import type { Prisma } from "@/generated/prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/cron/limpieza/route";
import { BATCH_SIZE, cleanup } from "@/lib/cleanup";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { resetDb } from "./helpers";

const now = new Date("2026-06-01T12:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
const log = (days: number): Prisma.AuditLogCreateManyInput => ({
  actorId: "a",
  action: "DELETED",
  entity: "Service",
  entityId: `hace-${days}`,
  createdAt: daysAgo(days),
});
const call = (authorization?: string) =>
  GET(new Request("http://localhost/api/cron/limpieza", { headers: authorization ? { authorization } : {} }));

beforeEach(resetDb);
afterEach(() => void vi.restoreAllMocks());

describe("limpieza", () => {
  it("contadores del rate limit: solo los vencidos", async () => {
    await prisma.rateLimit.createMany({
      data: [
        { key: "vencido", count: 1, resetAt: daysAgo(0.01) },
        { key: "vigente", count: 1, resetAt: daysAgo(-0.01) },
      ],
    });
    expect(await cleanup(now)).toMatchObject({ rateLimits: 1 });
    expect((await prisma.rateLimit.findMany()).map((r) => r.key)).toEqual(["vigente"]);
  });

  it("auditoría: respeta AUDIT_RETENTION_DAYS", async () => {
    await prisma.auditLog.createMany({ data: [log(731), log(729)] });
    expect(await cleanup(now)).toMatchObject({ auditLogs: 1 });
    expect((await prisma.auditLog.findMany()).map((l) => l.entityId)).toEqual(["hace-729"]);
  });

  it("auditoría: con 0 no se borra nada", async () => {
    vi.spyOn(env, "AUDIT_RETENTION_DAYS", "get").mockReturnValue(0);
    await prisma.auditLog.createMany({ data: [log(5000)] });
    expect(await cleanup(now)).toMatchObject({ auditLogs: 0 });
    expect(await prisma.auditLog.count()).toBe(1);
  });

  it("tokens: vencidos o usados hace más de 7 días", async () => {
    const { id: userId } = await prisma.user.create({ data: { name: "Ana", email: "ana@test.test" } });
    const token = (tokenHash: string, expiresAt: Date, usedAt: Date | null = null) => ({
      userId,
      purpose: "VERIFY_EMAIL" as const,
      tokenHash,
      expiresAt,
      usedAt,
    });
    await prisma.verificationToken.createMany({
      data: [
        token("vencido-8", daysAgo(8)),
        token("usado-8", daysAgo(-1), daysAgo(8)),
        token("vencido-6", daysAgo(6)),
        token("usado-6", daysAgo(-1), daysAgo(6)),
        token("vigente", daysAgo(-1)),
      ],
    });
    expect(await cleanup(now)).toMatchObject({ tokens: 2 });
    const left = await prisma.verificationToken.findMany({ orderBy: { tokenHash: "asc" } });
    expect(left.map((t) => t.tokenHash)).toEqual(["usado-6", "vencido-6", "vigente"]);
  });

  it("lista de espera: solo los pedidos que nadie confirmó en 7 días", async () => {
    const service = await prisma.service.create({
      data: { name: "Yoga", slug: "yoga", category: "Terapias", description: "x", durationMin: 60 },
    });
    const entry = (name: string, status: "PENDING_CONFIRMATION" | "OPEN", days: number) => ({
      name,
      email: "x@test.test",
      serviceId: service.id,
      status,
      createdAt: daysAgo(days),
    });
    await prisma.waitlistEntry.createMany({
      data: [
        entry("sin confirmar, 8 días", "PENDING_CONFIRMATION", 8),
        entry("sin confirmar, 6 días", "PENDING_CONFIRMATION", 6),
        entry("confirmado, 90 días", "OPEN", 90),
      ],
    });
    expect(await cleanup(now)).toMatchObject({ waitlist: 1 });
    expect((await prisma.waitlistEntry.findMany({ orderBy: { name: "asc" } })).map((e) => e.name)).toEqual([
      "confirmado, 90 días",
      "sin confirmar, 6 días",
    ]);
  });

  it("borra en varios lotes hasta terminar", async () => {
    await prisma.auditLog.createMany({ data: Array.from({ length: BATCH_SIZE * 2 + 1 }, () => log(800)) });
    const spy = vi.spyOn(prisma.auditLog, "deleteMany");
    expect(await cleanup(now)).toMatchObject({ auditLogs: BATCH_SIZE * 2 + 1, finished: true });
    expect(spy).toHaveBeenCalledTimes(3);
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it("si se acaba el tiempo corta, y la corrida siguiente sigue", async () => {
    await prisma.auditLog.createMany({ data: [log(800)] });
    expect(await cleanup(now, 0)).toMatchObject({ auditLogs: 0, finished: false });
    expect(await cleanup(now)).toMatchObject({ auditLogs: 1, finished: true });
  });

  it("la ruta exige CRON_SECRET", async () => {
    await prisma.rateLimit.create({ data: { key: "vencido", count: 1, resetAt: daysAgo(1) } });
    expect((await call()).status).toBe(401);
    expect((await call("Bearer otro")).status).toBe(401);
    expect(await prisma.rateLimit.count()).toBe(1);
    const res = await call(`Bearer ${env.CRON_SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ rateLimits: 1, finished: true });

    vi.spyOn(env, "CRON_SECRET", "get").mockReturnValue(undefined);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await call("Bearer undefined")).status).toBe(401);
  });
});
