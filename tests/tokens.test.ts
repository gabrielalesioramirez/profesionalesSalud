import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { consumeToken, hashToken, issueToken, peekToken, RESEND_COOLDOWN_MS } from "@/lib/tokens";
import { resetDb } from "./helpers";

let userId: string;

beforeEach(async () => {
  await resetDb();
  userId = (await prisma.user.create({ data: { name: "Ana", email: "ana@test.test" } })).id;
});

describe("tokens de un solo uso", () => {
  it("guarda solo el hash SHA-256 del token", async () => {
    const raw = await issueToken(userId, "VERIFY_EMAIL");
    expect(raw).toBeTruthy();
    const rows = await prisma.verificationToken.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).toBe(hashToken(raw!));
    expect(rows[0]!.tokenHash).not.toContain(raw!);
  });

  it("el de verificación vence a las 24 h y el de contraseña a la hora", async () => {
    const now = new Date("2026-01-01T12:00:00Z");
    await issueToken(userId, "VERIFY_EMAIL", now);
    await issueToken(userId, "RESET_PASSWORD", now);
    const rows = await prisma.verificationToken.findMany();
    const ttl = (p: string) => rows.find((r) => r.purpose === p)!.expiresAt.getTime() - now.getTime();
    expect(ttl("VERIFY_EMAIL")).toBe(24 * 3600_000);
    expect(ttl("RESET_PASSWORD")).toBe(3600_000);
  });

  it("se puede usar una sola vez", async () => {
    const raw = await issueToken(userId, "RESET_PASSWORD");
    expect(await consumeToken(raw!, "RESET_PASSWORD")).toBe(userId);
    expect(await consumeToken(raw!, "RESET_PASSWORD")).toBeNull();
  });

  it("dos usos simultáneos: solo uno gana", async () => {
    const raw = await issueToken(userId, "RESET_PASSWORD");
    const results = await Promise.all([consumeToken(raw!, "RESET_PASSWORD"), consumeToken(raw!, "RESET_PASSWORD")]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("rechaza tokens vencidos, de otro tipo o inventados", async () => {
    const now = new Date();
    const raw = await issueToken(userId, "RESET_PASSWORD", now);
    expect(await consumeToken(raw!, "VERIFY_EMAIL")).toBeNull();
    expect(await peekToken(raw!, "RESET_PASSWORD", new Date(now.getTime() + 3600_000 + 1))).toBeNull();
    expect(await consumeToken("inventado", "RESET_PASSWORD")).toBeNull();
    expect(await consumeToken(undefined, "RESET_PASSWORD")).toBeNull();
  });

  it("no reenvía antes de un minuto y el nuevo anula al anterior", async () => {
    const now = new Date();
    const first = await issueToken(userId, "VERIFY_EMAIL", now);
    expect(await issueToken(userId, "VERIFY_EMAIL", new Date(now.getTime() + 1000))).toBeNull();
    const later = new Date(now.getTime() + RESEND_COOLDOWN_MS + 1000);
    const second = await issueToken(userId, "VERIFY_EMAIL", later);
    expect(second).toBeTruthy();
    expect(await consumeToken(first!, "VERIFY_EMAIL", later)).toBeNull();
    expect(await consumeToken(second!, "VERIFY_EMAIL", later)).toBe(userId);
  });
});
