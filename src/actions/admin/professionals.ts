"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { saveUpload } from "@/lib/uploads";
import type { FormState } from "@/actions/auth";
import { checkbox, zodState } from "./_shared";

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
async function revokeAccess(userId: string, currentUserId: string) {
  if (userId === currentUserId) return "No podés quitarte el acceso a vos mismo.";
  const admins = await prisma.user.count({ where: { role: "ADMIN" } });
  if (admins <= 1) return "Debe quedar al menos una cuenta con acceso al panel.";
  await prisma.user.update({ where: { id: userId }, data: { role: "PATIENT" } });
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
  const finalPhoto = uploaded ?? (photoUrl || null);

  const previous = id ? await prisma.professional.findUnique({ where: { id }, select: { userId: true } }) : null;

  // Cuenta de acceso al panel (opcional). Quien tenga acceso es ADMIN y no puede reservar turnos.
  let userId: string | null | undefined = undefined;
  if (loginEmail) {
    const existing = await prisma.user.findUnique({ where: { email: loginEmail }, include: { professional: true } });
    if (existing?.professional && existing.professional.id !== id) {
      return { ok: false, message: "Ese email ya está vinculado a otro profesional.", errors: { loginEmail: "En uso." } };
    }
    if (existing) {
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          role: "ADMIN",
          ...(loginPassword ? { passwordHash: await bcrypt.hash(loginPassword, 10) } : {}),
        },
      });
      userId = existing.id;
    } else {
      if (!loginPassword) {
        return { ok: false, message: "Definí una contraseña inicial para la nueva cuenta.", errors: { loginPassword: "Requerida." } };
      }
      const created = await prisma.user.create({
        data: { email: loginEmail, name: data.name, role: "ADMIN", passwordHash: await bcrypt.hash(loginPassword, 10) },
      });
      userId = created.id;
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
  revalidatePath("/", "layout");
  redirect("/admin/profesionales?ok=guardado");
}

export async function toggleProfessional(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id"));
  const p = await prisma.professional.findUniqueOrThrow({ where: { id } });
  await prisma.professional.update({ where: { id }, data: { active: !p.active } });
  revalidatePath("/", "layout");
}

export async function deleteProfessional(formData: FormData) {
  const me = await requireAdmin();
  const id = String(formData.get("id"));
  const count = await prisma.appointment.count({ where: { professionalId: id } });
  if (count > 0) redirect("/admin/profesionales?error=con-turnos");
  const pro = await prisma.professional.findUniqueOrThrow({ where: { id } });
  if (pro.userId) {
    const error = await revokeAccess(pro.userId, me.id);
    if (error) redirect("/admin/profesionales?error=acceso");
  }
  await prisma.professional.delete({ where: { id } });
  revalidatePath("/", "layout");
  redirect("/admin/profesionales?ok=eliminado");
}
