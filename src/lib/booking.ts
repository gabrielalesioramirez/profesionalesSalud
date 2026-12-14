import "server-only";
import { Prisma } from "@prisma/client";
import { clinicConfig } from "@/config/clinic";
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
  modality: "IN_PERSON" | "ONLINE";
  coverage?: string | null;
  notes?: string | null;
  /** Si se reprograma: turno original que se cancela en la misma transacción. */
  replaceAppointmentId?: string;
};

/**
 * Crea un turno revalidando disponibilidad y cupos dentro de una
 * transacción serializable (evita sobreventa si dos personas reservan
 * el último cupo al mismo tiempo).
 */
export async function createAppointment(input: CreateInput) {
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

      if (input.replaceAppointmentId) {
        await tx.appointment.update({
          where: { id: input.replaceAppointmentId },
          data: { status: "CANCELLED", cancelledAt: new Date(), notes: "Reprogramado por el paciente" },
        });
      }

      return tx.appointment.create({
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
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

/** ¿Puede el paciente cancelar/reprogramar según la política? */
export function canPatientChange(a: { start: Date; status: string }, now = new Date()) {
  if (!["PENDING", "CONFIRMED"].includes(a.status)) return false;
  const limit = a.start.getTime() - clinicConfig.booking.cancellationHours * 3_600_000;
  return now.getTime() <= limit;
}
