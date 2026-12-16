"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { textField } from "@/lib/form";
import { requireAdmin } from "@/lib/session";
import { isDateKey, isTimeKey, timeToMinutes, zonedDate, addDays } from "@/lib/time";
import type { FormState } from "@/actions/auth";

const ruleSchema = z
  .object({
    professionalId: z.string().min(1),
    weekdays: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Elegí al menos un día."),
    startTime: z.string().refine(isTimeKey, "Hora inválida."),
    endTime: z.string().refine(isTimeKey, "Hora inválida."),
    slotMinutes: z.coerce.number().int().min(5).max(480),
  })
  .refine((d) => timeToMinutes(d.endTime) > timeToMinutes(d.startTime), {
    message: "La hora de fin debe ser posterior a la de inicio.",
    path: ["endTime"],
  });

export async function addAvailabilityRule(_: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = ruleSchema.safeParse({
    ...Object.fromEntries(formData),
    weekdays: formData.getAll("weekdays"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const d = parsed.data;

  // Evita franjas superpuestas en el mismo día.
  const existing = await prisma.availabilityRule.findMany({
    where: { professionalId: d.professionalId, weekday: { in: d.weekdays } },
  });
  const s = timeToMinutes(d.startTime);
  const e = timeToMinutes(d.endTime);
  const clash = existing.find((r) => timeToMinutes(r.startTime) < e && timeToMinutes(r.endTime) > s);
  if (clash) return { ok: false, message: "La franja se superpone con otra ya cargada ese día." };

  await prisma.availabilityRule.createMany({
    data: d.weekdays.map((weekday) => ({
      professionalId: d.professionalId,
      weekday,
      startTime: d.startTime,
      endTime: d.endTime,
      slotMinutes: d.slotMinutes,
    })),
  });
  revalidatePath(`/admin/profesionales/${d.professionalId}/horarios`);
  return { ok: true, message: "Franja agregada." };
}

export async function deleteAvailabilityRule(formData: FormData) {
  const me = await requireAdmin();
  const rule = await prisma.$transaction(async (tx) => {
    const { id, ...data } = await tx.availabilityRule.delete({ where: { id: textField(formData, "id") } });
    await audit(tx, { actorId: me.id, action: "DELETED", entity: "AvailabilityRule", entityId: id, data });
    return data;
  });
  revalidatePath(`/admin/profesionales/${rule.professionalId}/horarios`);
}

const timeOffSchema = z.object({
  professionalId: z.string().min(1),
  startDate: z.string().refine(isDateKey, "Fecha de inicio inválida."),
  endDate: z.string().refine(isDateKey, "Fecha de fin inválida."),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  reason: z.string().trim().min(2, "Indicá el motivo."),
});

export async function addTimeOff(_: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = timeOffSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const d = parsed.data;

  // Sin horas = días completos (hasta el final del día de fin).
  const partial = isTimeKey(d.startTime) && isTimeKey(d.endTime);
  const start = zonedDate(d.startDate, partial ? d.startTime! : "00:00");
  const end = partial ? zonedDate(d.endDate, d.endTime!) : zonedDate(addDays(d.endDate, 1), "00:00");
  if (end <= start) return { ok: false, message: "El fin del bloqueo debe ser posterior al inicio." };

  await prisma.timeOff.create({ data: { professionalId: d.professionalId, start, end, reason: d.reason } });

  const affected = await prisma.appointment.count({
    where: {
      professionalId: d.professionalId,
      status: { in: ["PENDING", "CONFIRMED"] },
      start: { lt: end },
      end: { gt: start },
    },
  });
  revalidatePath(`/admin/profesionales/${d.professionalId}/horarios`);
  return {
    ok: true,
    message: affected
      ? `Bloqueo agregado. Atención: hay ${affected} turno(s) ya reservados en ese período; revisalos en la agenda.`
      : "Bloqueo agregado.",
  };
}

export async function deleteTimeOff(formData: FormData) {
  const me = await requireAdmin();
  const t = await prisma.$transaction(async (tx) => {
    const off = await tx.timeOff.delete({ where: { id: textField(formData, "id") } });
    // El motivo no se copia: es texto libre y puede ser una licencia médica.
    const data = { professionalId: off.professionalId, start: off.start.toISOString(), end: off.end.toISOString() };
    await audit(tx, { actorId: me.id, action: "DELETED", entity: "TimeOff", entityId: off.id, data });
    return off;
  });
  revalidatePath(`/admin/profesionales/${t.professionalId}/horarios`);
}
