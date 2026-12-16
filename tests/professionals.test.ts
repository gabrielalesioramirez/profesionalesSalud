import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { form, mockNext, RedirectError, resetDb } from "./helpers";

mockNext();
vi.mock("@/auth", () => ({ auth: async () => null }));
const me = vi.hoisted(() => ({ id: "" }));
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  requireAdmin: async () => ({ id: me.id, role: "ADMIN" }),
}));

const { saveProfessional } = await import("@/actions/admin/professionals");

const proFields = {
  name: "Lic. Nueva Profesional",
  title: "Licenciada en Kinesiología",
  license: "MP 9999",
  specialty: "Kinesiología",
  bio: "Bio de prueba suficientemente larga.",
};

async function save(extra: Record<string, string>) {
  try {
    return await saveProfessional(null, form({ ...proFields, ...extra }));
  } catch (e) {
    if (e instanceof RedirectError) return { ok: true, message: e.url };
    throw e;
  }
}

beforeEach(async () => {
  await resetDb();
  me.id = (await prisma.user.create({ data: { name: "Recepción", email: "admin@test.test", role: "ADMIN" } })).id;
});

describe("dar acceso al panel a un email que ya existe", () => {
  it("sin verificar: exige contraseña nueva", async () => {
    await prisma.user.create({
      data: { name: "Intruso", email: "pro@test.test", passwordHash: await hashPassword("del-intruso") },
    });
    const res = await save({ loginEmail: "pro@test.test" });
    expect(res?.ok).toBe(false);
    expect(res?.errors?.loginPassword).toBeTruthy();
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "pro@test.test" } });
    expect(user.role).toBe("PATIENT");
  });

  it("sin verificar: reemplaza la contraseña, promueve y cierra sesiones", async () => {
    await prisma.user.create({
      data: { name: "Intruso", email: "pro@test.test", passwordHash: await hashPassword("del-intruso") },
    });
    const res = await save({ loginEmail: "pro@test.test", loginPassword: "nueva-del-consultorio" });
    expect(res?.ok).toBe(true);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "pro@test.test" } });
    expect(user.role).toBe("ADMIN");
    expect(user.sessionVersion).toBe(1);
    expect(user.emailVerified).not.toBeNull();
    expect(await verifyPassword("del-intruso", user.passwordHash)).toBe(false);
    expect(await verifyPassword("nueva-del-consultorio", user.passwordHash)).toBe(true);
  });

  it("con turnos activos como paciente: no se promueve", async () => {
    const patient = await prisma.user.create({
      data: { name: "Paciente", email: "pro@test.test", emailVerified: new Date() },
    });
    const service = await prisma.service.create({
      data: { name: "Kine", slug: "kine", category: "Kinesiología", description: "x", durationMin: 45 },
    });
    const pro = await prisma.professional.create({
      data: { name: "Otra", title: "t", license: "l", specialty: "s", bio: "b" },
    });
    const start = new Date(Date.now() + 3 * 86_400_000);
    await prisma.appointment.create({
      data: {
        patientId: patient.id,
        professionalId: pro.id,
        serviceId: service.id,
        start,
        end: new Date(start.getTime() + 2_700_000),
      },
    });
    const res = await save({ loginEmail: "pro@test.test", loginPassword: "nueva-del-consultorio" });
    expect(res?.ok).toBe(false);
    expect(res?.message).toMatch(/turno/);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: patient.id } })).role).toBe("PATIENT");
  });

  it("verificada y sin turnos: se promueve sin tocar la contraseña", async () => {
    const hash = await hashPassword("propia-1234");
    await prisma.user.create({
      data: { name: "Pro", email: "pro@test.test", passwordHash: hash, emailVerified: new Date() },
    });
    const res = await save({ loginEmail: "pro@test.test" });
    expect(res?.ok).toBe(true);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "pro@test.test" } });
    expect(user.role).toBe("ADMIN");
    expect(user.passwordHash).toBe(hash);
    expect(user.sessionVersion).toBe(1); // cambió el rol
  });

  it("cuenta nueva creada desde el panel: queda verificada", async () => {
    const res = await save({ loginEmail: "nueva@test.test", loginPassword: "inicial-1234" });
    expect(res?.ok).toBe(true);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "nueva@test.test" } });
    expect(user.role).toBe("ADMIN");
    expect(user.emailVerified).not.toBeNull();
  });
});
