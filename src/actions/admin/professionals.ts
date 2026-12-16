"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/client";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { textField } from "@/lib/form";
import { hashPassword } from "@/lib/password";
import { requireAdmin, revokeSessions } from "@/lib/session";
import { ACTIVE_WAITLIST } from "@/lib/waitlist";
import { saveUpload } from "@/lib/uploads";
import type { FormState } from "@/actions/auth";
import { checkbox, discardUpload, zodState } from "./_shared";

const schema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(3, "Nombre requerido."),
  title: z.string().trim().min(3, "Título requerido."),
  license: z.string().trim().min(2, "Matrícula requerida."),
  specialty: z.string().trim().min(3, "Especialidad requerida."),
  bio: z.string().trim().min(10, "Escribí una bio breve."),
  photoUrl: z.string().trim().optional(),
  sortOrder: z.coerce.number().int().default(0),
  loginEmail: z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .refine((v) => !v || z.string().email().safeParse(v).success, "Email inválido."),
  loginPassword: z
    .string()
    .optional()
    .refine((v) => !v || v.length >= 8, "La contraseña debe tener 8 caracteres o más."),
});

/**
 * Quita el acceso al panel de una cuenta (vuelve a ser paciente).
 * Nunca deja al consultorio sin administradores ni deja afuera a quien está operando.
 */
async function checkRevoke(userId: string, currentUserId: string) {
  if (userId === currentUserId) return "No podés quitarte el acceso a vos mismo.";
  const admins = await prisma.user.count({ where: { role: "ADMIN" } });
  if (admins <= 1) return "Debe quedar al menos una cuenta con acceso al panel.";
  return null;
}

async function revokeAccess(userId: string, currentUserId: string) {
  const error = await checkRevoke(userId, currentUserId);
  if (error) return error;
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { role: "PATIENT", ...revokeSessions } }),
    audit(prisma, { actorId: currentUserId, action: "ACCESS_REVOKED", entity: "User", entityId: userId }),
  ]);
  return null;
}

type ExistingUser = { id: string; role: Role; emailVerified: Date | null };

/**
 * Da acceso al panel a una cuenta que ya existe.
 * - Si tiene turnos activos como paciente, no se promueve (un ADMIN no puede tener reservas).
 * - Si el email no está verificado, cualquiera pudo haberla registrado antes que el profesional:
 *   se exige una contraseña nueva, se reemplaza la anterior y se cierran sus sesiones.
 * Devuelve un FormState de error o null si se pudo.
 */
async function grantAccessToExisting(
  existing: ExistingUser,
  loginPassword: string | undefined,
  currentUserId: string,
): Promise<FormState> {
  const activeAppointments = await prisma.appointment.count({
    where: { patientId: existing.id, status: { in: ["PENDING", "CONFIRMED"] }, start: { gt: new Date() } },
  });
  if (activeAppointments > 0) {
    const msg = `Esa cuenta tiene ${activeAppointments} turno(s) activo(s) como paciente. Cancelalos o usá otro email para el acceso al panel.`;
    return { ok: false, message: msg, errors: { loginEmail: "Tiene turnos como paciente." } };
  }
  if (!existing.emailVerified && !loginPassword) {
    const msg =
      "Esa cuenta existe pero su email no está verificado. Definí una contraseña nueva: la anterior se descarta.";
    return { ok: false, message: msg, errors: { loginPassword: "Requerida para esta cuenta." } };
  }
  await prisma.$transaction([
    prisma.user.update({
      where: { id: existing.id },
      data: {
        role: "ADMIN",
        // La cuenta queda bajo una contraseña que eligió el consultorio: se la da por verificada.
        emailVerified: existing.emailVerified ?? new Date(),
        ...(loginPassword ? { passwordHash: await hashPassword(loginPassword) } : {}),
        // Cambió el rol o la contraseña: se cierran las sesiones abiertas.
        ...(existing.role !== "ADMIN" || loginPassword ? revokeSessions : {}),
      },
    }),
    // Un ADMIN no reserva: se cierran sus pedidos en lista de espera.
    prisma.waitlistEntry.updateMany({
      where: { userId: existing.id, status: { in: ACTIVE_WAITLIST } },
      data: { status: "CLOSED", closedAt: new Date() },
    }),
    audit(prisma, {
      actorId: currentUserId,
      action: "ACCESS_GRANTED",
      entity: "User",
      entityId: existing.id,
      data: { newAccount: false, newPassword: !!loginPassword },
    }),
  ]);
  return null;
}

