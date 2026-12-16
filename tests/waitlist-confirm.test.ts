import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { form, mockNext, resetDb } from "./helpers";

mockNext();
const pending = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", () => ({ after: (fn: () => unknown) => pending.push(Promise.resolve(fn())) }));
vi.mock("@/auth", () => ({ auth: async () => null }));
const current = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getCurrentUser: async () => current.user,
}));
const sent = vi.hoisted(() => [] as { to: string; text: string }[]);
vi.mock("@/lib/messaging", async (orig) => ({
  ...(await orig<typeof import("@/lib/messaging")>()),
  sendEmail: async (m: { to: string; text: string }) => {
    sent.push(m);
    return { status: "SENT" };
  },
}));

const { joinWaitlist } = await import("@/actions/booking");
const { confirmWaitlistEntry, offerNextSlotToEntry } = await import("@/lib/waitlist");

let serviceId: string;
const join = (email = "carla@test.test") => joinWaitlist(null, form({ serviceId, name: "Carla Medina", email }));

beforeEach(async () => {
  await resetDb();
  sent.length = 0;
  pending.length = 0;
  current.user = null;
  serviceId = (
    await prisma.service.create({
      data: { name: "Yoga", slug: "yoga", category: "Terapias", description: "x", durationMin: 60 },
    })
  ).id;
});

describe("lista de espera sin cuenta", () => {
  it("queda sin confirmar, no recibe avisos y se confirma con el enlace una sola vez", async () => {
    const res = await join();
    await Promise.all(pending);
    expect(res?.ok).toBe(true);
    const entry = await prisma.waitlistEntry.findFirstOrThrow();
    expect(entry.status).toBe("PENDING_CONFIRMATION");
    expect((await offerNextSlotToEntry(entry.id)).ok).toBe(false);

    expect(sent).toHaveLength(1);
    const token = sent[0].text.match(/token=([\w-]+)/)![1];
    expect(entry.confirmTokenHash).not.toBe(token);
    expect(await confirmWaitlistEntry(token)).toBe(true);
    expect((await prisma.waitlistEntry.findFirstOrThrow()).status).toBe("OPEN");
    expect(await confirmWaitlistEntry(token)).toBe(false);
  });

  it("máximo 3 pedidos abiertos por email", async () => {
    for (let i = 0; i < 3; i++) expect((await join())?.ok).toBe(true);
    const res = await join();
    expect(res?.ok).toBe(false);
    expect(await prisma.waitlistEntry.count()).toBe(3);
  });

  it("frena a la sexta anotación desde la misma IP en una hora", async () => {
    for (let i = 0; i < 5; i++) expect((await join(`p${i}@test.test`))?.ok).toBe(true);
    expect((await join("p6@test.test"))?.message).toMatch(/Demasiados intentos/);
  });
});

describe("lista de espera con cuenta verificada", () => {
  it("con el email de la cuenta queda abierta enseguida y no manda confirmación", async () => {
    const u = await prisma.user.create({ data: { name: "Ana", email: "ana@test.test", emailVerified: new Date() } });
    current.user = { ...u };
    await joinWaitlist(null, form({ serviceId, name: "Ana", email: "ana@test.test" }));
    await Promise.all(pending);
    expect((await prisma.waitlistEntry.findFirstOrThrow()).status).toBe("OPEN");
    expect(sent).toHaveLength(0);
  });
});
