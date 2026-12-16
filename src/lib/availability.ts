import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { clinicConfig } from "@/config/clinic";
import { prisma } from "@/lib/db";
import { ACTIVE_STATUSES } from "@/lib/constants";
import { getClinicSettings } from "@/lib/settings";
import {
  addDays,
  addMinutes,
  minutesToTime,
  timeToMinutes,
  toDateKey,
  todayKey,
  weekdayOf,
  zonedDate,
} from "@/lib/time";

/**
 * ─── Reglas de disponibilidad y cupos ───────────────────────────
 *
 * Un turno candidato para (profesional P, servicio S, día D) se genera así:
 *
 * 1. Por cada franja semanal de P cuyo día coincide con D, se recorren
 *    horarios de inicio cada `slotMinutes`. El turno dura `S.durationMin`
 *    y debe terminar dentro de la franja.
 * 2. Se descarta si empieza antes de "ahora + minLeadHours" o después de
 *    la ventana de reserva (windowDays).
 * 3. Se descarta si se superpone con un bloqueo (TimeOff) de P.
 * 4. Cupos: los turnos activos de P con el MISMO servicio y el MISMO
 *    horario de inicio comparten el bloque → cupos libres =
 *    S.capacity − ocupados. Si llega a 0, el turno no se ofrece.
 * 5. Cualquier otro turno activo de P que se superponga (otro servicio u
 *    otro horario) bloquea el turno: el profesional ya está ocupado.
 * 6. Límite del local (ClinicSettings.maxConcurrentPatients, 0 = sin límite):
 *    se calcula el pico de pacientes presentes en el consultorio durante el
 *    turno, sumando TODOS los profesionales. Cupos libres =
 *    mín(cupo del servicio, límite del local − pico). Si llega a 0, el turno
 *    no se ofrece ("no hay más turnos").
 *
 * Al confirmar una reserva se repite el cálculo dentro de una transacción
 * para evitar sobreventa de cupos.
 */

type Db = PrismaClient | Prisma.TransactionClient;

export type Slot = {
  start: Date;
  end: Date;
  time: string; // "HH:MM" local
  capacity: number;
  remaining: number;
};

export type SlotQuery = {
  professionalId: string;
  serviceId: string;
  fromKey: string;
  days: number;
  /** Turno a ignorar en el cálculo (al reprogramar, el turno original). */
  excludeAppointmentId?: string;
  /** Saltea minLeadHours y windowDays (para el consultorio). Cupos y bloqueos se revisan igual. */
  ignoreBookingWindow?: boolean;
  db?: Db;
  now?: Date;
};

export async function getSlotsByDay(q: SlotQuery): Promise<Map<string, Slot[]>> {
  const db = q.db ?? prisma;
  const now = q.now ?? new Date();
  const result = new Map<string, Slot[]>();

  const [service, rules] = await Promise.all([
    db.service.findUnique({ where: { id: q.serviceId } }),
    db.availabilityRule.findMany({ where: { professionalId: q.professionalId } }),
  ]);
  if (!service || !service.active || rules.length === 0) return result;

  const rangeStart = zonedDate(q.fromKey, "00:00");
  const rangeEnd = zonedDate(addDays(q.fromKey, q.days), "00:00");

  const [timeOff, appointments, clinicWide, settings] = await Promise.all([
    db.timeOff.findMany({
      where: { professionalId: q.professionalId, start: { lt: rangeEnd }, end: { gt: rangeStart } },
    }),
    db.appointment.findMany({
      where: {
        professionalId: q.professionalId,
        status: { in: ACTIVE_STATUSES },
        start: { lt: rangeEnd },
        end: { gt: rangeStart },
        ...(q.excludeAppointmentId ? { id: { not: q.excludeAppointmentId } } : {}),
      },
      select: { start: true, end: true, serviceId: true },
    }),
    // Todos los turnos activos del consultorio, para el límite del local.
    db.appointment.findMany({
      where: {
        status: { in: ACTIVE_STATUSES },
        start: { lt: rangeEnd },
        end: { gt: rangeStart },
        ...(q.excludeAppointmentId ? { id: { not: q.excludeAppointmentId } } : {}),
      },
      select: { start: true, end: true },
    }),
    getClinicSettings(db),
  ]);
  const localLimit = settings.maxConcurrentPatients;

  const earliest = q.ignoreBookingWindow ? now : addMinutes(now, clinicConfig.booking.minLeadHours * 60);
  const latest = q.ignoreBookingWindow
    ? rangeEnd
    : zonedDate(addDays(toDateKey(now), clinicConfig.booking.windowDays + 1), "00:00");

  for (let i = 0; i < q.days; i++) {
    const dateKey = addDays(q.fromKey, i);
    const weekday = weekdayOf(dateKey);
    const daySlots = new Map<string, Slot>();

    for (const rule of rules.filter((r) => r.weekday === weekday)) {
      const ruleEnd = timeToMinutes(rule.endTime);
      const step = Math.max(5, rule.slotMinutes);
      for (let m = timeToMinutes(rule.startTime); m + service.durationMin <= ruleEnd; m += step) {
        const time = minutesToTime(m);
        if (daySlots.has(time)) continue;
        const start = zonedDate(dateKey, time);
        const end = addMinutes(start, service.durationMin);

        if (start < earliest || start >= latest) continue;
        if (timeOff.some((t) => t.start < end && t.end > start)) continue;

        let sameBlock = 0;
        let blocked = false;
        for (const a of appointments) {
          if (!(a.start < end && a.end > start)) continue;
          if (a.serviceId === service.id && a.start.getTime() === start.getTime()) sameBlock++;
          else blocked = true;
        }
        if (blocked) continue;
        let remaining = service.capacity - sameBlock;
        if (localLimit > 0) {
          remaining = Math.min(remaining, localLimit - peakOccupancy(clinicWide, start, end));
        }
        if (remaining <= 0) continue;

        daySlots.set(time, { start, end, time, capacity: service.capacity, remaining });
      }
    }

    const sorted = [...daySlots.values()].sort((a, b) => a.start.getTime() - b.start.getTime());
    if (sorted.length) result.set(dateKey, sorted);
  }
  return result;
}

/**
 * Máximo de pacientes presentes al mismo tiempo dentro de [start, end).
 * La ocupación solo cambia cuando empieza un turno, así que alcanza con
 * medir en el inicio del intervalo y en cada inicio de turno dentro de él.
 */
export function peakOccupancy(intervals: { start: Date; end: Date }[], start: Date, end: Date) {
  const relevant = intervals.filter((i) => i.start < end && i.end > start);
  const points = [start, ...relevant.map((i) => i.start).filter((t) => t > start)];
  let peak = 0;
  for (const t of points) {
    const count = relevant.filter((i) => i.start <= t && i.end > t).length;
    if (count > peak) peak = count;
  }
  return peak;
}

export async function getSlotsForDay(q: Omit<SlotQuery, "fromKey" | "days"> & { dateKey: string }): Promise<Slot[]> {
  const map = await getSlotsByDay({ ...q, fromKey: q.dateKey, days: 1 });
  return map.get(q.dateKey) ?? [];
}

/** Primer turno libre dentro de la ventana de reserva. */
export async function getNextAvailable(professionalId: string, serviceId: string) {
  const map = await getSlotsByDay({
    professionalId,
    serviceId,
    fromKey: todayKey(),
    days: clinicConfig.booking.windowDays + 1,
  });
  const first = [...map.entries()][0];
  return first ? { dateKey: first[0], slot: first[1][0] } : null;
}
