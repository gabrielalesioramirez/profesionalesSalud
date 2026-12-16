"use client";

import { useActionState } from "react";
import type { Insurance } from "@/generated/prisma/client";
import { saveInsurance } from "@/actions/admin/catalog";
import { INSURANCE_KINDS, INSURANCE_KIND_LABEL } from "@/lib/constants";
import { Checkbox, Field, FormMessage, Input, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export function InsuranceForm({ insurance, onDoneHref }: { insurance?: Insurance; onDoneHref?: string }) {
  const [state, action] = useActionState(saveInsurance, null);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-[1fr_180px]">
      {insurance && <input type="hidden" name="id" value={insurance.id} />}
      <Field label="Nombre" error={state?.errors?.name}>
        <Input name="name" defaultValue={insurance?.name} required />
      </Field>
      <Field label="Tipo">
        <Select name="kind" defaultValue={insurance?.kind ?? "OBRA_SOCIAL"}>
          {INSURANCE_KINDS.map((k) => (
            <option key={k} value={k}>
              {INSURANCE_KIND_LABEL[k]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Condiciones" hint="Planes aceptados, coseguro, autorizaciones…" className="sm:col-span-2">
        <Textarea name="conditions" rows={2} defaultValue={insurance?.conditions ?? ""} />
      </Field>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
        <Checkbox name="active" label="Habilitada" defaultChecked={insurance?.active ?? true} />
        <SubmitButton size="sm">{insurance ? "Guardar" : "Agregar cobertura"}</SubmitButton>
        {onDoneHref && state?.ok && (
          <a href={onDoneHref} className="text-sm text-primary hover:underline">
            Cerrar
          </a>
        )}
        <FormMessage state={state} />
      </div>
    </form>
  );
}
