"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { signIn, signOut } from "@/auth";
import { prisma } from "@/lib/db";
import { consentData, consentField } from "@/lib/consent";
import { hashPassword } from "@/lib/password";
import { getCurrentUser, revokeSessions } from "@/lib/session";
import { consumeToken } from "@/lib/tokens";
import { sendPasswordResetEmail, sendVerificationEmail } from "@/lib/account-emails";
import { clientIp, limit, LIMITS, tooManyMessage } from "@/lib/rate-limit";
import { CAPTCHA_ERROR, verifyCaptcha } from "@/lib/captcha";

export type FormState = { ok?: boolean; message?: string; errors?: Record<string, string> } | null;

function safeCallback(url: FormDataEntryValue | null) {
  const value = typeof url === "string" ? url : "";
  return value.startsWith("/") && !value.startsWith("//") ? value : "/mis-turnos";
}

export async function loginWithCredentials(_: FormState, formData: FormData): Promise<FormState> {
  try {
    await signIn("credentials", {
      email: formData.get("email"),
      password: formData.get("password"),
      redirectTo: safeCallback(formData.get("callbackUrl")),
    });
    return null;
  } catch (error) {
    if (error instanceof CredentialsSignin && error.code === "rate_limited") {
      return { ok: false, message: "Demasiados intentos. Esperá 15 minutos o recuperá tu contraseña." };
    }
    if (error instanceof AuthError) {
      return { ok: false, message: "Email o contraseña incorrectos." };
    }
    throw error; // redirección de Next
  }
}

export async function loginWithGoogle(formData: FormData) {
  await signIn("google", { redirectTo: safeCallback(formData.get("callbackUrl")) });
}

export async function logout() {
  await signOut({ redirectTo: "/" });
}

const registerSchema = z.object({
  name: z.string().trim().min(2, "Ingresá tu nombre completo."),
  email: z.string().trim().toLowerCase().email("Email inválido."),
  phone: z.string().trim().min(6, "Ingresá un teléfono de contacto."),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres."),
  consent: consentField,
});

export async function register(_: FormState, formData: FormData): Promise<FormState> {
  const ip = clientIp(await headers());
  const rl = await limit(`register:${ip}`, LIMITS.register);
  if (!rl.ok) return { ok: false, message: tooManyMessage(rl.retryAfterSec) };
  if (!(await verifyCaptcha(formData, ip))) return { ok: false, message: CAPTCHA_ERROR };
  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
    return { ok: false, message: "Revisá los datos marcados.", errors };
  }
  const { name, email, phone, password } = parsed.data;
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return {
      ok: false,
      message: existing.passwordHash
        ? "Ya existe una cuenta con ese email. Ingresá con tu contraseña."
        : "Ese email ya está registrado con Google. Ingresá con Google.",
    };
  }
  const user = await prisma.user.create({
    data: { name, email, phone, passwordHash: await hashPassword(password), role: "PATIENT", ...consentData() },
  });
  // Puede entrar enseguida, pero para reservar tiene que confirmar el email.
  after(() => sendVerificationEmail(user));
  try {
    await signIn("credentials", { email, password, redirectTo: safeCallback(formData.get("callbackUrl")) });
  } catch (error) {
    if (error instanceof AuthError) return { ok: false, message: "Cuenta creada. Ingresá con tus datos." };
    throw error;
  }
  return null;
}

// ── Verificación de email ──────────────────────────────────────────

export async function resendVerification(_: FormState): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Tu sesión expiró. Ingresá nuevamente." };
  if (user.emailVerified) return { ok: true, message: "Tu email ya está confirmado." };
  const rl = await limit(`resend:${clientIp(await headers())}:${user.id}`, LIMITS.resendVerification);
  if (!rl.ok) return { ok: false, message: tooManyMessage(rl.retryAfterSec) };
  const sent = await sendVerificationEmail(user);
  if (!sent)
    return { ok: false, message: "Ya te enviamos un email hace instantes. Esperá un minuto antes de pedir otro." };
  return { ok: true, message: `Te enviamos un email a ${user.email}. Revisá también la carpeta de spam.` };
}

// ── Recuperar contraseña ───────────────────────────────────────────

const forgotSchema = z.object({ email: z.string().trim().toLowerCase().email("Email inválido.") });

/** La respuesta es siempre la misma, exista o no la cuenta, para no revelar qué emails están registrados. */
export async function requestPasswordReset(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = forgotSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Ingresá un email válido.", errors: { email: "Email inválido." } };
  const { email } = parsed.data;
  const ip = clientIp(await headers());
  const rl = await limit(`forgot:${ip}`, LIMITS.forgotPassword);
  if (!rl.ok) return { ok: false, message: tooManyMessage(rl.retryAfterSec) };
  if (!(await verifyCaptcha(formData, ip))) return { ok: false, message: CAPTCHA_ERROR };
  // El envío corre después de responder: así el tiempo de respuesta tampoco delata la cuenta.
  after(async () => {
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) await sendPasswordResetEmail(user);
  });
  return {
    ok: true,
    message: `Si ${email} tiene una cuenta, te llegará un email con un enlace para elegir una contraseña nueva. Vence en 1 hora.`,
  };
}

const resetSchema = z
  .object({
    token: z.string().min(1),
    password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres."),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "Las contraseñas no coinciden." });

export async function resetPassword(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = resetSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
    return { ok: false, message: "Revisá los datos marcados.", errors };
  }
  const userId = await consumeToken(parsed.data.token, "RESET_PASSWORD");
  if (!userId) return { ok: false, message: "El enlace venció o ya se usó. Pedí uno nuevo." };
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { ok: false, message: "El enlace venció o ya se usó. Pedí uno nuevo." };
  await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash: await hashPassword(parsed.data.password),
      // Abrir el enlace prueba que es dueño del email.
      emailVerified: user.emailVerified ?? new Date(),
      ...revokeSessions,
    },
  });
  redirect("/ingresar?restablecida=1");
}
