import "server-only";
import { setTimeout as sleep } from "node:timers/promises";
import { Prisma, type AppointmentModality, type AppointmentStatus } from "@prisma/client";
import { clinicConfig } from "@/config/clinic";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { getSlotsForDay } from "@/lib/availability";
import { ACTIVE_STATUSES } from "@/lib/constants";
import { addMinutes, toDateKey, toTimeKey } from "@/lib/time";

export class BookingError extends Error {}

type CreateInput = {
  patientId: string;
  professionalId: string;
  serviceId: string;
  start: Date;
  modality: AppointmentModality;
  coverage?: string | null;
  notes?: string | null;
  /** Si se reprograma: turno original que se cancela en la misma transacción. */
  replaceAppointmentId?: string;
  /** Quién reprograma, para la auditoría. Por defecto, el paciente. */
  actorId?: string;
};

const MAX_RETRIES = 3;

/**
 * Repite la transacción si Postgres la aborta por un conflicto con otra
 * simultánea (P2034). La espera crece en cada intento y es aleatoria, para
 * que dos reservas que chocaron no vuelvan a chocar.
 */
export async function withConflictRetry<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2034")) throw e;
      if (attempt >= MAX_RETRIES) {
        throw new BookingError("Ese horario se está reservando en este momento, probá de nuevo.");
      }
      const base = 50 * 2 ** attempt; // 50, 100 y 200 ms
      await sleep(base + Math.random() * base);
    }
  }
}

/**
 * Crea un turno revalidando disponibilidad y cupos dentro de una
 * transacción serializable (evita sobreventa si dos personas reservan
 * el último cupo al mismo tiempo).
 */
export async function createAppointment(input: CreateInput) {
  return withConflictRetry(() => createAppointmentOnce(input));
}

function createAppointmentOnce(input: CreateInput) {
  return prisma.$transaction(
    async (tx) => {
      const link = await tx.professionalService.findUnique({
        where: { professionalId_serviceId: { professionalId: input.professionalId, serviceId: input.serviceId } },
        include: { professional: true, service: true },
      });
      if (!link || !link.professional.active || !link.service.active) {
        throw new BookingError("El profesional no atiende este servicio.");
      }
      const { service } = link;
      if (input.modality === "ONLINE" && service.modality === "IN_PERSON") {
        throw new BookingError("Este servicio es solo presencial.");
      }
      if (input.modality === "IN_PERSON" && service.modality === "ONLINE") {
        throw new BookingError("Este servicio es solo online.");
      }

      const slots = await getSlotsForDay({
        professionalId: input.professionalId,
        serviceId: input.serviceId,
        dateKey: toDateKey(input.start),
        excludeAppointmentId: input.replaceAppointmentId,
        db: tx,
      });
      const slot = slots.find((s) => s.time === toTimeKey(input.start));
      if (!slot) {
        throw new BookingError("Ese horario ya no está disponible. Elegí otro, por favor.");
      }

      const end = addMinutes(slot.start, service.durationMin);
      const overlapping = await tx.appointment.findFirst({
        where: {
          patientId: input.patientId,
          status: { in: ACTIVE_STATUSES },
          start: { lt: end },
          end: { gt: slot.start },
          ...(input.replaceAppointmentId ? { id: { not: input.replaceAppointmentId } } : {}),
        },
      });
      if (overlapping) throw new BookingError("Ya tenés otro turno en ese horario.");

      const actorId = input.actorId ?? input.patientId;
      const by = actorId === input.patientId ? "el paciente" : "el consultorio";
      const previous = input.replaceAppointmentId
        ? await tx.appointment.update({
            where: { id: input.replaceAppointmentId },
            data: { status: "CANCELLED", cancelledAt: new Date(), notes: `Reprogramado por ${by}` },
          })
        : null;

      const created = await tx.appointment.create({
        data: {
          patientId: input.patientId,
          professionalId: input.professionalId,
          serviceId: input.serviceId,
          start: slot.start,
          end,
          modality: input.modality,
          coverage: input.coverage || null,
          notes: input.notes || null,
          status: clinicConfig.booking.autoConfirm ? "CONFIRMED" : "PENDING",
        },
      });
      if (previous) {
        await audit(tx, {
          actorId,
          action: "APPOINTMENT_RESCHEDULED",
          entity: "Appointment",
          entityId: created.id,
          data: { previousId: previous.id, from: previous.start.toISOString(), to: created.start.toISOString() },
        });
      }
      return created;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

/** ¿Puede el paciente cancelar/reprogramar según la política? */
export function canPatientChange(a: { start: Date; status: AppointmentStatus }, now = new Date()) {
  if (!["PENDING", "CONFIRMED"].includes(a.status)) return false;
  const limit = a.start.getTime() - clinicConfig.booking.cancellationHours * 3_600_000;
  return now.getTime() <= limit;
}
