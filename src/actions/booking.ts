"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { textField } from "@/lib/form";
import { getCurrentUser, isAdmin } from "@/lib/session";
import { BookingError, canPatientChange, createAppointment } from "@/lib/booking";
import { consentData, consentField, hasConsent } from "@/lib/consent";
import { logError } from "@/lib/log";
import { notify } from "@/lib/notifications";
import {
  closeWaitlistOnBooking,
  newConfirmToken,
  offerReleasedSlot,
  OPEN_PER_EMAIL,
  WAITLIST_UNCLOSED,
} from "@/lib/waitlist";
import { isDateKey, isTimeKey, zonedDate } from "@/lib/time";
import type { FormState } from "@/actions/auth";
import { clientIp, limit, LIMITS, tooManyMessage } from "@/lib/rate-limit";
import { CAPTCHA_ERROR, verifyCaptcha } from "@/lib/captcha";
import { sendWaitlistConfirmation } from "@/lib/account-emails";

const bookingSchema = z.object({
  serviceId: z.string().min(1),
  professionalId: z.string().min(1),
  date: z.string().refine(isDateKey),
  time: z.string().refine(isTimeKey),
  modality: z.enum(["IN_PERSON", "ONLINE"]),
  phone: z.string().trim().min(6, "Ingresá un teléfono de contacto."),
  insuranceId: z.string().optional(),
  insuranceNumber: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(500).optional(),
  reschedule: z.string().optional(),
});

export async function bookAppointment(_: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Tu sesión expiró. Ingresá nuevamente." };
  if (isAdmin(user.role)) {
    return { ok: false, message: "Las cuentas de administración no pueden reservar turnos." };
  }
  if (!user.emailVerified) {
    return { ok: false, message: "Confirmá tu email para poder reservar. Te mandamos un enlace al registrarte." };
  }
  if (!hasConsent(user)) {
    return { ok: false, message: "Para reservar tenés que aceptar la política de privacidad. Recargá la página." };
  }
  const rl = await limit(`booking:${clientIp(await headers())}:${user.id}`, LIMITS.booking);
  if (!rl.ok) return { ok: false, message: tooManyMessage(rl.retryAfterSec) };

  const parsed = bookingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
    return { ok: false, message: "Revisá los datos del formulario.", errors };
  }
  const d = parsed.data;

  // Reprogramación: el turno original debe ser del paciente y estar dentro de la política.
  let original: Awaited<ReturnType<typeof prisma.appointment.findUnique>> = null;
  if (d.reschedule) {
    original = await prisma.appointment.findUnique({ where: { id: d.reschedule } });
    if (!original || original.patientId !== user.id) return { ok: false, message: "Turno no encontrado." };
    if (!canPatientChange(original)) {
      return { ok: false, message: "Ya no es posible reprogramar este turno según la política de cancelación." };
    }
  }

  const insurance = d.insuranceId ? await prisma.insurance.findUnique({ where: { id: d.insuranceId } }) : null;

  // Guardamos los datos de contacto/cobertura en el perfil para la próxima vez.
  await prisma.user.update({
    where: { id: user.id },
    data: {
      phone: d.phone,
      insuranceId: insurance?.id ?? null,
      insuranceNumber: d.insuranceNumber || null,
    },
  });

  let appointmentId: string;
  let bookedStart: Date;
  try {
    const appt = await createAppointment({
      patientId: user.id,
      professionalId: d.professionalId,
      serviceId: d.serviceId,
      start: zonedDate(d.date, d.time),
      modality: d.modality,
      coverage: insurance ? `${insurance.name}${d.insuranceNumber ? ` · ${d.insuranceNumber}` : ""}` : null,
      notes: d.notes,
      replaceAppointmentId: d.reschedule,
    });
    appointmentId = appt.id;
    bookedStart = appt.start;
  } catch (error) {
    if (error instanceof BookingError) return { ok: false, message: error.message };
    await logError("reserva", error);
    return { ok: false, message: "No pudimos registrar el turno. Probá de nuevo en unos segundos." };
  }

  after(() =>
    notify(
      d.reschedule
        ? { type: "APPOINTMENT_RESCHEDULED", appointmentId, previousId: d.reschedule }
        : { type: "APPOINTMENT_BOOKED", appointmentId },
    ),
  );
  await closeWaitlistOnBooking({
    userId: user.id,
    email: user.email,
    serviceId: d.serviceId,
    appointmentId,
    start: bookedStart,
  });
  // Al reprogramar se libera el horario anterior: avisos después de responder.
  if (original) {
    const freed = original;
    after(() => offerReleasedSlot(freed).catch((e) => logError("lista de espera", e)));
  }
  revalidatePath("/mis-turnos");
  revalidatePath("/admin");
  redirect(`/mis-turnos?${d.reschedule ? "reprogramado" : "reservado"}=${appointmentId}`);
}

