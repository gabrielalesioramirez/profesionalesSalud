import { PrismaClient } from "@prisma/client";
import { env } from "@/lib/env";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  // "minimal": los errores no incluyen los datos de la consulta (pueden ser de un paciente).
  new PrismaClient({ errorFormat: env.NODE_ENV === "production" ? "minimal" : "pretty" });

if (env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
