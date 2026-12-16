import type { AppointmentStatus, Prisma } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clinicConfig } from "@/config/clinic";
import { prisma } from "@/lib/db";
import { addDays, todayKey, weekdayOf, zonedDate } from "@/lib/time";
import { form, mockNext, resetDb } from "./helpers";

mockNext();
const pending = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", () => ({ after: (fn: () => unknown) => pending.push(fn) }));
vi.mock("@/auth", () => ({ auth: async () => null }));
const me = vi.hoisted(() => ({ id: "" }));
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  requireAdmin: async () => ({ id: me.id, role: "ADMIN" }),
}));

const { setAppointmentStatus, staffReschedule } = await import("@/actions/admin/appointments");
const { createAppointment } = await import("@/lib/booking");

const dateKey = addDays(todayKey(), 7);
const at = (time: string, day = dateKey) => zonedDate(day, time);
const NO_ROOM = "Ese horario ya no tiene lugar. Reprogramá el turno a otro horario.";

let proId: string;
let otherProId: string;
let serviceId: string;
let ana: string;
let beto: string;

const appointment = (data: Partial<Prisma.AppointmentUncheckedCreateInput> = {}) =>
  prisma.appointment.create({
    data: {
      patientId: ana,
      professionalId: proId,
      serviceId,
      start: at("10:00"),
      end: at("11:00"),
      status: "CANCELLED",
      cancelledAt: new Date(),
      ...data,
    },
  });
const past = (status: AppointmentStatus) =>
  appointment({ start: at("10:00", addDays(dateKey, -14)), end: at("11:00", addDays(dateKey, -14)), status });
const setStatus = (id: string, status: AppointmentStatus = "CONFIRMED") =>
  setAppointmentStatus(null, form({ id, status }));
const statusOf = async (id: string) => (await prisma.appointment.findUniqueOrThrow({ where: { id } })).status;
const localLimit = (max: number) =>
  prisma.clinicSettings.upsert({
    where: { id: 1 },
    update: { maxConcurrentPatients: max },
    create: { id: 1, maxConcurrentPatients: max },
  });

/** No se reabrió: queda el mensaje, el estado de antes, y ni auditoría ni aviso al paciente. */
async function expectRejected(id: string, message: string, status: AppointmentStatus = "CANCELLED") {
  expect(await setStatus(id)).toEqual({ ok: false, message });
  expect(await statusOf(id)).toBe(status);
  expect(await prisma.auditLog.count()).toBe(0);
  expect(pending).toHaveLength(0);
}

beforeEach(async () => {
  await resetDb();
  await localLimit(0);
  pending.length = 0;
  const user = async (name: string) =>
    (await prisma.user.create({ data: { name, email: `${name.toLowerCase()}@test.test` } })).id;
  [me.id, ana, beto] = [await user("Recepcion"), await user("Ana"), await user("Beto")];
  serviceId = (
    await prisma.service.create({
      data: { name: "Kine", slug: "kine", category: "Kinesiología", description: "x", durationMin: 60 },
    })
  ).id;
  const professional = async (name: string) =>
    (
      await prisma.professional.create({
        data: {
          name,
          title: "t",
          license: "l",
          specialty: "s",
          bio: "b",
          services: { create: { serviceId } },
          availability: {
            create: { weekday: weekdayOf(dateKey), startTime: "08:00", endTime: "20:00", slotMinutes: 60 },
          },
        },
      })
    ).id;
  [proId, otherProId] = [await professional("Pro"), await professional("Otro")];
});
afterAll(() => localLimit(0));

