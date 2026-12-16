import "server-only";
import type { AppointmentStatus } from "@prisma/client";
import { env } from "@/lib/env";

/**
 * Punto único de salida para notificaciones (email / WhatsApp).
 * Hoy solo registra en consola; para activarlo, implementar los
 * "canales" (p. ej. Resend para email, la API de WhatsApp Business o
 * Twilio para mensajes) y llamarlos desde `notify`.
 * Los recordatorios previos al turno pueden dispararse desde un cron
 * que busque turnos CONFIRMED en las próximas 24 h.
 */
export type NotificationEvent =
  | { type: "APPOINTMENT_BOOKED"; appointmentId: string }
  | { type: "APPOINTMENT_CANCELLED"; appointmentId: string; by: "PATIENT" | "STAFF" }
  | { type: "APPOINTMENT_RESCHEDULED"; appointmentId: string; previousId: string }
  | { type: "APPOINTMENT_STATUS_CHANGED"; appointmentId: string; status: AppointmentStatus };

// Los avisos de lista de espera se envían desde src/lib/waitlist.ts con los
// canales de src/lib/messaging.ts (email por SMTP y WhatsApp Cloud API).

export async function notify(event: NotificationEvent) {
  if (env.NODE_ENV !== "test") {
    console.info("[notificación]", JSON.stringify(event));
  }
}
