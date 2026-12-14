"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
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