export async function saveProfessional(_: FormState, formData: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return zodState(parsed.error);
  const { id, loginEmail, loginPassword, photoUrl, ...data } = parsed.data;
  const serviceIds = formData.getAll("serviceIds").map(String);
  const active = checkbox(formData.get("active"));

  let uploaded: string | null = null;
  try {
    uploaded = await saveUpload(formData.get("photo") as File | null);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  discardUpload(uploaded); // corre al final: si algo falla y no se guarda, el archivo no queda suelto
  const finalPhoto = uploaded ?? (photoUrl || null);

  const previous = id
    ? await prisma.professional.findFirst({ where: { id, deletedAt: null }, select: { userId: true, photoUrl: true } })
    : null;
  if (id && !previous) return { ok: false, message: "Ese profesional ya no existe." };

  // Cuenta de acceso al panel (opcional). Quien tenga acceso es ADMIN y no puede reservar turnos.
  const existing = loginEmail
    ? await prisma.user.findUnique({ where: { email: loginEmail }, include: { professional: true } })
    : null;
  if (existing?.professional && existing.professional.id !== id) {
    return { ok: false, message: "Ese email ya está vinculado a otro profesional.", errors: { loginEmail: "En uso." } };
  }
  // Si se cambia o quita la cuenta vinculada, se valida antes de escribir nada.
  const nextUserId = loginEmail ? (existing?.id ?? "nueva") : id ? null : undefined;
  if (previous?.userId && nextUserId !== undefined && previous.userId !== nextUserId) {
    const error = await checkRevoke(previous.userId, me.id);
    if (error) return { ok: false, message: error, errors: { loginEmail: error } };
  }

  let userId: string | null | undefined = undefined;
  if (loginEmail) {
    if (existing && existing.id === previous?.userId) {
      // Misma cuenta ya vinculada: solo se cambia la contraseña si se cargó una.
      if (loginPassword) {
        await prisma.$transaction([
          prisma.user.update({
            where: { id: existing.id },
            data: { passwordHash: await hashPassword(loginPassword), ...revokeSessions },
          }),
          audit(prisma, { actorId: me.id, action: "ACCESS_PASSWORD", entity: "User", entityId: existing.id }),
        ]);
      }
      userId = existing.id;
    } else if (existing) {
      const error = await grantAccessToExisting(existing, loginPassword, me.id);
      if (error) return error;
      userId = existing.id;
    } else {
      if (!loginPassword) {
        return {
          ok: false,
          message: "Definí una contraseña inicial para la nueva cuenta.",
          errors: { loginPassword: "Requerida." },
        };
      }
      const passwordHash = await hashPassword(loginPassword);
      userId = await prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email: loginEmail,
            name: data.name,
            role: "ADMIN",
            passwordHash,
            emailVerified: new Date(), // creada desde el panel
          },
        });
        await audit(tx, {
          actorId: me.id,
          action: "ACCESS_GRANTED",
          entity: "User",
          entityId: created.id,
          data: { newAccount: true, newPassword: true },
        });
        return created.id;
      });
    }
  } else if (id) {
    userId = null; // se desvincula la cuenta
  }

  if (previous?.userId && previous.userId !== userId) {
    const error = await revokeAccess(previous.userId, me.id);
    if (error) return { ok: false, message: error, errors: { loginEmail: error } };
  }

  const payload = { ...data, active, photoUrl: finalPhoto, ...(userId !== undefined ? { userId } : {}) };
  const services = { create: serviceIds.map((serviceId) => ({ serviceId })) };

  if (id) {
    await prisma.$transaction([
      prisma.professionalService.deleteMany({ where: { professionalId: id } }),
      prisma.professional.update({ where: { id }, data: { ...payload, services } }),
    ]);
  } else {
    await prisma.professional.create({ data: { ...payload, services } });
  }
  discardUpload(previous?.photoUrl);
  revalidatePath("/", "layout");
  redirect("/admin/profesionales?ok=guardado");
}

export async function toggleProfessional(formData: FormData) {
  await requireAdmin();
  const id = textField(formData, "id");
  const p = await prisma.professional.findFirstOrThrow({ where: { id, deletedAt: null } });
  await prisma.professional.update({ where: { id }, data: { active: !p.active } });
  revalidatePath("/", "layout");
}

/**
 * Sin turnos, se borra de verdad. Con historial, el borrado es lógico: sale del sitio
 * y del panel, pero sus turnos (historia clínica) se conservan con su nombre.
 */
export async function deleteProfessional(formData: FormData) {
  const me = await requireAdmin();
  const id = textField(formData, "id");
  const pro = await prisma.professional.findFirstOrThrow({ where: { id, deletedAt: null } });
  const upcoming = await prisma.appointment.count({
    where: { professionalId: id, status: { in: ["PENDING", "CONFIRMED"] }, end: { gt: new Date() } },
  });
  if (upcoming > 0) redirect("/admin/profesionales?error=con-turnos");
  if (pro.userId) {
    const error = await revokeAccess(pro.userId, me.id);
    if (error) redirect("/admin/profesionales?error=acceso");
  }
  const history = await prisma.appointment.count({ where: { professionalId: id } });
  const log = audit(prisma, {
    actorId: me.id,
    action: "DELETED",
    entity: "Professional",
    entityId: id,
    data: { name: pro.name, kept: history > 0 },
  });
  if (history === 0) {
    await prisma.$transaction([prisma.professional.delete({ where: { id } }), log]);
  } else {
    await prisma.$transaction([
      prisma.professional.update({
        where: { id },
        data: { active: false, deletedAt: new Date(), userId: null, photoUrl: null },
      }),
      // Sin horarios ni servicios no se generan turnos ni avisos a su nombre.
      prisma.availabilityRule.deleteMany({ where: { professionalId: id } }),
      prisma.professionalService.deleteMany({ where: { professionalId: id } }),
      // Quienes lo esperaban pasan a "cualquier profesional", igual que al borrarlo del todo.
      prisma.waitlistEntry.updateMany({
        where: { professionalId: id, status: { not: "CLOSED" } },
        data: { professionalId: null },
      }),
      log,
    ]);
  }
  discardUpload(pro.photoUrl);
  revalidatePath("/", "layout");
  redirect("/admin/profesionales?ok=eliminado");
}
