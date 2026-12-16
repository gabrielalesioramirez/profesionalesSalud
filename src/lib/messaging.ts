import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { clinicConfig } from "@/config/clinic";
import { env } from "@/lib/env";
import { logError } from "@/lib/log";

/**
 * Canales de envío. Cada uno se activa solo si sus variables de entorno
 * están completas; si no, el mensaje se registra en la consola del
 * servidor (útil en desarrollo) y queda con estado SKIPPED.
 *
 * Email:    SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM
 * WhatsApp: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE
 *           (+ WHATSAPP_REMINDER_TEMPLATE para los recordatorios, y opcionales
 *           WHATSAPP_TEMPLATE_LANG, WHATSAPP_API_VERSION)
 */

export type SendStatus = "SENT" | "SKIPPED" | "FAILED";
export type SendResult = { status: SendStatus; error?: string };

export const emailEnabled = Boolean(env.SMTP_HOST && env.EMAIL_FROM);
const whatsappReady = (template: string | undefined) =>
  Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && template);
/** Avisos de la lista de espera por WhatsApp. */
export const whatsappEnabled = whatsappReady(env.WHATSAPP_TEMPLATE);

let transporter: Transporter | null = null;
function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      // Los avisos solo llevan contenido propio: nunca archivos del servidor ni URLs externas.
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  }
  return transporter;
}

type Email = {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: string; contentType: string }[];
};

export async function sendEmail(msg: Email): Promise<SendResult> {
  if (!emailEnabled) {
    console.info(`[email sin configurar] Para: ${msg.to}\nAsunto: ${msg.subject}\n${msg.text}\n`);
    return { status: "SKIPPED" };
  }
  try {
    await getTransporter().sendMail({
      from: env.EMAIL_FROM,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      attachments: msg.attachments,
    });
    return { status: "SENT" };
  } catch (e) {
    await logError("email", e);
    return { status: "FAILED", error: `Email: ${(e as Error).message}` };
  }
}

/**
 * Normaliza un teléfono argentino al formato que espera WhatsApp (54 9 + área + número).
 * Admite el 0 de larga distancia y el 15 de los celulares. Un número con "+" de otro país queda igual.
 */
export function toWhatsAppNumber(phone: string) {
  let d = phone.replace(/\D/g, "");
  const international = phone.trim().startsWith("+") || d.startsWith("00");
  d = d.replace(/^00/, "");
  if (international && !d.startsWith("54")) return d;
  // Ningún código de área empieza con 54 ni con 9: son el país y el prefijo de celular.
  d = d.replace(/^54/, "").replace(/^9/, "").replace(/^0/, "");
  // Área + número son siempre 10 dígitos. Con 12, sobra el 15 que va después del área (2 a 4 dígitos).
  if (d.length === 12) d = d.replace(/^(11|[23]\d{2}|[23]\d{3})15/, "$1");
  return `549${d}`;
}

/**
 * Envía un mensaje de plantilla (obligatorio para escribirle a alguien que no
 * escribió en las últimas 24 h). La plantilla debe estar aprobada en Meta con
 * 4 variables en el cuerpo: {{1}} nombre, {{2}} servicio, {{3}} fecha y hora,
 * {{4}} enlace (para reservar, o a Mis turnos en el recordatorio).
 */
export async function sendWhatsAppTemplate(msg: {
  to: string;
  template: string | undefined;
  params: string[];
  preview: string;
}): Promise<SendResult> {
  if (!whatsappReady(msg.template)) {
    console.info(`[whatsapp sin configurar] Para: ${msg.to}\n${msg.preview}\n`);
    return { status: "SKIPPED" };
  }
  try {
    const res = await fetch(
      `https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: toWhatsAppNumber(msg.to),
          type: "template",
          template: {
            name: msg.template,
            language: { code: env.WHATSAPP_TEMPLATE_LANG },
            components: [{ type: "body", parameters: msg.params.map((text) => ({ type: "text", text })) }],
          },
        }),
      },
    );
    if (!res.ok) {
      const body = await res.text();
      await logError("whatsapp", new Error(`${res.status}: ${body.slice(0, 300)}`));
      return { status: "FAILED", error: `WhatsApp ${res.status}: ${body.slice(0, 300)}` };
    }
    return { status: "SENT" };
  } catch (e) {
    await logError("whatsapp", e);
    return { status: "FAILED", error: `WhatsApp: ${(e as Error).message}` };
  }
}

/** URL pública del sitio, para armar enlaces en los mensajes. */
export function appUrl(path: string) {
  return `${env.APP_URL.replace(/\/$/, "")}${path}`;
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export const brand = { name: clinicConfig.name, color: clinicConfig.theme.primary };
