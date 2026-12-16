import type { User } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { form, mockNext, RedirectError, resetDb } from "./helpers";

mockNext();
const pending = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", () => ({ after: (fn: () => unknown) => pending.push(Promise.resolve(fn())) }));
vi.mock("@/auth", () => ({
  auth: async () => null,
  signIn: async () => null,
  signOut: async ({ redirectTo }: { redirectTo: string }) => {
    throw new RedirectError(redirectTo);
  },
}));
const current = vi.hoisted((): { user: Record<string, unknown> | null } => ({ user: null }));
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getCurrentUser: async () => current.user,
}));
const sent = vi.hoisted(() => [] as { to: string }[]);
vi.mock("@/lib/messaging", async (orig) => ({
  ...(await orig<typeof import("@/lib/messaging")>()),
  sendEmail: async (m: { to: string }) => {
    sent.push(m);
    return { status: "SENT" };
  },
}));
const offered = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/waitlist", async (orig) => ({
  ...(await orig<typeof import("@/lib/waitlist")>()),
  offerReleasedSlot: async (s: { id: string }) => {
    offered.push(s.id);
    return 0;
  },
}));

const { clinicConfig } = await import("@/config/clinic");
const { register } = await import("@/actions/auth");
const { acceptConsent, deleteAccount } = await import("@/actions/profile");
const { GET } = await import("@/app/api/mi-cuenta/datos/route");
const { hashPassword } = await import("@/lib/password");
const { limit, LIMITS } = await import("@/lib/rate-limit");
const { notify, sendDueReminders } = await import("@/lib/notifications");

const consent = clinicConfig.legal.version;
const DAY = 86_400_000;
let ana: User;
let pastId: string;
let futureId: string;
let insuranceId: string;

beforeEach(async () => {
  await resetDb();
  await prisma.insurance.deleteMany();
  pending.length = sent.length = offered.length = 0;
  insuranceId = (await prisma.insurance.create({ data: { name: "OSDE Reservada", kind: "PREPAGA" } })).id;
  ana = await prisma.user.create({
    data: {
      name: "Ana Privada",
      email: "ana@test.test",
      phone: "351 555-9999",
      image: "https://foto.test/ana.jpg",
      insuranceId,
      insuranceNumber: "AF-12345",
      notes: "Nota-perfil",
      emailVerified: new Date(),
      passwordHash: await hashPassword("clave-de-ana"),
    },
  });
  const service = await prisma.service.create({
    data: { name: "Yoga", slug: "yoga", category: "Terapias", description: "x", durationMin: 60 },
  });
  const pro = await prisma.professional.create({
    data: { name: "Lic. Prueba", title: "Lic.", license: "MP 1", specialty: "Yoga", bio: "x" },
  });
  const turno = (patientId: string, offset: number, status: "COMPLETED" | "CONFIRMED") => ({
    patientId,
    serviceId: service.id,
    professionalId: pro.id,
    start: new Date(Date.now() + offset),
    end: new Date(Date.now() + offset + 3_600_000),
    status,
    notes: "Dolor-lumbar",
    coverage: "OSDE Reservada · Nº AF-12345",
  });
  pastId = (await prisma.appointment.create({ data: turno(ana.id, -DAY, "COMPLETED") })).id;
  futureId = (await prisma.appointment.create({ data: turno(ana.id, DAY, "CONFIRMED") })).id;
  const otro = await prisma.user.create({ data: { name: "Beto Ajeno", email: "beto@test.test" } });
  await prisma.appointment.create({ data: { ...turno(otro.id, DAY, "CONFIRMED"), notes: "Nota-de-beto" } });
  await prisma.waitlistEntry.createMany({
    data: [
      { serviceId: service.id, userId: ana.id, name: "Ana Privada", email: "ana-otro@test.test" },
      { serviceId: service.id, name: "Ana Privada", email: "ana@test.test", notes: "Nota-espera" },
      { serviceId: service.id, name: "Beto Ajeno", email: "beto@test.test" },
    ],
  });
  await prisma.verificationToken.create({
    data: { userId: ana.id, purpose: "RESET_PASSWORD", tokenHash: "hash-secreto", expiresAt: new Date() },
  });
  await limit("login:203.0.113.7:ana@test.test", LIMITS.login);
  current.user = ana;
});

describe("consentimiento al registrarse", () => {
  const data = { name: "Carla Medina", email: "carla@test.test", phone: "351 555-0000", password: "clave-larga" };

  it("es obligatorio", async () => {
    const res = await register(null, form(data));
    expect(res?.errors?.consent).toMatch(/aceptar la política/);
    expect(await prisma.user.count({ where: { email: data.email } })).toBe(0);
  });

  it("guarda la fecha y la versión", async () => {
    await register(null, form({ ...data, consent }));
    await Promise.all(pending);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: data.email } });
    expect(user.consentVersion).toBe(consent);
    expect(user.consentAt).toBeInstanceOf(Date);
  });
});