export async function cancelOwnAppointment(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/ingresar");
  const id = textField(formData, "appointmentId");
  const appt = await prisma.appointment.findUnique({ where: { id } });
  if (!appt || appt.patientId !== user.id) redirect("/mis-turnos");
  if (!canPatientChange(appt)) redirect("/mis-turnos?error=politica");

  await prisma.$transaction([
    prisma.appointment.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date() } }),
    audit(prisma, {
      actorId: user.id,
      action: "APPOINTMENT_STATUS",
      entity: "Appointment",
      entityId: id,
      data: { from: appt.status, to: "CANCELLED" },
    }),
  ]);
  after(() => notify({ type: "APPOINTMENT_CANCELLED", appointmentId: id, by: "PATIENT" }));
  after(() => offerReleasedSlot(appt).catch((e) => logError("lista de espera", e)));
  revalidatePath("/mis-turnos");
  revalidatePath("/admin");
  redirect("/mis-turnos?cancelado=1");
}

const waitlistSchema = z.object({
  serviceId: z.string().min(1),
  professionalId: z.string().optional(),
  preferredDate: z.string().optional(),
  name: z.string().trim().min(2, "Ingresá tu nombre."),
  email: z.string().trim().toLowerCase().email("Email inválido."),
  phone: z.string().trim().optional(),
  notes: z.string().trim().max(400).optional(),
  consent: consentField,
});

export async function joinWaitlist(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = waitlistSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Revisá los datos." };
  }
  const user = await getCurrentUser();
  const { consent, ...d } = parsed.data;
  const ip = clientIp(await headers());
  const rl = await limit(`waitlist:${ip}`, LIMITS.waitlist);
  if (!rl.ok) return { ok: false, message: tooManyMessage(rl.retryAfterSec) };
  if (!user && !(await verifyCaptcha(formData, ip))) return { ok: false, message: CAPTCHA_ERROR };

  const open = await prisma.waitlistEntry.count({ where: { email: d.email, status: { in: WAITLIST_UNCLOSED } } });
  if (open >= OPEN_PER_EMAIL) {
    return { ok: false, message: `Ya tenés ${OPEN_PER_EMAIL} pedidos abiertos en la lista de espera con ese email.` };
  }

  // Solo reciben avisos los emails confirmados: el de una cuenta verificada, o el que se confirma desde el enlace.
  const confirmed = !!user?.emailVerified && user.email === d.email;
  const token = confirmed ? null : newConfirmToken();
  const entry = await prisma.waitlistEntry.create({
    data: {
      ...d,
      professionalId: d.professionalId || null,
      preferredDate: d.preferredDate && isDateKey(d.preferredDate) ? d.preferredDate : null,
      userId: user?.id ?? null,
      status: confirmed ? "OPEN" : "PENDING_CONFIRMATION",
      confirmTokenHash: token?.hash ?? null,
      ...consentData(),
    },
    include: { service: true },
  });
  revalidatePath("/admin/lista-espera");
  if (token) {
    after(() => sendWaitlistConfirmation(entry, token.raw));
    return {
      ok: true,
      message: `Te mandamos un email a ${d.email}. Confirmá tu lugar desde el enlace: hasta entonces no te vamos a avisar.`,
    };
  }
  return { ok: true, message: "¡Listo! Te avisamos apenas se libere un lugar." };
}
