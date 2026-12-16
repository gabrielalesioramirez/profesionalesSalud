import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { addDays, todayKey, weekdayOf, zonedDate } from "@/lib/time";
import { form, mockNext, RedirectError, resetDb } from "./helpers";

mockNext();
vi.mock("@/auth", () => ({ auth: async () => null }));
const me = vi.hoisted(() => ({ id: "" }));
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  requireAdmin: async () => ({ id: me.id, role: "ADMIN" }),
}));

const { deleteProfessional } = await import("@/actions/admin/professionals");
const { BookingError, createAppointment } = await import("@/lib/booking");

const dateKey = addDays(todayKey(), 7);
let proId: string;
let serviceId: string;
let patientIds: string[];

async function remove() {
  try {
    await deleteProfessional(form({ id: proId }));
  } catch (e) {
    if (e instanceof RedirectError) return e.url;
    throw e;
  }
}

function pastAppointment() {
  const start = new Date(Date.now() - 7 * 86_400_000);
  return prisma.appointment.create({
    data: {
      patientId: patientIds[0]!,
      professionalId: proId,
      serviceId,
      start,
      end: new Date(start.getTime() + 3_600_000),
      status: "COMPLETED",
    },
  });
}

beforeEach(async () => {
  await resetDb();
  me.id = (await prisma.user.create({ data: { name: "Recepción", email: "admin@test.test", role: "ADMIN" } })).id;
  const login = await prisma.user.create({ data: { name: "Pro", email: "pro@test.test", role: "ADMIN" } });
  const service = await prisma.service.create({
    data: { name: "Kine", slug: "kine", category: "Kinesiología", description: "x", durationMin: 60 },
  });
  serviceId = service.id;
  const pro = await prisma.professional.create({
    data: {
      userId: login.id,
      name: "Pro",
      title: "t",
      license: "l",
      specialty: "s",
      bio: "b",
      services: { create: { serviceId } },
      availability: { create: { weekday: weekdayOf(dateKey), startTime: "08:00", endTime: "20:00", slotMinutes: 60 } },
    },
  });
  proId = pro.id;
  patientIds = [];
  for (let i = 0; i < 6; i++) {
    patientIds.push((await prisma.user.create({ data: { name: `P${i}`, email: `p${i}@test.test` } })).id);
  }
});

describe("reservas simultáneas", () => {
  it("seis pacientes por el mismo cupo: entra uno solo y el resto recibe un mensaje", async () => {
    // Abre las conexiones antes: si no, la primera reserva termina antes de que empiecen las demás.
    await Promise.all(patientIds.map(() => prisma.$queryRaw`SELECT 1 FROM pg_sleep(0.3)`));
    const results = await Promise.allSettled(
      patientIds.map((patientId) =>
        createAppointment({ patientId, professionalId: proId, serviceId, start: zonedDate(dateKey, "10:00"), modality: "IN_PERSON" }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(BookingError);
    expect(await prisma.appointment.count()).toBe(1);
  });
});

describe("historia clínica", () => {
  it("la base no deja borrar un paciente, profesional o servicio con turnos", async () => {
    await pastAppointment();
    await expect(prisma.user.delete({ where: { id: patientIds[0]! } })).rejects.toThrow();
    await expect(prisma.professional.delete({ where: { id: proId } })).rejects.toThrow();
    await expect(prisma.service.delete({ where: { id: serviceId } })).rejects.toThrow();
    expect(await prisma.appointment.count()).toBe(1);
  });

  it("eliminar un profesional con historial es un borrado lógico y le quita el acceso", async () => {
    await pastAppointment();
    expect(await remove()).toMatch(/ok=eliminado/);
    const pro = await prisma.professional.findUniqueOrThrow({ where: { id: proId }, include: { availability: true, services: true } });
    expect(pro).toMatchObject({ active: false, userId: null, availability: [], services: [] });
    expect(pro.deletedAt).not.toBeNull();
    expect((await prisma.user.findUniqueOrThrow({ where: { email: "pro@test.test" } })).role).toBe("PATIENT");
    expect(await prisma.appointment.count()).toBe(1);
  });

  it("sin turnos se borra de verdad", async () => {
    expect(await remove()).toMatch(/ok=eliminado/);
    expect(await prisma.professional.count()).toBe(0);
  });

  it("con turnos próximos no se puede eliminar", async () => {
    await createAppointment({ patientId: patientIds[0]!, professionalId: proId, serviceId, start: zonedDate(dateKey, "10:00"), modality: "IN_PERSON" });
    expect(await remove()).toMatch(/error=con-turnos/);
    expect((await prisma.professional.findUniqueOrThrow({ where: { id: proId } })).deletedAt).toBeNull();
  });
});
