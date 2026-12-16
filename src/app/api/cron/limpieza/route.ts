import { cleanup } from "@/lib/cleanup";
import { cronAuthorized } from "@/lib/cron";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Borra los datos que cumplieron su plazo. La llama un cron una vez por día (vercel.json, o uno externo: ver README). */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  return Response.json(await cleanup());
}
