import type { AppointmentStatus, Prisma } from "@/generated/prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getSlotsByDay, peakOccupancy } from "@/lib/availability";
import { canPatientChange } from "@/lib/booking";
import { prisma } from "@/lib/db";
import { addDays, zonedDate } from "@/lib/time";
import { resetDb } from "./helpers";

// Política fija: los tests no dependen de lo que cada consultorio configure.
vi.mock("@/config/clinic", async (orig) => {
  const { clinicConfig: c } = await orig<typeof import("@/config/clinic")>();
  return { clinicConfig: { ...c, booking: { ...c.booking, minLeadHours: 2, windowDays: 30, cancellationHours: 24 } } };
});

const MONDAY = "2026-03-09";
const at = (time: string, day = MONDAY) => zonedDate(day, time);

describe("peakOccupancy", () => {
  const i = (from: string, to: string) => ({ start: at(from), end: at(to) });

  it("sin turnos, o solo contiguos, da 0", () => {
    expect(peakOccupancy([], at("10:00"), at("11:00"))).toBe(0);
    expect(peakOccupancy([i("09:00", "10:00"), i("11:00", "12:00")], at("10:00"), at("11:00"))).toBe(0);
  });

  it("cuenta el pico y no el total: dos turnos seguidos no se suman", () => {
    expect(peakOccupancy([i("10:00", "10:30"), i("10:30", "11:00")], at("10:00"), at("11:00"))).toBe(1);
    expect(peakOccupancy([i("10:00", "10:40"), i("10:30", "11:00")], at("10:00"), at("11:00"))).toBe(2);
  });

  it("incluye lo que empezó antes y sigue en curso", () => {
    expect(peakOccupancy([i("09:00", "12:00"), i("10:45", "11:30")], at("10:00"), at("11:00"))).toBe(2);
  });

  it("no cuenta un pico que ocurre fuera del intervalo", () => {
    expect(peakOccupancy([i("09:00", "10:30"), i("09:00", "10:00")], at("10:00"), at("11:00"))).toBe(1);
  });
});

describe("canPatientChange (24 h de anticipación)", () => {
  const now = at("10:00");
  const hours = (h: number) => new Date(now.getTime() + h * 3_600_000);

  it("hasta 24 h antes, inclusive", () => {
    expect(canPatientChange({ start: hours(24), status: "CONFIRMED" }, now)).toBe(true);
    expect(canPatientChange({ start: new Date(hours(24).getTime() - 1), status: "CONFIRMED" }, now)).toBe(false);
    expect(canPatientChange({ start: hours(-1), status: "CONFIRMED" }, now)).toBe(false);
  });

  it.each<[AppointmentStatus, boolean]>([
    ["PENDING", true],
    ["CONFIRMED", true],
    ["COMPLETED", false],
    ["CANCELLED", false],
    ["NO_SHOW", false],
  ])("%s: %s", (status, expected) => expect(canPatientChange({ start: hours(72), status }, now)).toBe(expected));
});

