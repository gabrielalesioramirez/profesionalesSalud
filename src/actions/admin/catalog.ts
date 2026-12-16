"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { textField } from "@/lib/form";
import { requireAdmin } from "@/lib/session";
import { saveUpload } from "@/lib/uploads";
import { offerNextSlotToEntry } from "@/lib/waitlist";
import { GALLERY_CATEGORIES, INSURANCE_KINDS, WAITLIST_STATUSES } from "@/lib/constants";
import type { FormState } from "@/actions/auth";
import { checkbox, discardUpload, zodState } from "./_shared";

// ── Coberturas ─────────────────────────────────────────────────────
const insuranceSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Nombre requerido."),
  kind: z.enum(INSURANCE_KINDS),
  conditions: z.string().trim().max(500).optional(),
});

export async function saveInsurance(_: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = insuranceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return zodState(parsed.error);
  const { id, ...data } = parsed.data;
  const clash = await prisma.insurance.findFirst({ where: { name: data.name, NOT: id ? { id } : undefined } });
  if (clash) return { ok: false, message: "Ya existe una cobertura con ese nombre." };
  const payload = { ...data, conditions: data.conditions || null, active: checkbox(formData.get("active")) };
  if (id) await prisma.insurance.update({ where: { id }, data: payload });
  else await prisma.insurance.create({ data: payload });
  revalidatePath("/", "layout");
  return { ok: true, message: id ? "Cobertura actualizada." : "Cobertura agregada." };
}

export async function deleteInsurance(formData: FormData) {
  const me = await requireAdmin();
  await prisma.$transaction(async (tx) => {
    const { id, name } = await tx.insurance.delete({ where: { id: textField(formData, "id") } });
    await audit(tx, { actorId: me.id, action: "DELETED", entity: "Insurance", entityId: id, data: { name } });
  });
  revalidatePath("/", "layout");
}

// ── Galería ────────────────────────────────────────────────────────
const gallerySchema = z.object({
  caption: z.string().trim().min(2, "Agregá una descripción."),
  category: z.enum(GALLERY_CATEGORIES),
  url: z.string().trim().optional(),
  sortOrder: z.coerce.number().int().default(0),
});

export async function addGalleryImage(_: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = gallerySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return zodState(parsed.error);
  let url: string | null;
  try {
    url = (await saveUpload(formData.get("file") as File | null)) ?? (parsed.data.url || null);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  discardUpload(url); // corre al final: si la fila no llegó a guardarse, el archivo no queda suelto
  if (!url) return { ok: false, message: "Subí un archivo o pegá la URL de una imagen." };
  await prisma.galleryImage.create({
    data: { url, caption: parsed.data.caption, category: parsed.data.category, sortOrder: parsed.data.sortOrder },
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Imagen agregada." };
}

export async function updateGalleryImage(formData: FormData) {
  await requireAdmin();
  const id = textField(formData, "id");
  const parsed = gallerySchema.omit({ url: true }).parse(Object.fromEntries(formData));
  await prisma.galleryImage.update({ where: { id }, data: parsed });
  revalidatePath("/", "layout");
}

export async function deleteGalleryImage(formData: FormData) {
  const me = await requireAdmin();
  const url = await prisma.$transaction(async (tx) => {
    const { id, caption, url } = await tx.galleryImage.delete({ where: { id: textField(formData, "id") } });
    await audit(tx, {
      actorId: me.id,
      action: "DELETED",
      entity: "GalleryImage",
      entityId: id,
      data: { name: caption },
    });
    return url;
  });
  discardUpload(url);
  revalidatePath("/", "layout");
}

// ── Lista de espera ────────────────────────────────────────────────
export async function setWaitlistStatus(formData: FormData) {
  const me = await requireAdmin();
  const status = z.enum(WAITLIST_STATUSES).parse(formData.get("status"));
  const id = textField(formData, "id");
  const entry = await prisma.waitlistEntry.findUniqueOrThrow({ where: { id } });
  // Reabrir un pedido que nunca confirmó su email no lo habilita para recibir avisos.
  const next = status !== "CLOSED" && entry.confirmTokenHash ? "PENDING_CONFIRMATION" : status;
  await prisma.$transaction([
    prisma.waitlistEntry.update({
      where: { id },
      data: { status: next, closedAt: next === "CLOSED" ? new Date() : null },
    }),
    audit(prisma, {
      actorId: me.id,
      action: "WAITLIST_STATUS",
      entity: "WaitlistEntry",
      entityId: id,
      data: { from: entry.status, to: next },
    }),
  ]);
  revalidatePath("/admin/lista-espera");
}

/** Aviso manual: ofrece al pedido el próximo turno libre por email y WhatsApp. */
export async function offerToWaitlistEntry(_: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const result = await offerNextSlotToEntry(textField(formData, "id"));
  revalidatePath("/admin", "layout");
  return result;
}

export async function deleteWaitlistEntry(formData: FormData) {
  const me = await requireAdmin();
  await prisma.$transaction(async (tx) => {
    const { id, status } = await tx.waitlistEntry.delete({ where: { id: textField(formData, "id") } });
    await audit(tx, { actorId: me.id, action: "DELETED", entity: "WaitlistEntry", entityId: id, data: { status } });
  });
  revalidatePath("/admin/lista-espera");
}
