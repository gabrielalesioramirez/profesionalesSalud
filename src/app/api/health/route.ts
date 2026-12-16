import { prisma } from "@/lib/db";
import { logError } from "@/lib/log";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

/** Para monitoreo: 200 si el sitio responde y llega a la base; 503 si no. */
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ ok: true }, { headers });
  } catch (e) {
    await logError("health", e);
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
