import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { addMinutes } from "@/lib/time";

export const BATCH_SIZE = 1000;
/** Margen para que la ruta responda antes de su `maxDuration` de 60 s. */
const BUDGET_MS = 45_000;

/**
 * Borra los datos que cumplieron su plazo (ver "Retención de datos" en el README).
 * Va por lotes cortos para no retener bloqueos. Si se acaba el tiempo devuelve
 * `finished: false` y la corrida siguiente sigue desde ahí.
 */
export async function cleanup(now = new Date(), budgetMs = BUDGET_MS) {
  const deadline = Date.now() + budgetMs;
  const daysAgo = (days: number) => addMinutes(now, -days * 24 * 60);
  let finished = true;

  async function inBatches(deleteBatch: () => Promise<{ count: number }>) {
    let total = 0;
    while (Date.now() < deadline) {
      const { count } = await deleteBatch();
      total += count;
      if (count < BATCH_SIZE) return total;
    }
    finished = false;
    return total;
  }

  const rateLimits = await inBatches(() =>
    prisma.rateLimit.deleteMany({ where: { resetAt: { lt: now } }, limit: BATCH_SIZE }),
  );
  const tokens = await inBatches(() =>
    prisma.verificationToken.deleteMany({
      where: { OR: [{ expiresAt: { lt: daysAgo(7) } }, { usedAt: { lt: daysAgo(7) } }] },
      limit: BATCH_SIZE,
    }),
  );
  const unconfirmed: Prisma.WaitlistEntryWhereInput = {
    status: "PENDING_CONFIRMATION",
    createdAt: { lt: daysAgo(7) },
  };
  const waitlist = await inBatches(async () => {
    const batch = await prisma.waitlistEntry.findMany({ where: unconfirmed, select: { id: true }, take: BATCH_SIZE });
    // Repite la condición: `limit` no la vuelve a mirar y borraría un pedido confirmado en ese instante.
    return prisma.waitlistEntry.deleteMany({ where: { id: { in: batch.map((e) => e.id) }, ...unconfirmed } });
  });
  const retention = env.AUDIT_RETENTION_DAYS;
  const auditLogs =
    retention === 0
      ? 0
      : await inBatches(() =>
          prisma.auditLog.deleteMany({ where: { createdAt: { lt: daysAgo(retention) } }, limit: BATCH_SIZE }),
        );

  return { rateLimits, tokens, waitlist, auditLogs, finished };
}
