import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { AuditAction, AuditEntity } from "@/lib/constants";

type Entry = {
  actorId: string;
  action: AuditAction;
  entity: AuditEntity;
  entityId: string;
  /** Detalle del cambio. Sin nombres, contacto ni notas de pacientes. */
  data?: Prisma.InputJsonObject;
};

/**
 * Agrega una fila al registro de auditoría. Va siempre en la misma transacción que
 * el cambio: no puede quedar uno sin el otro.
 */
export function audit(db: PrismaClient | Prisma.TransactionClient, entry: Entry) {
  return db.auditLog.create({ data: entry });
}
