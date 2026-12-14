import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { clinicConfig } from "@/config/clinic";

/**
 * Canales de envío. Cada uno se activa solo si sus variables de entorno
 * están completas; si no, el mensaje se registra en la consola del
 * servidor (útil en desarrollo) y queda con estado SKIPPED.
 *
 * Email:    SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM
 * WhatsApp: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE
 *           (+ opcionales WHATSAPP_TEMPLATE_LANG, WHATSAPP_API_VERSION)
 */

export type SendStatus = "SENT" | "SKIPPED" | "FAILED";
export type SendResult = { status: SendStatus; error?: string };

const env = process.env;

export const emailEnabled = Boolean(env.SMTP_HOST && env.EMAIL_FROM);
export const whatsappEnabled = Boolean(
  env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_TEMPLATE,
);

let transporter: Transporter | null = null;
function getTransporter() {
  if (!transporter) {
    const port = Number(env.SMTP_PORT ?? 587);
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  }
  return transporter;
}

export async function sendEmail(msg: { to: string; subject: string; text: string; html: string }): Promise<SendResult> {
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
    });
    return { status: "SENT" };
  } catch (e) {
    console.error("[email] error", e);
    return { status: "FAILED", error: `Email: ${(e as Error).message}` };
  }
}

/** Normaliza un teléfono argentino al formato que espera WhatsApp (54 9 + área + número). */
export function toWhatsAppNumber(phone: string) {
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = d.slice(1); // 0351… → 351…
  if (!d.startsWith("54")) d = `54${d}`;
  if (!d.startsWith("549")) d = `549${d.slice(2)}`; // los celulares llevan el 9
  return d;
}

/**
 * Envía un mensaje de plantilla (obligatorio para escribirle a alguien que no
 * escribió en las últimas 24 h). La plantilla debe estar aprobada en Meta con
 * 4 variables en el cuerpo: {{1}} nombre, {{2}} servicio, {{3}} fecha y hora,
 * {{4}} enlace para reservar.
 */
export async function sendWhatsAppTemplate(msg: { to: string; params: string[]; preview: string }): Promise<SendResult> {
  if (!whatsappEnabled) {
    console.info(`[whatsapp sin configurar] Para: ${msg.to}\n${msg.preview}\n`);
    return { status: "SKIPPED" };
  }
  const version = env.WHATSAPP_API_VERSION || "v26.0";
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: toWhatsAppNumber(msg.to),
        type: "template",
        template: {
          name: env.WHATSAPP_TEMPLATE,
          language: { code: env.WHATSAPP_TEMPLATE_LANG || "es_AR" },
          components: [{ type: "body", parameters: msg.params.map((text) => ({ type: "text", text })) }],
        },
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      console.error("[whatsapp] error", res.status, body);
      return { status: "FAILED", error: `WhatsApp ${res.status}: ${body.slice(0, 300)}` };
    }
    return { status: "SENT" };
  } catch (e) {
    console.error("[whatsapp] error", e);
    return { status: "FAILED", error: `WhatsApp: ${(e as Error).message}` };
  }
}

/** URL pública del sitio, para armar enlaces en los mensajes. */
export function appUrl(path: string) {
  const base = (env.APP_URL || env.AUTH_URL || "http://localhost:3000").replace(/\/$/, "");
  return `${base}${path}`;
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export const brand = { name: clinicConfig.name, color: clinicConfig.theme.primary };
