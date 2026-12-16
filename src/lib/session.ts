import "server-only";
import type { Role } from "@/generated/prisma/client";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

/**
 * Devuelve el usuario actual leído de la base (el rol en la base es la
 * fuente de verdad, no el que quedó guardado en la cookie).
 * Si la versión de sesión del JWT no coincide con la de la base (cambió la
 * contraseña o el rol), la sesión se considera cerrada.
 */
export async function getCurrentUser() {
  const session = await auth();
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: { professional: true, insurance: true },
  });
  if (!user || user.sessionVersion !== session.user.sessionVersion) return null;
  return user;
}

/** Fragmento de `data` para Prisma que cierra todas las sesiones abiertas de una cuenta. */
export const revokeSessions = { sessionVersion: { increment: 1 } } as const;

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export function isAdmin(role: Role | undefined | null) {
  return role === "ADMIN";
}

export async function requireUser(callbackUrl = "/mis-turnos") {
  const user = await getCurrentUser();
  if (!user) redirect(`/ingresar?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  return user;
}

/** Solo pacientes: las cuentas de administración no reservan turnos. */
export async function requirePatient(callbackUrl = "/mis-turnos") {
  const user = await requireUser(callbackUrl);
  if (isAdmin(user.role)) redirect("/admin");
  return user;
}

/** Cuenta de administración del consultorio (recepción y profesionales con acceso). */
export async function requireAdmin(callbackUrl = "/admin") {
  const user = await requireUser(callbackUrl);
  if (!isAdmin(user.role)) redirect("/");
  return user;
}
