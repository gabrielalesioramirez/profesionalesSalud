import "server-only";
import { createHmac } from "node:crypto";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";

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

const secret = env.RATE_LIMIT_SECRET ?? createHmac("sha256", env.AUTH_SECRET).update("rate-limit").digest();

/** Ventana fija guardada en la base: funciona igual con una o varias instancias. */
export async function limit(rawKey: string, { max, windowSec }: LimitOptions, now = new Date()) {
  // La clave trae IP, email o id. Se guarda su HMAC: sin el secreto no se puede averiguar probando valores.
  const key = createHmac("sha256", secret).update(rawKey).digest("hex");
  await prisma.rateLimit.deleteMany({ where: { key, resetAt: { lte: now } } });
  // Un solo INSERT … ON CONFLICT: los pedidos simultáneos se cuentan todos.
  const { count, resetAt } = await prisma.rateLimit.upsert({
    where: { key },
    create: { key, count: 1, resetAt: new Date(now.getTime() + windowSec * 1000) },
    update: { count: { increment: 1 } },
  });
  return { ok: count <= max, retryAfterSec: Math.ceil((resetAt.getTime() - now.getTime()) / 1000) };
}

/** IP del visitante. Confía en x-forwarded-for: solo es fiable detrás de un proxy que lo reescriba (Vercel, Nginx, Cloudflare). */
export function clientIp(h: Headers) {
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "sin-ip";
}

export function tooManyMessage(retryAfterSec: number) {
  const minutes = Math.max(1, Math.ceil(retryAfterSec / 60));
  return `Demasiados intentos. Probá de nuevo en ${minutes} minuto${minutes > 1 ? "s" : ""}.`;
}
