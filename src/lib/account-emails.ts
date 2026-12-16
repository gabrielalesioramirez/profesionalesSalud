import "server-only";
import { clinicConfig } from "@/config/clinic";
import { composeEmail } from "@/lib/email-template";
import { appUrl, sendEmail } from "@/lib/messaging";
import { issueToken } from "@/lib/tokens";

type Recipient = { id: string; name: string; email: string };

/**
 * Envía el enlace para confirmar el email. Devuelve false si se pidió otro
 * hace menos de un minuto (no se envía nada).
 */
export async function sendVerificationEmail(user: Recipient) {
  const token = await issueToken(user.id, "VERIFY_EMAIL");
  if (!token) return false;
  const link = appUrl(`/verificar?token=${token}`);
  const body = `Confirmá tu email para poder reservar turnos en ${clinicConfig.name}.`;
  const note =
    "El enlace vence en 24 horas y se puede usar una sola vez. Si no creaste esta cuenta, ignorá este mensaje.";
  await sendEmail({
    to: user.email,
    subject: `Confirmá tu email · ${clinicConfig.name}`,
    ...composeEmail({ name: user.name, body, cta: "Confirmar email", link, note }),
  });
  return true;
}

/** Envía el enlace para elegir una contraseña nueva (vence en 1 hora). */
export async function sendPasswordResetEmail(user: Recipient) {
  const token = await issueToken(user.id, "RESET_PASSWORD");
  if (!token) return false;
  const link = appUrl(`/restablecer?token=${token}`);
  const body = "Recibimos un pedido para restablecer la contraseña de tu cuenta. Elegí una nueva desde este enlace.";
  const note =
    "El enlace vence en 1 hora y se puede usar una sola vez. Si no lo pediste, ignorá este mensaje: tu contraseña no cambia.";
  await sendEmail({
    to: user.email,
    subject: `Restablecé tu contraseña · ${clinicConfig.name}`,
    ...composeEmail({ name: user.name, body, cta: "Elegir contraseña nueva", link, note }),
  });
  return true;
}

/** Pide confirmar el email antes de mandar avisos de la lista de espera. */
export async function sendWaitlistConfirmation(
  entry: { name: string; email: string; service: { name: string } },
  token: string,
) {
  const link = appUrl(`/lista-espera/confirmar?token=${token}`);
  const body = `Te anotaste en la lista de espera de ${entry.service.name}. Confirmá tu lugar para que te avisemos cuando se libere un turno.`;
  const note =
    "Hasta que lo confirmes no te vamos a mandar avisos, y a los 7 días borramos el pedido. Si no fuiste vos, ignorá este mensaje.";
  await sendEmail({
    to: entry.email,
    subject: `Confirmá tu lugar en la lista de espera · ${clinicConfig.name}`,
    ...composeEmail({ name: entry.name, body, cta: "Confirmar mi lugar", link, note }),
  });
}
