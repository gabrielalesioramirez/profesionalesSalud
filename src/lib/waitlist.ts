import "server-only";
import { randomBytes } from "node:crypto";
import { Prisma, type OfferTrigger, type WaitlistStatus } from "@/generated/prisma/client";
import { clinicConfig } from "@/config/clinic";
import { prisma } from "@/lib/db";
import { getSlotsByDay, getSlotsForDay } from "@/lib/availability";
import { env } from "@/lib/env";
import { appUrl, brand, escapeHtml, sendEmail, sendWhatsAppTemplate } from "@/lib/messaging";
import { addDays, formatDateTime, toDateKey, toTimeKey, todayKey } from "@/lib/time";
import { hashToken } from "@/lib/tokens";

/**
 * ─── Lista de espera ────────────────────────────────────────────
 *
 * Cuando se libera un lugar (cancelación o reprogramación):
 * 1. Se verifica que el horario siga disponible (cupo del servicio y
 *    límite del local).
 * 2. Se buscan pedidos activos (OPEN o NOTIFIED) del mismo servicio, para
 *    ese profesional o "cualquier profesional", sin fecha preferida o con
 *    esa misma fecha. Primero los que pidieron ese día, después por
 *    antigüedad.
 * 3. Se avisa por email y WhatsApp a hasta NOTIFY_PER_SPOT personas por
 *    lugar libre, con un enlace directo a ese horario. El lugar es para
 *    quien confirme primero; los demás siguen en la lista.
 * 4. Nunca se avisa dos veces el mismo horario al mismo pedido.
 * 5. Cuando el paciente reserva ese servicio, sus pedidos se cierran solos.
 *
 * Los pedidos con email sin confirmar quedan en PENDING_CONFIRMATION y no
 * reciben avisos hasta que se abre el enlace de confirmación.
 */

/** Pedidos que pueden recibir avisos. */
export const ACTIVE_WAITLIST: WaitlistStatus[] = ["OPEN", "NOTIFIED"];
/** Pedidos abiertos (cuentan para el máximo por email y se cierran al reservar). */
export const WAITLIST_UNCLOSED: WaitlistStatus[] = ["PENDING_CONFIRMATION", "OPEN", "NOTIFIED"];
export const OPEN_PER_EMAIL = 3;

export function newConfirmToken() {
  const raw = randomBytes(32).toString("base64url");
  return { raw, hash: hashToken(raw) };
}

/** Confirma el email de un pedido desde el enlace. Sirve una sola vez. */
export async function confirmWaitlistEntry(raw: string | undefined) {
  if (!raw || raw.length > 200) return false;
  const { count } = await prisma.waitlistEntry.updateMany({
    where: { confirmTokenHash: hashToken(raw), status: "PENDING_CONFIRMATION" },
    data: { status: "OPEN", confirmTokenHash: null },
  });
  return count === 1;
}
const NOTIFY_PER_SPOT = 3;

type Slot = { serviceId: string; professionalId: string; start: Date };

export function offerLink(slot: Slot, entryId: string) {
  const q = new URLSearchParams({
    servicio: slot.serviceId,
    profesional: slot.professionalId,
    fecha: toDateKey(slot.start),
    hora: toTimeKey(slot.start),
    espera: entryId,
  });
  return appUrl(`/reservar?${q.toString()}`);
}

