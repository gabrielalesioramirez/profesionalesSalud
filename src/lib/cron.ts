import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

const sha256 = (s: string) => createHash("sha256").update(s).digest();

/** Compara en tiempo constante. Sin CRON_SECRET configurado, nadie está autorizado. */
export function cronAuthorized(req: Request) {
  if (!env.CRON_SECRET) {
    console.error("[cron] Falta CRON_SECRET: no corren los recordatorios ni la limpieza.");
    return false;
  }
  return timingSafeEqual(sha256(req.headers.get("authorization") ?? ""), sha256(`Bearer ${env.CRON_SECRET}`));
}
