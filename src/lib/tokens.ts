import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";

export const TOKEN_PURPOSES = ["VERIFY_EMAIL", "RESET_PASSWORD"] as const;
export type TokenPurpose = (typeof TOKEN_PURPOSES)[number];

export const TOKEN_TTL_MS: Record<TokenPurpose, number> = {
  VERIFY_EMAIL: 24 * 60 * 60 * 1000,
  RESET_PASSWORD: 60 * 60 * 1000,
};

/** Tiempo mínimo entre dos envíos del mismo tipo a una cuenta. */
export const RESEND_COOLDOWN_MS = 60 * 1000;

export function hashToken(raw: string) {
  return createHash("sha256").update(raw).digest("hex");
}

/**
 * Crea un token nuevo y anula los anteriores sin usar del mismo tipo.
 * Devuelve el token en claro (solo para armar el enlace) o null si se pidió
 * otro hace menos de RESEND_COOLDOWN_MS.
 */
export async function issueToken(userId: string, purpose: TokenPurpose, now = new Date()) {
  const recent = await prisma.verificationToken.findFirst({
    where: { userId, purpose, createdAt: { gt: new Date(now.getTime() - RESEND_COOLDOWN_MS) } },
  });
  if (recent) return null;
  const raw = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.verificationToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: now } }),
    prisma.verificationToken.create({
      data: { userId, purpose, tokenHash: hashToken(raw), expiresAt: new Date(now.getTime() + TOKEN_TTL_MS[purpose]) },
    }),
  ]);
  return raw;
}

/** Busca un token válido (sin usar ni vencido) sin consumirlo. */
export async function peekToken(raw: string | undefined, purpose: TokenPurpose, now = new Date()) {
  if (!raw || raw.length > 200) return null;
  const token = await prisma.verificationToken.findUnique({ where: { tokenHash: hashToken(raw) } });
  if (!token || token.purpose !== purpose || token.usedAt || token.expiresAt <= now) return null;
  return token;
}

/**
 * Consume el token de forma atómica: si dos pedidos llegan a la vez, solo uno
 * lo marca como usado. Devuelve el userId o null si no es válido.
 */
export async function consumeToken(raw: string | undefined, purpose: TokenPurpose, now = new Date()) {
  const token = await peekToken(raw, purpose, now);
  if (!token) return null;
  const { count } = await prisma.verificationToken.updateMany({
    where: { id: token.id, usedAt: null },
    data: { usedAt: now },
  });
  return count === 1 ? token.userId : null;
}
