import { Prisma } from "@/generated/prisma/client";
import { describe, expect, it, vi } from "vitest";
import { BookingError, withConflictRetry } from "@/lib/booking";
import { prisma } from "@/lib/db";
import { resetDb } from "./helpers";

const conflict = () => new Prisma.PrismaClientKnownRequestError("conflicto", { code: "P2034", clientVersion: "test" });

describe("reintentos ante conflictos de escritura", () => {
  it("reintenta y devuelve el resultado cuando el conflicto se resuelve", async () => {
    const run = vi.fn().mockRejectedValueOnce(conflict()).mockRejectedValueOnce(conflict()).mockResolvedValue("turno");
    expect(await withConflictRetry(run)).toBe("turno");
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("después de 3 reintentos avisa con un mensaje claro", async () => {
    const run = vi.fn().mockRejectedValue(conflict());
    await expect(withConflictRetry(run)).rejects.toThrow(/se está reservando en este momento, probá de nuevo/);
    expect(run).toHaveBeenCalledTimes(4);
  });

  it("no reintenta otros errores", async () => {
    const run = vi.fn().mockRejectedValue(new BookingError("Ya tenés otro turno en ese horario."));
    await expect(withConflictRetry(run)).rejects.toThrow(/otro turno/);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("un conflicto real de Postgres llega como P2034 y se reintenta", async () => {
    await resetDb();
    const key = "contador";
    await prisma.rateLimit.create({ data: { key, count: 0, resetAt: new Date() } });
    let runs = 0;
    const bump = () =>
      withConflictRetry(() =>
        prisma.$transaction(
          async (tx) => {
            runs++;
            const { count } = await tx.rateLimit.findUniqueOrThrow({ where: { key } });
            await tx.$queryRaw`SELECT 1 FROM pg_sleep(0.1)`; // asegura que las dos lean antes de escribir
            await tx.rateLimit.update({ where: { key }, data: { count: count + 1 } });
          },
          { isolationLevel: "Serializable" },
        ),
      );
    await Promise.all([bump(), bump()]);
    expect((await prisma.rateLimit.findUniqueOrThrow({ where: { key } })).count).toBe(2);
    expect(runs).toBeGreaterThan(2);
  });

  it("también reintenta si Postgres detecta el conflicto recién al confirmar", async () => {
    await resetDb();
    let runs = 0;
    let arrived = 0;
    let release = () => {};
    const bothWrote = new Promise<void>((ok) => (release = ok));
    /** Cada una cuenta y agrega: las dos no pueden ver cero, y ninguna pisa la fila de la otra. */
    const add = (key: string) =>
      withConflictRetry(() =>
        prisma.$transaction(
          async (tx) => {
            runs++;
            const count = await tx.rateLimit.count();
            await tx.rateLimit.create({ data: { key, count, resetAt: new Date() } });
            if (++arrived === 2) release();
            await bothWrote;
          },
          { isolationLevel: "Serializable" },
        ),
      );
    await Promise.all([add("a"), add("b")]);
    expect((await prisma.rateLimit.findMany()).map((r) => r.count).sort()).toEqual([0, 1]);
    expect(runs).toBe(3);
  });
});