function composeMessages(o: { name: string; service: string; professional: string; start: Date; link: string }) {
  const first = o.name.split(" ")[0] ?? o.name;
  const when = formatDateTime(o.start);
  const subject = `Se liberó un lugar para ${o.service}`;
  const text = [
    `Hola ${first}:`,
    ``,
    `Se liberó un lugar para ${o.service} con ${o.professional} el ${when}.`,
    `Reservalo acá: ${o.link}`,
    ``,
    `El lugar es para quien confirme primero. Si este horario no te sirve, no hace falta que respondas: seguís en la lista de espera.`,
    ``,
    `${clinicConfig.name} · ${clinicConfig.contact.phone}`,
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:${clinicConfig.theme.canvas};font-family:Arial,sans-serif;color:${clinicConfig.theme.ink}">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
  <p style="font-size:20px;margin:0 0 20px">${escapeHtml(brand.name)}</p>
  <div style="background:${clinicConfig.theme.surface};border:1px solid ${clinicConfig.theme.line};border-radius:16px;padding:24px">
    <p style="margin:0 0 12px">Hola ${escapeHtml(first)}:</p>
    <p style="margin:0 0 12px">Se liberó un lugar para <strong>${escapeHtml(o.service)}</strong> con ${escapeHtml(o.professional)}.</p>
    <p style="margin:0 0 20px;font-size:18px"><strong>${escapeHtml(when)}</strong></p>
    <a href="${o.link}" style="display:inline-block;background:${brand.color};color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px">Reservar este turno</a>
    <p style="margin:20px 0 0;font-size:13px;color:${clinicConfig.theme.muted}">El lugar es para quien confirme primero. Si este horario no te sirve, no hace falta que respondas: seguís en la lista de espera.</p>
  </div>
  <p style="font-size:12px;color:${clinicConfig.theme.muted};margin-top:16px">${escapeHtml(clinicConfig.contact.address)}, ${escapeHtml(clinicConfig.contact.city)} · ${escapeHtml(clinicConfig.contact.phone)}</p>
</div></body></html>`;
  const whatsappParams = [first, o.service, when, o.link];
  return { subject, text, html, whatsappParams };
}

/** Registra la oferta y envía email + WhatsApp. Devuelve null si ya se había ofrecido ese horario. */
async function sendOffer(entryId: string, slot: Slot, trigger: OfferTrigger) {
  const entry = await prisma.waitlistEntry.findUnique({ where: { id: entryId }, include: { service: true } });
  const professional = await prisma.professional.findUnique({ where: { id: slot.professionalId } });
  // Nunca se avisa a un email sin confirmar ni a un pedido cerrado.
  if (!entry || !professional || !ACTIVE_WAITLIST.includes(entry.status)) return null;

  let offer;
  try {
    offer = await prisma.waitlistOffer.create({
      data: {
        entryId,
        serviceId: slot.serviceId,
        professionalId: slot.professionalId,
        start: slot.start,
        trigger,
        emailStatus: "PENDING",
        whatsappStatus: "PENDING",
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null;
    throw e;
  }

  const msg = composeMessages({
    name: entry.name,
    service: entry.service.name,
    professional: professional.name,
    start: slot.start,
    link: offerLink(slot, entryId),
  });
  const [email, whatsapp] = await Promise.all([
    sendEmail({ to: entry.email, subject: msg.subject, text: msg.text, html: msg.html }),
    entry.phone
      ? sendWhatsAppTemplate({
          to: entry.phone,
          template: env.WHATSAPP_TEMPLATE,
          params: msg.whatsappParams,
          preview: msg.text,
        })
      : Promise.resolve({ status: "SKIPPED" as const, error: undefined }),
  ]);

  await prisma.$transaction([
    prisma.waitlistOffer.update({
      where: { id: offer.id },
      data: {
        emailStatus: email.status,
        whatsappStatus: whatsapp.status,
        error: [email.error, whatsapp.error].filter(Boolean).join(" | ") || null,
      },
    }),
    prisma.waitlistEntry.update({ where: { id: entryId }, data: { status: "NOTIFIED", notifiedAt: new Date() } }),
  ]);
  return { ...offer, emailStatus: email.status, whatsappStatus: whatsapp.status };
}

/** Se liberó un lugar: avisa a los pedidos que coinciden. Devuelve cuántos avisos se enviaron. */
export async function offerReleasedSlot(slot: Slot): Promise<number> {
  const dateKey = toDateKey(slot.start);
  const slots = await getSlotsForDay({
    professionalId: slot.professionalId,
    serviceId: slot.serviceId,
    dateKey,
  });
  const free = slots.find((s) => s.time === toTimeKey(slot.start));
  if (!free) return 0; // ya no está libre, pasó, o el local está completo

  const candidates = await prisma.waitlistEntry.findMany({
    where: {
      status: { in: ACTIVE_WAITLIST },
      serviceId: slot.serviceId,
      AND: [
        { OR: [{ professionalId: null }, { professionalId: slot.professionalId }] },
        { OR: [{ preferredDate: null }, { preferredDate: dateKey }] },
      ],
    },
    orderBy: { createdAt: "asc" },
  });
  candidates.sort((a, b) => Number(b.preferredDate === dateKey) - Number(a.preferredDate === dateKey));

  // No avisar a quien ya tiene un turno activo en ese mismo horario.
  const busy = new Set(
    (
      await prisma.appointment.findMany({
        where: { status: { in: ["PENDING", "CONFIRMED"] }, start: { lt: free.end }, end: { gt: free.start } },
        select: { patient: { select: { email: true } } },
      })
    ).map((a) => a.patient.email.toLowerCase()),
  );

  let sent = 0;
  for (const c of candidates) {
    if (sent >= free.remaining * NOTIFY_PER_SPOT) break;
    if (busy.has(c.email.toLowerCase())) continue;
    if (await sendOffer(c.id, slot, "RELEASE")) sent++;
  }
  return sent;
}

/** Aviso manual desde el panel: ofrece el próximo turno libre que le sirva al pedido. */
export async function offerNextSlotToEntry(entryId: string): Promise<{ ok: boolean; message: string }> {
  const entry = await prisma.waitlistEntry.findUnique({ where: { id: entryId }, include: { service: true } });
  if (!entry) return { ok: false, message: "El pedido no existe." };
  if (entry.status === "PENDING_CONFIRMATION") {
    return { ok: false, message: "Ese pedido todavía no confirmó su email: no se le pueden mandar avisos." };
  }

  const pros = entry.professionalId
    ? [entry.professionalId]
    : (
        await prisma.professional.findMany({
          where: { active: true, services: { some: { serviceId: entry.serviceId } } },
          select: { id: true },
        })
      ).map((p) => p.id);

  const today = todayKey();
  const from = entry.preferredDate && entry.preferredDate > today ? entry.preferredDate : today;
  const days = Math.max(
    1,
    clinicConfig.booking.windowDays + 1 - Math.round((Date.parse(from) - Date.parse(today)) / 86_400_000),
  );

  const options: Slot[] = [];
  for (const professionalId of pros) {
    const byDay = await getSlotsByDay({ professionalId, serviceId: entry.serviceId, fromKey: from, days });
    for (const slots of byDay.values()) {
      for (const s of slots) options.push({ professionalId, serviceId: entry.serviceId, start: s.start });
    }
  }
  if (options.length === 0) {
    return {
      ok: false,
      message: `No hay turnos libres de ${entry.service.name} hasta ${addDays(today, clinicConfig.booking.windowDays)}.`,
    };
  }
  options.sort((a, b) => a.start.getTime() - b.start.getTime());

  // El primer horario que todavía no se le haya ofrecido.
  for (const slot of options) {
    const offer = await sendOffer(entry.id, slot, "MANUAL");
    if (offer) {
      const channels = [offer.emailStatus === "SENT" && "email", offer.whatsappStatus === "SENT" && "WhatsApp"].filter(
        Boolean,
      );
      return {
        ok: true,
        message: channels.length
          ? `Se le ofreció el ${formatDateTime(slot.start)} por ${channels.join(" y ")}.`
          : `Se registró la oferta del ${formatDateTime(slot.start)}, pero no hay canales de envío configurados (ver consola del servidor).`,
      };
    }
  }
  return { ok: false, message: "Ya se le ofrecieron todos los horarios libres." };
}

/** El paciente reservó: se cierran sus pedidos de ese servicio y se marca qué aviso aprovechó. */
export async function closeWaitlistOnBooking(o: {
  userId: string;
  email: string;
  serviceId: string;
  appointmentId: string;
  start: Date;
}) {
  const entries = await prisma.waitlistEntry.findMany({
    where: {
      status: { in: WAITLIST_UNCLOSED },
      serviceId: o.serviceId,
      OR: [{ userId: o.userId }, { email: o.email.toLowerCase() }],
    },
    select: { id: true },
  });
  if (!entries.length) return;
  const ids = entries.map((e) => e.id);
  await prisma.$transaction([
    prisma.waitlistEntry.updateMany({ where: { id: { in: ids } }, data: { status: "CLOSED", closedAt: new Date() } }),
    prisma.waitlistOffer.updateMany({
      where: { entryId: { in: ids }, start: o.start, bookedAppointmentId: null },
      data: { bookedAppointmentId: o.appointmentId },
    }),
  ]);
}
