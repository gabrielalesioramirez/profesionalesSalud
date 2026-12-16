"use server";

import { Prisma } from "@/generated/prisma/client";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { textField } from "@/lib/form";
import { requireAdmin } from "@/lib/session";
import { APPOINTMENT_STATUSES } from "@/lib/constants";
import { BookingError, createAppointment, reopenAppointment } from "@/lib/booking";
import { logError } from "@/lib/log";
import { notify } from "@/lib/notifications";
import { isDateKey, isTimeKey, zonedDate } from "@/lib/time";
import { offerReleasedSlot } from "@/lib/waitlist";
import type { FormState } from "@/actions/auth";

async function loadAppointment(id: string) {
  return prisma.appointment.findUniqueOrThrow({
    where: { id },
    include: { patient: { select: { deletedAt: true } } },
  });
}

export async function setAppointmentStatus(_: FormState, formData: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const id = textField(formData, "id");
  const status = z.enum(APPOINTMENT_STATUSES).parse(formData.get("status"));
  const appt = await loadAppointment(id);
  if (appt.status === status) return null; // doble clic: no se repite el aviso

  try {
    if (!["PENDING", "CONFIRMED"].includes(appt.status) && status !== "CANCELLED") {
      if (!(await reopenAppointment({ id, status, actorId: me.id }))) return null;
    } else {
      await prisma.$transaction([
        prisma.appointment.update({
          // Con el estado que se leyó: si el paciente canceló recién, no se pisa la cancelación.
          where: { id, status: appt.status },
          data: { status, cancelledAt: status === "CANCELLED" ? new Date() : null },
        }),
        audit(prisma, {
          actorId: me.id,
          action: "APPOINTMENT_STATUS",
          entity: "Appointment",
          entityId: id,
          data: { from: appt.status, to: status },
        }),
      ]);
    }
  } catch (e) {
    if (e instanceof BookingError) return { ok: false, message: e.message };
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
      return { ok: false, message: "El turno cambió recién. Recargá la página para ver su estado." };
    }
    throw e;
  }
  if (status === "CANCELLED") {
    after(() => notify({ type: "APPOINTMENT_CANCELLED", appointmentId: id, by: "STAFF" }));
    after(() => offerReleasedSlot(appt).catch((e) => logError("lista de espera", e)));
  } else {
    after(() => notify({ type: "APPOINTMENT_STATUS_CHANGED", appointmentId: id, from: appt.status, status }));
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}

const rescheduleSchema = z.object({
  id: z.string().min(1),
  date: z.string().refine(isDateKey, "Fecha inválida."),
  time: z.string().refine(isTimeKey, "Elegí un horario."),
});

export async function staffReschedule(_: FormState, formData: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const parsed = rescheduleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const appt = await loadAppointment(parsed.data.id);
  if (appt.patient.deletedAt) return { ok: false, message: "El paciente eliminó su cuenta." };
  try {
    const created = await createAppointment({
      patientId: appt.patientId,
      professionalId: appt.professionalId,
      serviceId: appt.serviceId,
      start: zonedDate(parsed.data.date, parsed.data.time),
      modality: appt.modality,
      coverage: appt.coverage,
      notes: appt.notes,
      replaceAppointmentId: appt.id,
      actorId: me.id,
    });
    after(() => notify({ type: "APPOINTMENT_RESCHEDULED", appointmentId: created.id, previousId: appt.id }));
    after(() => offerReleasedSlot(appt).catch((e) => logError("lista de espera", e)));
  } catch (e) {
    if (e instanceof BookingError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Turno reprogramado. El turno anterior quedó cancelado." };
}