describe("getSlotsByDay", () => {
  let professionalId: string;
  let otherProId: string;
  let serviceId: string;
  let groupId: string;
  let patientId: string;

  // El viernes anterior, para que la anticipación mínima no influya.
  const before = at("10:00", addDays(MONDAY, -3));
  const slots = async (
    o: { service?: string; from?: string; days?: number; now?: Date; exclude?: string; staff?: boolean } = {},
  ) =>
    getSlotsByDay({
      professionalId,
      serviceId: o.service ?? serviceId,
      fromKey: o.from ?? MONDAY,
      days: o.days ?? 1,
      now: o.now ?? before,
      excludeAppointmentId: o.exclude,
      ignoreBookingWindow: o.staff,
    });
  const times = async (o?: Parameters<typeof slots>[0]) =>
    ((await slots(o)).get(o?.from ?? MONDAY) ?? []).map((s) => s.time);
  const book = (from: string, to: string, data: Partial<Prisma.AppointmentUncheckedCreateInput> = {}) =>
    prisma.appointment.create({
      data: { patientId, professionalId, serviceId, start: at(from), end: at(to), ...data },
    });
  const localLimit = (max: number) =>
    prisma.clinicSettings.upsert({
      where: { id: 1 },
      update: { maxConcurrentPatients: max },
      create: { id: 1, maxConcurrentPatients: max },
    });

  beforeEach(async () => {
    await resetDb();
    await localLimit(0);
    patientId = (await prisma.user.create({ data: { name: "Lucía", email: "lucia@test.test" } })).id;
    const service = { category: "Kinesiología", description: "x", durationMin: 60 };
    serviceId = (await prisma.service.create({ data: { ...service, name: "Kine", slug: "kine" } })).id;
    groupId = (await prisma.service.create({ data: { ...service, name: "Grupo", slug: "grupo", capacity: 3 } })).id;
    const pro = { title: "t", license: "l", specialty: "s", bio: "b" };
    professionalId = (
      await prisma.professional.create({
        data: { ...pro, name: "Pro", availability: { create: { weekday: 1, startTime: "09:00", endTime: "12:30" } } },
      })
    ).id;
    otherProId = (await prisma.professional.create({ data: { ...pro, name: "Otro" } })).id;
  });
  afterAll(() => localLimit(0));

  it("el consultorio saltea la anticipación y la ventana, pero no ve horarios que ya empezaron", async () => {
    const now = at("09:30");
    expect(await times({ now })).toEqual([]);
    expect(await times({ now, staff: true })).toEqual(["10:00", "11:00"]);
    const far = addDays(MONDAY, 70);
    expect(await times({ from: far })).toEqual([]);
    expect(await times({ from: far, staff: true })).toEqual(["09:00", "10:00", "11:00"]);
  });

  it("franja: el turno tiene que terminar adentro, y solo el día que atiende", async () => {
    const week = await slots({ days: 7 });
    expect([...week.keys()]).toEqual([MONDAY]);
    expect(week.get(MONDAY)!.map((s) => s.time)).toEqual(["09:00", "10:00", "11:00"]);
    expect(week.get(MONDAY)![0]).toMatchObject({ start: at("09:00"), end: at("10:00"), capacity: 1, remaining: 1 });
  });

  it("franjas múltiples: se ordenan y no se repiten horarios", async () => {
    await prisma.availabilityRule.createMany({
      data: [
        { professionalId, weekday: 1, startTime: "07:00", endTime: "08:00" },
        { professionalId, weekday: 1, startTime: "11:00", endTime: "13:00", slotMinutes: 30 },
      ],
    });
    expect(await times()).toEqual(["07:00", "09:00", "10:00", "11:00", "11:30", "12:00"]);
  });

  it("servicio inactivo: no hay turnos", async () => {
    await prisma.service.update({ where: { id: serviceId }, data: { active: false } });
    expect((await slots()).size).toBe(0);
  });

  it("anticipación mínima: 2 h, inclusive", async () => {
    expect(await times({ now: at("08:00") })).toEqual(["10:00", "11:00"]);
    expect(await times({ now: at("08:01") })).toEqual(["11:00"]);
  });

  it("ventana: el día 30 entra y el 31 no, contados en la hora del consultorio", async () => {
    const day30 = addDays(MONDAY, -30);
    expect(await times({ now: at("12:00", day30) })).toHaveLength(3);
    expect(await times({ now: at("12:00", addDays(day30, -1)) })).toEqual([]);
    // 23:30 en Argentina: en UTC ya es el día siguiente, y la ventana no se tiene que correr.
    expect(await times({ now: at("23:30", addDays(day30, -1)) })).toEqual([]);
  });

  it("bloqueos: saca lo que se superpone, no lo contiguo, y no afecta a otros profesionales", async () => {
    await prisma.timeOff.create({ data: { professionalId, start: at("10:30"), end: at("11:00"), reason: "Pausa" } });
    await prisma.timeOff.create({
      data: { professionalId: otherProId, start: at("00:00"), end: at("23:00"), reason: "x" },
    });
    expect(await times()).toEqual(["09:00", "11:00"]);
  });

  it("cupos compartidos: mismo servicio y mismo inicio restan lugares hasta completarse", async () => {
    await book("10:00", "11:00", { serviceId: groupId });
    await book("10:00", "11:00", { serviceId: groupId });
    const day = (await slots({ service: groupId })).get(MONDAY)!;
    expect(day.map((s) => [s.time, s.remaining])).toEqual([
      ["09:00", 3],
      ["10:00", 1],
      ["11:00", 3],
    ]);
    await book("10:00", "11:00", { serviceId: groupId });
    expect(await times({ service: groupId })).toEqual(["09:00", "11:00"]);
  });

  it("profesional ocupado: otro servicio, u otro inicio del mismo, bloquean lo que pisan", async () => {
    await book("09:30", "10:30", { serviceId: groupId });
    expect(await times({ service: groupId })).toEqual(["11:00"]);
    expect(await times()).toEqual(["11:00"]);
  });

  it("cancelados y ausentes liberan el horario; al reprogramar se ignora el turno original", async () => {
    await book("09:00", "10:00", { status: "CANCELLED" });
    await book("10:00", "11:00", { status: "NO_SHOW" });
    const a = await book("11:00", "12:00");
    expect(await times()).toEqual(["09:00", "10:00"]);
    expect(await times({ exclude: a.id })).toEqual(["09:00", "10:00", "11:00"]);
  });

  it("límite del local: cuenta a todos los profesionales y puede ser menor que el cupo", async () => {
    await localLimit(2);
    await book("10:00", "11:00", { professionalId: otherProId });
    const day = (await slots({ service: groupId })).get(MONDAY)!;
    expect(day.map((s) => [s.time, s.remaining])).toEqual([
      ["09:00", 2],
      ["10:00", 1],
      ["11:00", 2],
    ]);
    await book("10:30", "11:30", { professionalId: otherProId });
    expect(await times({ service: groupId })).toEqual(["09:00", "11:00"]);
  });
});