it("quien entró con Google acepta después", async () => {
  expect((await acceptConsent(null, form({})))?.ok).toBe(false);
  expect((await prisma.user.findUniqueOrThrow({ where: { id: ana.id } })).consentAt).toBeNull();
  expect((await acceptConsent(null, form({ consent })))?.ok).toBe(true);
  expect((await prisma.user.findUniqueOrThrow({ where: { id: ana.id } })).consentVersion).toBe(consent);
});

describe("descargar mis datos", () => {
  it("sin sesión responde 401", async () => {
    current.user = null;
    expect((await GET()).status).toBe(401);
  });

  it("incluye todo lo propio, sin claves ni datos de otros", async () => {
    const res = await GET();
    expect(res.headers.get("content-disposition")).toMatch(/attachment; filename="mis-datos-.*\.json"/);
    const text = await res.text();
    const data = JSON.parse(text) as { turnos: unknown[]; listaDeEspera: unknown[] };
    expect(data.turnos).toHaveLength(2);
    expect(data.listaDeEspera).toHaveLength(2);
    for (const own of ["Ana Privada", "351 555-9999", "AF-12345", "Nota-perfil", "Dolor-lumbar", "Nota-espera"]) {
      expect(text).toContain(own);
    }
    for (const secret of [ana.passwordHash!, "hash-secreto", "beto", "Beto"]) expect(text).not.toContain(secret);
  });

  it("con el email sin confirmar no muestra pedidos hechos sin cuenta con ese email", async () => {
    current.user = { ...ana, emailVerified: null };
    expect(await (await GET()).text()).not.toContain("Nota-espera");
  });
});

describe("eliminar mi cuenta", () => {
  it("con la contraseña equivocada no toca nada", async () => {
    const res = await deleteAccount(null, form({ confirm: "otra" }));
    expect(res?.message).toMatch(/contraseña no es correcta/);
    expect(await prisma.user.findUnique({ where: { email: "ana@test.test" } })).not.toBeNull();
  });

  it("con Google pide el email, y las cuentas de administración no pueden", async () => {
    current.user = { ...ana, passwordHash: null };
    expect((await deleteAccount(null, form({ confirm: "otro@test.test" })))?.message).toMatch(/email no coincide/);
    current.user = { ...ana, role: "ADMIN" };
    expect((await deleteAccount(null, form({ confirm: "clave-de-ana" })))?.ok).toBe(false);
    expect(await prisma.user.findUnique({ where: { email: "ana@test.test" } })).not.toBeNull();
  });

  it("borra lo que identifica, conserva los turnos y libera los próximos", async () => {
    await expect(deleteAccount(null, form({ confirm: "clave-de-ana" }))).rejects.toThrow("/ingresar?eliminada=1");
    await Promise.all(pending);

    // No queda rastro de sus datos en ninguna tabla.
    const dump = JSON.stringify([
      await prisma.user.findMany(),
      await prisma.appointment.findMany({ where: { patientId: ana.id } }),
      await prisma.waitlistEntry.findMany(),
      await prisma.verificationToken.findMany(),
      await prisma.rateLimit.findMany(),
      await prisma.auditLog.findMany(),
    ]);
    for (const personal of ["Privada", "ana@", "ana-otro@", "9999", "foto.test", "AF-12345", "Nota-", "Dolor"]) {
      expect(dump).not.toContain(personal);
    }

    const user = await prisma.user.findUniqueOrThrow({ where: { id: ana.id } });
    expect(user).toMatchObject({ passwordHash: null, insuranceId: null, sessionVersion: ana.sessionVersion + 1 });
    expect(user.deletedAt).toBeInstanceOf(Date);
    const past = await prisma.appointment.findUniqueOrThrow({ where: { id: pastId } });
    expect(past.status).toBe("COMPLETED");
    expect((await prisma.appointment.findUniqueOrThrow({ where: { id: futureId } })).status).toBe("CANCELLED");
    expect(offered).toEqual([futureId]);
    expect(await prisma.auditLog.findFirst({ where: { action: "ACCOUNT_DELETED", entityId: ana.id } })).not.toBeNull();
    // Los datos de otras personas siguen igual.
    expect(await prisma.appointment.count({ where: { notes: "Nota-de-beto", status: "CONFIRMED" } })).toBe(1);
    expect(await prisma.waitlistEntry.count()).toBe(1);

    // Y no se le escribe más, aunque el panel cambie un turno viejo.
    await notify({ type: "APPOINTMENT_STATUS_CHANGED", appointmentId: pastId, status: "NO_SHOW" });
    await prisma.appointment.update({
      where: { id: futureId },
      data: { status: "CONFIRMED", createdAt: new Date(Date.now() - 5 * DAY) },
    });
    await sendDueReminders(new Date(Date.now() + 3_600_000));
    expect(sent.filter((m) => m.to.includes("anonimo"))).toHaveLength(0);
  });

  it("el mismo email se puede volver a registrar", async () => {
    await expect(deleteAccount(null, form({ confirm: "clave-de-ana" }))).rejects.toThrow(RedirectError);
    const data = { name: "Ana", email: "ana@test.test", phone: "351 555-0000", password: "clave-nueva", consent };
    await register(null, form(data));
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "ana@test.test" } });
    expect(user.id).not.toBe(ana.id);
  });
});
