import "server-only";
import type { AppointmentStatus, Prisma } from "@/generated/prisma/client";
import { clinicConfig } from "@/config/clinic";
import { prisma } from "@/lib/db";
import { composeEmail, firstName } from "@/lib/email-template";
import { env } from "@/lib/env";
import { appointmentEvent, buildIcs } from "@/lib/ics";
import { logError } from "@/lib/log";
import { appUrl, sendEmail, sendWhatsAppTemplate, type SendStatus } from "@/lib/messaging";
import { formatDateTime } from "@/lib/time";

/**
 * ─── Avisos de turnos al paciente ───────────────────────────────
 *
 * - `notify`: email al reservar, reprogramar, cancelar o cambiar el estado.
 *   Se llama siempre dentro de `after()`, para no frenar la respuesta.
 * - `sendDueReminders`: recordatorio 24 h antes por email y WhatsApp. Lo
 *   dispara el cron de /api/cron/recordatorios.
 *
 * Los canales (SMTP y WhatsApp Cloud API) están en src/lib/messaging.ts y los
 * avisos de la lista de espera en src/lib/waitlist.ts.
 */
export type NotificationEvent =
  | { type: "APPOINTMENT_BOOKED"; appointmentId: string }
  | { type: "APPOINTMENT_CANCELLED"; appointmentId: string; by: "PATIENT" | "STAFF" }
  | { type: "APPOINTMENT_RESCHEDULED"; appointmentId: string; previousId: string }
  | { type: "APPOINTMENT_STATUS_CHANGED"; appointmentId: string; from: AppointmentStatus; status: AppointmentStatus };

const include = {
  patient: { select: { name: true, email: true, phone: true, deletedAt: true } },
  service: { select: { name: true } },
  professional: { select: { name: true } },
} satisfies Prisma.AppointmentInclude;

type Appointment = Prisma.AppointmentGetPayload<{ include: typeof include }>;

/** `ics`: adjunta el turno para el calendario. */
type Message = { subject: string; body: string; cta: string; path: string; note: string; ics?: boolean };

const { phone } = clinicConfig.contact;
const policy = clinicConfig.booking.cancellationPolicy;
const toAppointments = { cta: "Ver mis turnos", path: "/mis-turnos" };
const toBooking = { cta: "Reservar otro turno", path: "/reservar" };

function details(a: Appointment) {
  return [formatDateTime(a.start), `${a.service.name} con ${a.professional.name}`, appointmentEvent(a).location];
}

const ATTENDANCE: AppointmentStatus[] = ["COMPLETED", "NO_SHOW"];

/**
 * ¿Ya se había marcado la asistencia antes? En el panel, corregir un "Ausente" pasa por
 * "Reabrir": el estado anterior no alcanza para saberlo, y se mira la auditoría.
 */
async function hadAttendance(appointmentId: string) {
  const corrections = await prisma.auditLog.count({
    where: {
      action: "APPOINTMENT_STATUS",
      entityId: appointmentId,
      OR: ATTENDANCE.map((status) => ({ data: { path: ["from"], equals: status } })),
    },
  });
  return corrections > 0;
}

/** Texto del aviso, o null si ese cambio no amerita escribirle al paciente. */
async function messageFor(event: NotificationEvent, a: Appointment): Promise<Message | null> {
  const upcoming = a.start > new Date();
  switch (event.type) {
    case "APPOINTMENT_BOOKED":
      return a.status === "PENDING"
        ? {
            subject: "Recibimos tu pedido de turno",
            body: "Recibimos tu pedido de turno. Te avisamos por email cuando el consultorio lo confirme.",
            note: policy,
            ics: true,
            ...toAppointments,
          }
        : {
            subject: "Tu turno está confirmado",
            body: "Tu turno quedó confirmado.",
            note: policy,
            ics: true,
            ...toAppointments,
          };

    case "APPOINTMENT_RESCHEDULED": {
      const previous = await prisma.appointment.findUnique({
        where: { id: event.previousId },
        select: { start: true },
      });
      const was = previous ? ` Antes era el ${formatDateTime(previous.start)}.` : "";
      const pending = a.status === "PENDING" ? " Te avisamos por email cuando el consultorio lo confirme." : "";
      return {
        subject: "Reprogramamos tu turno",
        body: `Tu turno cambió de horario.${was}${pending}`,
        note: `Si habías agregado el turno anterior a tu calendario, borralo. ${policy}`,
        ics: true,
        ...toAppointments,
      };
    }

    case "APPOINTMENT_CANCELLED":
      if (!upcoming) return null;
      return event.by === "PATIENT"
        ? {
            subject: "Cancelaste tu turno",
            body: "Tu turno quedó cancelado y liberamos el lugar.",
            note: `Si no lo cancelaste vos, comunicate con el consultorio: ${phone}.`,
            ...toBooking,
          }
        : {
            subject: "Cancelamos tu turno",
            body: "El consultorio tuvo que cancelar tu turno. Podés elegir otro horario desde el sitio.",
            note: `Si tenés dudas, comunicate con el consultorio: ${phone}.`,
            ...toBooking,
          };

    case "APPOINTMENT_STATUS_CHANGED":
      if (ATTENDANCE.includes(event.from)) return null; // es una corrección del registro
      switch (event.status) {
        case "CONFIRMED":
          if (!upcoming) return null; // se corrigió el registro de un turno que ya pasó
          return {
            subject: "Tu turno está confirmado",
            body: "El consultorio confirmó tu turno.",
            note: policy,
            ...toAppointments,
          };
        case "COMPLETED":
          if (clinicConfig.notifications.attendance !== "thanks" || (await hadAttendance(a.id))) return null;
          return {
            subject: "Gracias por tu visita",
            body: "¡Gracias por venir! Cuando quieras, podés reservar tu próximo turno desde el sitio.",
            note: `Si necesitás algo, comunicate con el consultorio: ${phone}.`,
            ...toBooking,
          };
        default:
          return null; // NO_SHOW nunca se avisa, y CANCELLED llega como APPOINTMENT_CANCELLED
      }
  }
}

