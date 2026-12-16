import "server-only";
import { setTimeout as sleep } from "node:timers/promises";
import { Prisma, type AppointmentModality, type AppointmentStatus } from "@/generated/prisma/client";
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
 * Prisma 7 da P2034 si el conflicto aparece en una consulta, pero si Postgres lo detecta
 * recién al confirmar (COMMIT) deja pasar el error del adaptador sin traducir.
 */
function isWriteConflict(e: unknown) {
  if (e instanceof Prisma.PrismaClientKnownRequestError) return e.code === "P2034";
  return e instanceof Error && (e.cause as { kind?: string } | undefined)?.kind === "TransactionWriteConflict";
}

/**
 * Repite la transacción si Postgres la aborta por un conflicto con otra
 * simultánea. La espera crece en cada intento y es aleatoria, para
 * que dos reservas que chocaron no vuelvan a chocar.
 */
export async function withConflictRetry<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (e) {
      if (!isWriteConflict(e)) throw e;
      if (attempt >= MAX_RETRIES) {
        throw new BookingError("Ese horario se está reservando en este momento, probá de nuevo.");
      }
      const base = 50 * 2 ** attempt; // 50, 100 y 200 ms
      await sleep(base + Math.random() * base);
    }
  }
}

/** Falla si el profesional o el servicio están inactivos, o si ya no lo atiende. */
async function requireActiveLink(tx: Prisma.TransactionClient, professionalId: string, serviceId: string) {
  const link = await tx.professionalService.findUnique({
    where: { professionalId_serviceId: { professionalId, serviceId } },
    include: { professional: true, service: true },
  });
  if (!link || !link.professional.active || !link.service.active) {
    throw new BookingError("El profesional no atiende este servicio.");
  }
  return link;
}

/** Otro turno activo del paciente que se superpone con [start, end). */
function findPatientOverlap(
  tx: Prisma.TransactionClient,
  o: { patientId: string; start: Date; end: Date; excludeId?: string },
) {
  return tx.appointment.findFirst({
    where: {
      patientId: o.patientId,
      status: { in: ACTIVE_STATUSES },
      start: { lt: o.end },
      end: { gt: o.start },
      ...(o.excludeId ? { id: { not: o.excludeId } } : {}),
    },
  });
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
      const { service } = await requireActiveLink(tx, input.professionalId, input.serviceId);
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
      const overlapping = await findPatientOverlap(tx, {
        patientId: input.patientId,
        start: slot.start,
        end,
        excludeId: input.replaceAppointmentId,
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

type ReopenInput = { id: string; status: AppointmentStatus; actorId: string };

/**
 * Saca un turno de CANCELLED, COMPLETED o NO_SHOW. Si todavía no pasó vuelve a ocupar
 * un lugar, así que se revalida como una reserva nueva, en una transacción serializable.
 * Si ya pasó, es solo una corrección del registro.
 * Devuelve null si el turno ya estaba en ese estado.
 */
export async function reopenAppointment(input: ReopenInput) {
  return withConflictRetry(() => reopenAppointmentOnce(input));
}

function reopenAppointmentOnce({ id, status, actorId }: ReopenInput) {
  return prisma.$transaction(
    async (tx) => {
      const appt = await tx.appointment.findUniqueOrThrow({
        where: { id },
        include: { patient: { select: { deletedAt: true } } },
      });
      if (appt.status === status) return null;

      let { end } = appt;
      if (appt.start <= new Date()) {
        if (appt.status === "CANCELLED") {
          throw new BookingError("Este turno estaba cancelado y ya pasó: no se puede reabrir.");
        }
      } else {
        if (appt.patient.deletedAt) {
          throw new BookingError("El paciente eliminó su cuenta: el turno no se puede reabrir.");
        }
        await requireActiveLink(tx, appt.professionalId, appt.serviceId);
        const slots = await getSlotsForDay({
          professionalId: appt.professionalId,
          serviceId: appt.serviceId,
          dateKey: toDateKey(appt.start),
          excludeAppointmentId: id,
          ignoreBookingWindow: true,
          db: tx,
        });
        const slot = slots.find((s) => s.start.getTime() === appt.start.getTime());
        if (!slot) throw new BookingError("Ese horario ya no tiene lugar. Reprogramá el turno a otro horario.");
        end = slot.end; // la duración del servicio pudo cambiar: se guarda la que se validó
        if (await findPatientOverlap(tx, { patientId: appt.patientId, start: slot.start, end, excludeId: id })) {
          throw new BookingError("El paciente ya tiene otro turno en ese horario.");
        }
      }

      const updated = await tx.appointment.update({ where: { id }, data: { status, end, cancelledAt: null } });
      await audit(tx, {
        actorId,
        action: "APPOINTMENT_STATUS",
        entity: "Appointment",
        entityId: id,
        data: { from: appt.status, to: status },
      });
      return updated;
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
