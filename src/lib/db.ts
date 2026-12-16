import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/lib/env";

// Sin este límite, con la base caída cada pedido esperaría para siempre.
const adapter = new PrismaPg({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 5000 });

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  // "minimal": los errores no incluyen los datos de la consulta (pueden ser de un paciente).
  new PrismaClient({ adapter, errorFormat: env.NODE_ENV === "production" ? "minimal" : "pretty" });

if (env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