describe("reabrir un turno futuro", () => {
  it("con lugar: queda confirmado, auditado y se avisa una sola vez", async () => {
    const a = await appointment();
    expect(await setStatus(a.id)).toEqual({ ok: true });
    expect(await prisma.appointment.findUnique({ where: { id: a.id } })).toMatchObject({
      status: "CONFIRMED",
      cancelledAt: null,
    });
    await setStatus(a.id);
    expect(await prisma.auditLog.findMany()).toMatchObject([
      { actorId: me.id, action: "APPOINTMENT_STATUS", entityId: a.id, data: { from: "CANCELLED", to: "CONFIRMED" } },
    ]);
    expect(pending).toHaveLength(1);
  });

  it.each<AppointmentStatus>(["CANCELLED", "NO_SHOW"])("%s: si otro tomó el lugar, no se reabre", async (status) => {
    const a = await appointment({ status });
    await appointment({ patientId: beto, status: "CONFIRMED" });
    await expectRejected(a.id, NO_ROOM, status);
  });

  it("servicio grupal: se puede mientras quede un cupo", async () => {
    await prisma.service.update({ where: { id: serviceId }, data: { capacity: 2 } });
    const [a, b] = [await appointment(), await appointment()];
    await appointment({ patientId: beto, status: "CONFIRMED" });
    await prisma.appointment.update({ where: { id: b.id }, data: { patientId: me.id } });
    expect(await setStatus(a.id)).toEqual({ ok: true });
    expect(await setStatus(b.id)).toEqual({ ok: false, message: NO_ROOM });
  });

  it("no pasa por alto un bloqueo, el límite del local ni un cambio de franjas", async () => {
    const a = await appointment();
    const off = await prisma.timeOff.create({
      data: { professionalId: proId, start: at("10:30"), end: at("12:00"), reason: "x" },
    });
    await expectRejected(a.id, NO_ROOM);
    await prisma.timeOff.delete({ where: { id: off.id } });

    await localLimit(1);
    const other = await appointment({ patientId: beto, professionalId: otherProId, status: "CONFIRMED" });
    await expectRejected(a.id, NO_ROOM);
    await prisma.appointment.delete({ where: { id: other.id } });

    await prisma.availabilityRule.updateMany({ where: { professionalId: proId }, data: { startTime: "11:00" } });
    await expectRejected(a.id, NO_ROOM);
  });

  it("ni si el profesional está inactivo o el paciente ya tiene otro turno a esa hora", async () => {
    const a = await appointment();
    await prisma.professional.update({ where: { id: proId }, data: { active: false } });
    await expectRejected(a.id, "El profesional no atiende este servicio.");
    await prisma.professional.update({ where: { id: proId }, data: { active: true } });

    await appointment({ professionalId: otherProId, start: at("10:30"), end: at("11:30"), status: "CONFIRMED" });
    await expectRejected(a.id, "El paciente ya tiene otro turno en ese horario.");
  });

  it("el consultorio puede saltear la ventana de reserva", async () => {
    const weeks = Math.ceil(clinicConfig.booking.windowDays / 7) + 1;
    const far = addDays(dateKey, weeks * 7);
    const a = await appointment({ start: at("10:00", far), end: at("11:00", far) });
    expect(await setStatus(a.id)).toEqual({ ok: true });
  });

  it("si cambió la duración del servicio, guarda la que se revisó", async () => {
    const a = await appointment({ end: at("10:30") });
    expect(await setStatus(a.id)).toEqual({ ok: true });
    expect(await prisma.appointment.findUnique({ where: { id: a.id } })).toMatchObject({ end: at("11:00") });
  });

  it("con la cuenta del paciente eliminada no se reabre ni se reprograma", async () => {
    const a = await appointment();
    await prisma.user.update({ where: { id: ana }, data: { deletedAt: new Date() } });
    await expectRejected(a.id, "El paciente eliminó su cuenta: el turno no se puede reabrir.");
    expect(await staffReschedule(null, form({ id: a.id, date: dateKey, time: "12:00" }))).toMatchObject({ ok: false });
    expect(await prisma.appointment.count()).toBe(1);
  });

  it("si no hay lugar, se puede reprogramar el turno cancelado", async () => {
    const a = await appointment();
    await appointment({ patientId: beto, status: "CONFIRMED" });
    expect(await staffReschedule(null, form({ id: a.id, date: dateKey, time: "12:00" }))).toMatchObject({ ok: true });
  });
});

describe("corregir un turno que ya pasó", () => {
  it("asistió, ausente y confirmado se intercambian sin revisar el cupo", async () => {
    const a = await past("COMPLETED");
    await appointment({ patientId: beto, start: a.start, end: a.end, status: "COMPLETED" });
    for (const status of ["NO_SHOW", "CONFIRMED", "COMPLETED", "CONFIRMED"] as const) {
      expect(await setStatus(a.id, status)).toEqual({ ok: true });
      expect(await statusOf(a.id)).toBe(status);
    }
  });

  it("si estaba cancelado no se reabre, tampoco pasando por otro estado", async () => {
    const a = await past("CANCELLED");
    for (const status of ["CONFIRMED", "COMPLETED", "NO_SHOW"] as const) {
      expect((await setStatus(a.id, status))?.message).toMatch(/cancelado y ya pasó/);
    }
    expect(await statusOf(a.id)).toBe("CANCELLED");
  });
});

describe("cambios simultáneos", () => {
  it("un paciente toma el último cupo mientras el staff reabre: solo una de las dos sale bien", async () => {
    for (let i = 0; i < 5; i++) {
      await prisma.appointment.deleteMany();
      const a = await appointment();
      // Abre las conexiones antes, para que las dos transacciones empiecen a la vez.
      await Promise.all([1, 2].map(() => prisma.$queryRaw`SELECT 1 FROM pg_sleep(0.1)`));
      const [reopened, booked] = await Promise.allSettled([
        setStatus(a.id),
        createAppointment({
          patientId: beto,
          professionalId: proId,
          serviceId,
          start: at("10:00"),
          modality: "IN_PERSON",
        }),
      ]);
      const ok = [reopened.status === "fulfilled" && reopened.value?.ok === true, booked.status === "fulfilled"];
      expect(ok.filter(Boolean)).toHaveLength(1);
      expect(reopened.status).toBe("fulfilled"); // el choque se informa, no explota
      expect(await prisma.appointment.count({ where: { status: "CONFIRMED" } })).toBe(1);
    }
  });

  it("confirmar un pendiente no pisa la cancelación que el paciente hizo recién", async () => {
    const a = await appointment({ status: "PENDING", cancelledAt: null });
    const original = prisma.$transaction.bind(prisma);
    const spy = vi.spyOn(prisma, "$transaction").mockImplementationOnce((async (ops: never) => {
      // La cancelación entra entre la lectura del estado y la escritura.
      await prisma.$executeRaw`UPDATE "Appointment" SET status = 'CANCELLED' WHERE id = ${a.id}`;
      return original(ops);
    }) as never);
    expect(await setStatus(a.id)).toMatchObject({ ok: false, message: expect.stringMatching(/cambió recién/) });
    spy.mockRestore();
    expect(await statusOf(a.id)).toBe("CANCELLED");
    expect(await prisma.auditLog.count()).toBe(0);
  });
});
