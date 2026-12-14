"use server";

import { AuthError } from "next-auth";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { signIn, signOut } from "@/auth";
import { prisma } from "@/lib/db";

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
});

export async function register(_: FormState, formData: FormData): Promise<FormState> {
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
  await prisma.user.create({
    data: { name, email, phone, passwordHash: await bcrypt.hash(password, 10), role: "PATIENT" },
  });
  try {
    await signIn("credentials", { email, password, redirectTo: safeCallback(formData.get("callbackUrl")) });
  } catch (error) {
    if (error instanceof AuthError) return { ok: false, message: "Cuenta creada. Ingresá con tus datos." };
    throw error;
  }
  return null;
}
