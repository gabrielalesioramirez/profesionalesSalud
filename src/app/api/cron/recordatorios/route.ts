import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { sendDueReminders } from "@/lib/notifications";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const sha256 = (s: string) => createHash("sha256").update(s).digest();

/** Compara en tiempo constante. Sin CRON_SECRET configurado, nadie está autorizado. */
function authorized(req: Request) {
  if (!env.CRON_SECRET) {
    console.error("[recordatorios] Falta CRON_SECRET: no se envían recordatorios.");
    return false;
  }
  return timingSafeEqual(sha256(req.headers.get("authorization") ?? ""), sha256(`Bearer ${env.CRON_SECRET}`));
}

/**
 * Recordatorios de turnos. La llama un cron cada hora (vercel.json, o uno externo: ver README).
 * Acá el envío no va en `after()`: no hay un usuario esperando y así el cron ve cuántos salieron.
 */
export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  return Response.json(await sendDueReminders());
}
