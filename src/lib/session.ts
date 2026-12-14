import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

/**
 * Devuelve el usuario actual leído de la base (el rol en la base es la
 * fuente de verdad, no el que quedó guardado en la cookie).
 */
export async function getCurrentUser() {
  const session = await auth();
  if (!session?.user?.id) return null;
  return prisma.user.findUnique({
    where: { id: session.user.id },
    include: { professional: true, insurance: true },
  });
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export function isAdmin(role: string | undefined | null) {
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
