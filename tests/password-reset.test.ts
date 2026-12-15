import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { issueToken } from "@/lib/tokens";
import { form, mockNext, RedirectError, resetDb } from "./helpers";

mockNext();
// `after` corre al terminar la respuesta; en tests lo esperamos para poder revisar el resultado.
const pending = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", () => ({ after: (fn: () => unknown) => pending.push(Promise.resolve(fn())) }));
vi.mock("@/auth", () => ({ auth: async () => null, signIn: vi.fn(), signOut: vi.fn() }));
const sent = vi.hoisted(() => [] as { to: string; text: string }[]);
vi.mock("@/lib/messaging", async (orig) => ({
  ...(await orig<typeof import("@/lib/messaging")>()),
  sendEmail: async (m: { to: string; text: string }) => {
    sent.push(m);
    return { status: "SENT" };
  },
}));

const { requestPasswordReset, resetPassword } = await import("@/actions/auth");

beforeEach(async () => {
  await resetDb();
  sent.length = 0;
  pending.length = 0;
});

describe("recuperar contraseña", () => {
  it("responde lo mismo exista o no la cuenta", async () => {
    await prisma.user.create({ data: { name: "Ana", email: "ana@test.test" } });
    const a = await requestPasswordReset(null, form({ email: "ana@test.test" }));
    const b = await requestPasswordReset(null, form({ email: "nadie@test.test" }));
    await Promise.all(pending);
    expect(a?.ok).toBe(true);
    expect(b?.ok).toBe(true);
    expect(a?.message?.replace("ana@test.test", "X")).toBe(b?.message?.replace("nadie@test.test", "X"));
    expect(sent.map((m) => m.to)).toEqual(["ana@test.test"]);
    expect(sent[0]!.text).toMatch(/\/restablecer\?token=/);
  });

  it("cambia la contraseña, verifica el email y cierra sesiones", async () => {
    const u = await prisma.user.create({
      data: { name: "Ana", email: "ana@test.test", passwordHash: await hashPassword("vieja-1234") },
    });
    const token = await issueToken(u.id, "RESET_PASSWORD");
    await expect(
      resetPassword(null, form({ token: token!, password: "nueva-1234", confirm: "nueva-1234" })),
    ).rejects.toThrow(RedirectError);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(await verifyPassword("nueva-1234", after.passwordHash)).toBe(true);
    expect(after.sessionVersion).toBe(1);
    expect(after.emailVerified).not.toBeNull();
    // El enlace ya no sirve.
    const again = await resetPassword(null, form({ token: token!, password: "otra-12345", confirm: "otra-12345" }));
    expect(again?.ok).toBe(false);
  });

  it("valida que las contraseñas coincidan", async () => {
    const res = await resetPassword(null, form({ token: "x", password: "nueva-1234", confirm: "distinta" }));
    expect(res?.errors?.confirm).toBeTruthy();
  });
});
