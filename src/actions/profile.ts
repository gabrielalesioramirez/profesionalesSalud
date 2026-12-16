"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { signOut } from "@/auth";
import { consentData, consentField } from "@/lib/consent";
import { prisma } from "@/lib/db";
import { textField } from "@/lib/form";
import { logError } from "@/lib/log";
import { verifyPassword } from "@/lib/password";
import { anonymizeUser } from "@/lib/privacy";
import { clientIp, limit, LIMITS, tooManyMessage } from "@/lib/rate-limit";
import { getCurrentUser, isAdmin } from "@/lib/session";
import { offerReleasedSlot } from "@/lib/waitlist";
import type { FormState } from "@/actions/auth";

const profileSchema = z.object({
  name: z.string().trim().min(2, "Ingresá tu nombre."),
  phone: z.string().trim().max(40).optional(),
  insuranceId: z.string().optional(),
  insuranceNumber: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export async function updateProfile(_: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Tu sesión expiró." };
  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const d = parsed.data;
  await prisma.user.update({
    where: { id: user.id },
    data: {
      name: d.name,
      phone: d.phone || null,
      insuranceId: d.insuranceId || null,
      insuranceNumber: d.insuranceNumber || null,
      notes: d.notes || null,
    },
  });
  revalidatePath("/mi-cuenta");
  return { ok: true, message: "Datos actualizados." };
}

/** Acepta la versión vigente de los textos legales (cuentas de Google, o después de un cambio). */
export async function acceptConsent(_: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Tu sesión expiró." };
  const parsed = consentField.safeParse(formData.get("consent"));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  await prisma.user.update({ where: { id: user.id }, data: consentData() });
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Elimina la cuenta del paciente (la anonimiza). Pide la contraseña, o el email si entra con
 * Google, para que no alcance con encontrar una sesión abierta.
 */
export async function deleteAccount(_: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Tu sesión expiró." };
  if (isAdmin(user.role)) return { ok: false, message: "Las cuentas de administración se gestionan desde el panel." };
  const rl = await limit(`delete:${clientIp(await headers())}:${user.id}`, LIMITS.deleteAccount);
  if (!rl.ok) return { ok: false, message: tooManyMessage(rl.retryAfterSec) };

  const confirm = textField(formData, "confirm");
  if (user.passwordHash) {
    if (!(await verifyPassword(confirm, user.passwordHash)))
      return { ok: false, message: "La contraseña no es correcta." };
  } else if (confirm.trim().toLowerCase() !== user.email) {
    return { ok: false, message: "El email no coincide con el de tu cuenta." };
  }

  const released = await anonymizeUser(user);
  after(async () => {
    for (const slot of released) await offerReleasedSlot(slot).catch((e) => logError("lista de espera", e));
  });
  revalidatePath("/admin", "layout");
  await signOut({ redirectTo: "/ingresar?eliminada=1" });
  return null;
}
