"use client";

import { useActionState } from "react";
import { addAvailabilityRule, addTimeOff } from "@/actions/admin/schedule";
import { WEEKDAYS } from "@/lib/constants";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

const ORDER = [1, 2, 3, 4, 5, 6, 0];

export function RuleForm({ professionalId }: { professionalId: string }) {
  const [state, action] = useActionState(addAvailabilityRule, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="professionalId" value={professionalId} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Días</legend>
        <div className="flex flex-wrap gap-1.5">
          {ORDER.map((d) => (
            <label
              key={d}
              className="cursor-pointer rounded-full border border-line bg-surface px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-white"
            >
              <input type="checkbox" name="weekdays" value={d} className="sr-only" />
              {WEEKDAYS[d].slice(0, 3)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Desde">
          <Input name="startTime" type="time" defaultValue="09:00" required />
        </Field>
        <Field label="Hasta">
          <Input name="endTime" type="time" defaultValue="13:00" required />
        </Field>
        <Field label="Intervalo (min)" hint="Cada cuánto empieza un turno.">
          <Input name="slotMinutes" type="number" min={5} step={5} defaultValue={60} required />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton size="sm">Agregar franja</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

export function TimeOffForm({ professionalId, today }: { professionalId: string; today: string }) {
  const [state, action] = useActionState(addTimeOff, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="professionalId" value={professionalId} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Desde (fecha)">
          <Input name="startDate" type="date" min={today} defaultValue={today} required />
        </Field>
        <Field label="Hasta (fecha)">
          <Input name="endDate" type="date" min={today} defaultValue={today} required />
        </Field>
        <Field label="Hora inicio" hint="Vacío = día completo">
          <Input name="startTime" type="time" />
        </Field>
        <Field label="Hora fin">
          <Input name="endTime" type="time" />
        </Field>
      </div>
      <Field label="Motivo">
        <Input name="reason" placeholder="Vacaciones, licencia, feriado, capacitación…" required />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton size="sm" variant="secondary">
          Agregar bloqueo
        </SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