/** Avisa al paciente por email. Nunca lanza: un aviso fallido no puede romper la operación que lo originó. */
export async function notify(event: NotificationEvent) {
  try {
    const a = await prisma.appointment.findUnique({ where: { id: event.appointmentId }, include });
    const msg = a && !a.patient.deletedAt && (await messageFor(event, a));
    if (!msg) return;
    await sendEmail({
      to: a.patient.email,
      subject: `${msg.subject} · ${clinicConfig.name}`,
      ...composeEmail({ name: a.patient.name, details: details(a), link: appUrl(msg.path), ...msg }),
      attachments: msg.ics
        ? [
            {
              filename: "turno.ics",
              content: buildIcs(appointmentEvent(a)),
              contentType: "text/calendar; charset=utf-8; method=PUBLISH",
            },
          ]
        : undefined,
    });
  } catch (e) {
    await logError(`notificación ${event.type}`, e);
  }
}

// ── Recordatorios ──────────────────────────────────────────────────

const REMINDER_MS = 24 * 3_600_000;
/** Tope por corrida, para no pasar el tiempo máximo de la función. El resto sale en la siguiente. */
const REMINDERS_PER_RUN = 100;

async function sendReminder(a: Appointment): Promise<SendStatus[]> {
  const link = appUrl("/mis-turnos");
  const when = formatDateTime(a.start);
  const body = "Te recordamos tu próximo turno.";
  const [email, whatsapp] = await Promise.all([
    sendEmail({
      to: a.patient.email,
      subject: `Recordatorio de tu turno · ${clinicConfig.name}`,
      ...composeEmail({
        name: a.patient.name,
        body,
        details: details(a),
        cta: "Ver mis turnos",
        link,
        note: `Si no podés venir, avisanos cuanto antes: ${phone}.`,
      }),
    }),
    a.patient.phone
      ? sendWhatsAppTemplate({
          to: a.patient.phone,
          template: env.WHATSAPP_REMINDER_TEMPLATE,
          params: [firstName(a.patient.name), a.service.name, when, link],
          preview: `${body} ${a.service.name}, ${when}. ${link}`,
        })
      : null,
  ]);
  return whatsapp ? [email.status, whatsapp.status] : [email.status];
}

/**
 * Envía los recordatorios de los turnos confirmados que empiezan en las próximas
 * 24 h. Si el cron se saltea una corrida, los pendientes salen en la siguiente.
 * Quien reservó con menos de 24 h de anticipación no lo recibe: acaba de recibir
 * la confirmación.
 */
export async function sendDueReminders(now = new Date()) {
  const candidates = await prisma.appointment.findMany({
    where: {
      status: "CONFIRMED",
      reminderSentAt: null,
      patient: { deletedAt: null },
      start: { gt: now, lte: new Date(now.getTime() + REMINDER_MS) },
    },
    include,
    orderBy: { start: "asc" },
  });
  const due = candidates
    .filter((a) => a.start.getTime() - a.createdAt.getTime() >= REMINDER_MS)
    .slice(0, REMINDERS_PER_RUN);

  const result = { sent: 0, failed: 0, skipped: 0 };
  for (const a of due) {
    // Se marca antes de enviar: si dos corridas se pisan, o el turno se canceló recién, solo una (o ninguna) lo manda.
    const claim = await prisma.appointment.updateMany({
      where: { id: a.id, status: "CONFIRMED", reminderSentAt: null },
      data: { reminderSentAt: now },
    });
    if (claim.count === 0) continue;

    const statuses = await sendReminder(a).catch(async (e): Promise<SendStatus[]> => {
      await logError("recordatorio", e);
      return ["FAILED"];
    });
    if (statuses.includes("SENT")) {
      result.sent++;
      continue;
    }
    // No salió por ningún canal: se desmarca para reintentar en la próxima corrida.
    await prisma.appointment.update({ where: { id: a.id }, data: { reminderSentAt: null } });
    if (statuses.includes("FAILED")) result.failed++;
    else result.skipped++;
  }
  return result;
}
