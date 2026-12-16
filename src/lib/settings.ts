import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

type Db = PrismaClient | Prisma.TransactionClient;

/** Configuración editable desde el panel (fila única). */
export async function getClinicSettings(db: Db = prisma) {
  const row = await db.clinicSettings.findUnique({ where: { id: 1 } });
  return { maxConcurrentPatients: row?.maxConcurrentPatients ?? 0 };
}
