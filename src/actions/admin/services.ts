"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { textField } from "@/lib/form";
import { requireAdmin } from "@/lib/session";
import { MODALITIES } from "@/lib/constants";
import { slugify } from "@/lib/format";
import type { FormState } from "@/actions/auth";
import { checkbox, zodState } from "./_shared";

const schema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Nombre requerido."),
  category: z.string().trim().min(2, "Categoría requerida."),
  description: z.string().trim().min(10, "Escribí una descripción breve (mín. 10 caracteres)."),
  durationMin: z.coerce.number().int().min(10, "Mínimo 10 minutos.").max(480),
  capacity: z.coerce.number().int().min(1, "Al menos 1 paciente.").max(100),
  modality: z.enum(MODALITIES),
  price: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? Number(v) : null))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Precio inválido."),
  sortOrder: z.coerce.number().int().default(0),
});

export async function saveService(_: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return zodState(parsed.error);
  const { id, ...data } = parsed.data;
  const active = checkbox(formData.get("active"));

  let slug = slugify(data.name);
  const clash = await prisma.service.findFirst({ where: { slug, NOT: id ? { id } : undefined } });
  if (clash) slug = `${slug}-${Date.now().toString(36)}`;

  if (id) {
    await prisma.service.update({ where: { id }, data: { ...data, active, slug } });
  } else {
    await prisma.service.create({ data: { ...data, active, slug } });
  }
  revalidatePath("/", "layout");
  redirect("/admin/servicios?ok=guardado");
}

export async function toggleService(formData: FormData) {
  await requireAdmin();
  const id = textField(formData, "id");
  const svc = await prisma.service.findUniqueOrThrow({ where: { id } });
  await prisma.service.update({ where: { id }, data: { active: !svc.active } });
  revalidatePath("/", "layout");
}

export async function deleteService(formData: FormData) {
  const me = await requireAdmin();
  const id = textField(formData, "id");
  const count = await prisma.appointment.count({ where: { serviceId: id } });
  if (count > 0) redirect("/admin/servicios?error=con-turnos");
  await prisma.$transaction(async (tx) => {
    const { name } = await tx.service.delete({ where: { id } });
    await audit(tx, { actorId: me.id, action: "DELETED", entity: "Service", entityId: id, data: { name } });
  });
  revalidatePath("/", "layout");
  redirect("/admin/servicios?ok=eliminado");
}
