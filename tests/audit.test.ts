import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { addDays, todayKey, weekdayOf, zonedDate } from "@/lib/time";
import { form, mockNext, RedirectError, resetDb } from "./helpers";

mockNext();
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/auth", () => ({ auth: async () => null }));
const me = vi.hoisted(() => ({ id: "", patient: null as object | null }));
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  requireAdmin: async () => ({ id: me.id, role: "ADMIN" }),
  getCurrentUser: async () => me.patient,
}));

const { setAppointmentStatus, staffReschedule } = await import("@/actions/admin/appointments");
const { cancelOwnAppointment } = await import("@/actions/booking");
const { deleteWaitlistEntry } = await import("@/actions/admin/catalog");
const { deleteTimeOff } = await import("@/actions/admin/schedule");
const { saveProfessional } = await import("@/actions/admin/professionals");

const dateKey = addDays(todayKey(), 7);
let ids: { patientId: string; professionalId: string; serviceId: string };

const logs = () => prisma.auditLog.findMany({ orderBy: { createdAt: "asc" } });
const appointment = () =>
  prisma.appointment.create({
    data: { ...ids, start: zonedDate(dateKey, "10:00"), end: zonedDate(dateKey, "11:00"), status: "CONFIRMED" },
  });
const ignoreRedirect = (e: unknown) => {
  if (!(e instanceof RedirectError)) throw e;
};

beforeEach(async () => {
  await resetDb();
  me.id = (await prisma.user.create({ data: { name: "Recepción", email: "admin@test.test", role: "ADMIN" } })).id;
  const patient = await prisma.user.create({ data: { name: "Lucía", email: "lucia@test.test" } });
  me.patient = patient;
  const service = await prisma.service.create({
    data: { name: "Kine", slug: "kine", category: "Kinesiología", description: "x", durationMin: 60 },
  });
  const pro = await prisma.professional.create({
    data: {
      name: "Pro",
      title: "Lic.",
      license: "MP 1",
      specialty: "Kine",
      bio: "Una bio de prueba",
      services: { create: { serviceId: service.id } },
      availability: { create: { weekday: weekdayOf(dateKey), startTime: "09:00", endTime: "13:00" } },
    },
  });
  ids = { patientId: patient.id, professionalId: pro.id, serviceId: service.id };
});

describe("auditoría", () => {
  it("cambio de estado desde el panel; repetirlo no agrega otra fila", async () => {
    const a = await appointment();
    await setAppointmentStatus(null, form({ id: a.id, status: "NO_SHOW" }));
    await setAppointmentStatus(null, form({ id: a.id, status: "NO_SHOW" }));
    expect(await logs()).toMatchObject([
      {
        actorId: me.id,
        action: "APPOINTMENT_STATUS",
        entity: "Appointment",
        entityId: a.id,
        data: { from: "CONFIRMED", to: "NO_SHOW" },
      },
    ]);
  });

  it("cancelación del paciente: queda a su nombre", async () => {
    const a = await appointment();
    await cancelOwnAppointment(form({ appointmentId: a.id })).catch(ignoreRedirect);
    expect(await logs()).toMatchObject([
      { actorId: ids.patientId, action: "APPOINTMENT_STATUS", data: { to: "CANCELLED" } },
    ]);
  });

  it("reprogramación: se registra junto con el cambio, y no queda nada si falla", async () => {
    const a = await appointment();
    expect(await staffReschedule(null, form({ id: a.id, date: dateKey, time: "20:00" }))).toMatchObject({ ok: false });
    expect(await logs()).toEqual([]);
    expect(await staffReschedule(null, form({ id: a.id, date: dateKey, time: "11:00" }))).toMatchObject({ ok: true });
    expect(await prisma.appointment.findUnique({ where: { id: a.id } })).toMatchObject({
      notes: "Reprogramado por el consultorio",
    });
    expect(await logs()).toMatchObject([
      {
        actorId: me.id,
        action: "APPOINTMENT_RESCHEDULED",
        data: { previousId: a.id, from: a.start.toISOString(), to: zonedDate(dateKey, "11:00").toISOString() },
      },
    ]);
  });

  it("acceso al panel: alta, cambio de contraseña y baja", async () => {
    const base = {
      id: ids.professionalId,
      name: "Pro",
      title: "Lic.",
      license: "MP 1",
      specialty: "Kine",
      bio: "Una bio de prueba",
    };
    const save = (extra: Record<string, string>) =>
      saveProfessional(null, form({ ...base, ...extra })).catch(ignoreRedirect);
    await save({ loginEmail: "pro@test.test", loginPassword: "clave-inicial" });
    await save({ loginEmail: "pro@test.test", loginPassword: "clave-nueva-1" });
    await save({});
    const pro = await prisma.user.findUniqueOrThrow({ where: { email: "pro@test.test" } });
    const rows = await logs();
    expect(rows.map((l) => l.action)).toEqual(["ACCESS_GRANTED", "ACCESS_PASSWORD", "ACCESS_REVOKED"]);
    expect(rows.every((l) => l.entityId === pro.id && l.actorId === me.id)).toBe(true);
    expect(JSON.stringify(rows)).not.toMatch(/clave-|pro@test/);
  });

  it("borrados: sin datos del paciente ni el motivo del bloqueo", async () => {
    const entry = await prisma.waitlistEntry.create({
      data: { name: "Lucía", email: "lucia@test.test", serviceId: ids.serviceId, notes: "dolor lumbar" },
    });
    const off = await prisma.timeOff.create({
      data: { professionalId: ids.professionalId, start: new Date(), end: new Date(), reason: "licencia médica" },
    });
    await deleteWaitlistEntry(form({ id: entry.id }));
    await deleteTimeOff(form({ id: off.id }));
    const rows = await logs();
    expect(rows.map((l) => [l.action, l.entity])).toEqual([
      ["DELETED", "WaitlistEntry"],
      ["DELETED", "TimeOff"],
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/Lucía|lucia|lumbar|licencia/);
  });
});
