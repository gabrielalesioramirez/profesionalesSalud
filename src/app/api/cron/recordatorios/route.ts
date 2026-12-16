import { cronAuthorized } from "@/lib/cron";
import { sendDueReminders } from "@/lib/notifications";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Recordatorios de turnos. La llama un cron cada hora (vercel.json, o uno externo: ver README).
 * Acá el envío no va en `after()`: no hay un usuario esperando y así el cron ve cuántos salieron.
 */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  return Response.json(await sendDueReminders());
}
