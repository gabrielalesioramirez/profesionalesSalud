import "server-only";
import { prisma } from "@/lib/db";

export type LimitOptions = { max: number; windowSec: number };

export const LIMITS = {
  login: { max: 5, windowSec: 15 * 60 },
  register: { max: 3, windowSec: 3600 },
  forgotPassword: { max: 5, windowSec: 3600 },
  resendVerification: { max: 5, windowSec: 3600 },
  waitlist: { max: 5, windowSec: 3600 },
  deleteAccount: { max: 5, windowSec: 15 * 60 },
  booking: { max: 20, windowSec: 3600 },
} satisfies Record<string, LimitOptions>;

/**
 * Ventana fija guardada en la base: funciona igual con una o varias instancias.
 * shortcut: las claves vencidas no se borran (se reutilizan si vuelve la misma); purgar con un cron si la tabla crece.
 */
export async function limit(key: string, { max, windowSec }: LimitOptions, now = new Date()) {
  const bumped = await prisma.rateLimit.updateMany({
    where: { key, resetAt: { gt: now } },
    data: { count: { increment: 1 } },
  });
  if (bumped.count === 0) {
    const resetAt = new Date(now.getTime() + windowSec * 1000);
    await prisma.rateLimit.upsert({
      where: { key },
      create: { key, count: 1, resetAt },
      update: { count: 1, resetAt },
    });
    return { ok: max >= 1, retryAfterSec: 0 };
  }
  const row = await prisma.rateLimit.findUniqueOrThrow({ where: { key } });
  return { ok: row.count <= max, retryAfterSec: Math.ceil((row.resetAt.getTime() - now.getTime()) / 1000) };
}

/** IP del visitante. Confía en x-forwarded-for: solo es fiable detrás de un proxy que lo reescriba (Vercel, Nginx, Cloudflare). */
export function clientIp(h: Headers) {
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "sin-ip";
}

export function tooManyMessage(retryAfterSec: number) {
  const minutes = Math.max(1, Math.ceil(retryAfterSec / 60));
  return `Demasiados intentos. Probá de nuevo en ${minutes} minuto${minutes > 1 ? "s" : ""}.`;
}
