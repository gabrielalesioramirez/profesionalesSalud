"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import type { FormState } from "@/actions/auth";

const schema = z.object({
  maxConcurrentPatients: z.coerce
    .number()
    .int("Ingresá un número entero.")
    .min(0, "No puede ser negativo.")
    .max(500, "Revisá el número."),
});

export async function saveSettings(_: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const data = parsed.data;
  await prisma.clinicSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: data.maxConcurrentPatients
      ? `Listo: como máximo ${data.maxConcurrentPatients} pacientes a la vez en el consultorio.`
      : "Listo: sin límite de pacientes simultáneos.",
  };
}
