"use client";

import { useActionState } from "react";
import { saveSettings } from "@/actions/admin/settings";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export function SettingsForm({ maxConcurrentPatients }: { maxConcurrentPatients: number }) {
  const [state, action] = useActionState(saveSettings, null);
  return (
    <form action={action} className="space-y-5">
      <Field
        label="Pacientes por turno en el consultorio"
        hint="Cuántos pacientes pueden estar en el local al mismo tiempo, sumando todos los profesionales. 0 = sin límite."
      >
        <Input
          name="maxConcurrentPatients"
          type="number"
          min={0}
          max={500}
          defaultValue={maxConcurrentPatients}
          className="max-w-40"
          required
        />
      </Field>
      <div className="flex flex-wrap items-center gap-4">
        <SubmitButton>Guardar</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
