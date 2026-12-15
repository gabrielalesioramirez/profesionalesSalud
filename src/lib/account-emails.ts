import "server-only";
import { clinicConfig } from "@/config/clinic";
import { appUrl, brand, escapeHtml, sendEmail } from "@/lib/messaging";
import { issueToken } from "@/lib/tokens";

type Recipient = { id: string; name: string; email: string };

function layout(o: { greeting: string; body: string; cta: string; link: string; note: string }) {
  const t = clinicConfig.theme;
  return `<!doctype html><html><body style="margin:0;background:${t.canvas};font-family:Arial,sans-serif;color:${t.ink}">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
  <p style="font-size:20px;margin:0 0 20px">${escapeHtml(brand.name)}</p>
  <div style="background:${t.surface};border:1px solid ${t.line};border-radius:16px;padding:24px">
    <p style="margin:0 0 12px">${escapeHtml(o.greeting)}</p>
    <p style="margin:0 0 20px">${escapeHtml(o.body)}</p>
    <a href="${o.link}" style="display:inline-block;background:${brand.color};color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px">${escapeHtml(o.cta)}</a>
    <p style="margin:20px 0 0;font-size:13px;color:${t.muted}">${escapeHtml(o.note)}</p>
  </div>
</div></body></html>`;
}

const firstName = (name: string) => name.split(" ")[0] || name;

/**
 * Envía el enlace para confirmar el email. Devuelve false si se pidió otro
 * hace menos de un minuto (no se envía nada).
 */
export async function sendVerificationEmail(user: Recipient) {
  const token = await issueToken(user.id, "VERIFY_EMAIL");
  if (!token) return false;
  const link = appUrl(`/verificar?token=${token}`);
  const greeting = `Hola ${firstName(user.name)}:`;
  const body = `Confirmá tu email para poder reservar turnos en ${clinicConfig.name}.`;
  const note = "El enlace vence en 24 horas y se puede usar una sola vez. Si no creaste esta cuenta, ignorá este mensaje.";
  await sendEmail({
    to: user.email,
    subject: `Confirmá tu email · ${clinicConfig.name}`,
    text: [greeting, "", body, link, "", note].join("\n"),
    html: layout({ greeting, body, cta: "Confirmar email", link, note }),
  });
  return true;
}

/** Envía el enlace para elegir una contraseña nueva (vence en 1 hora). */
export async function sendPasswordResetEmail(user: Recipient) {
  const token = await issueToken(user.id, "RESET_PASSWORD");
  if (!token) return false;
  const link = appUrl(`/restablecer?token=${token}`);
  const greeting = `Hola ${firstName(user.name)}:`;
  const body = "Recibimos un pedido para restablecer la contraseña de tu cuenta. Elegí una nueva desde este enlace.";
  const note = "El enlace vence en 1 hora y se puede usar una sola vez. Si no lo pediste, ignorá este mensaje: tu contraseña no cambia.";
  await sendEmail({
    to: user.email,
    subject: `Restablecé tu contraseña · ${clinicConfig.name}`,
    text: [greeting, "", body, link, "", note].join("\n"),
    html: layout({ greeting, body, cta: "Elegir contraseña nueva", link, note }),
  });
  return true;
}

/** Pide confirmar el email antes de mandar avisos de la lista de espera. */
export async function sendWaitlistConfirmation(entry: { name: string; email: string; service: { name: string } }, token: string) {
  const link = appUrl(`/lista-espera/confirmar?token=${token}`);
  const greeting = `Hola ${firstName(entry.name)}:`;
  const body = `Te anotaste en la lista de espera de ${entry.service.name}. Confirmá tu lugar para que te avisemos cuando se libere un turno.`;
  const note = "Hasta que lo confirmes no te vamos a mandar avisos. Si no fuiste vos, ignorá este mensaje.";
  await sendEmail({
    to: entry.email,
    subject: `Confirmá tu lugar en la lista de espera · ${clinicConfig.name}`,
    text: [greeting, "", body, link, "", note].join("\n"),
    html: layout({ greeting, body, cta: "Confirmar mi lugar", link, note }),
  });
}
