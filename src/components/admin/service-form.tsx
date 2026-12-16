"use client";

import { useActionState } from "react";
import type { Service } from "@/generated/prisma/client";
import { saveService } from "@/actions/admin/services";
import { MODALITIES, MODALITY_LABEL } from "@/lib/constants";
import { Checkbox, Field, FormMessage, Input, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export function ServiceForm({ service, categories }: { service?: Service; categories: string[] }) {
  const [state, action] = useActionState(saveService, null);
  const e = state?.errors ?? {};
  return (
    <form action={action} className="grid gap-5 sm:grid-cols-2">
      {service && <input type="hidden" name="id" value={service.id} />}
      <Field label="Nombre" error={e.name} className="sm:col-span-2">
        <Input name="name" defaultValue={service?.name} required />
      </Field>
      <Field label="Categoría" error={e.category} hint="Agrupa los servicios en el sitio (ej.: Kinesiología).">
        <Input name="category" defaultValue={service?.category} list="categories" required />
        <datalist id="categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
      <Field label="Modalidad" error={e.modality}>
        <Select name="modality" defaultValue={service?.modality ?? "IN_PERSON"}>
          {MODALITIES.map((m) => (
            <option key={m} value={m}>
              {MODALITY_LABEL[m]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Duración (minutos)" error={e.durationMin}>
        <Input name="durationMin" type="number" min={10} step={5} defaultValue={service?.durationMin ?? 60} required />
      </Field>
      <Field
        label="Pacientes por turno (cupo)"
        error={e.capacity}
        hint="1 = individual. 2 o más = sesión grupal que comparten el mismo horario."
      >
        <Input name="capacity" type="number" min={1} max={100} defaultValue={service?.capacity ?? 1} required />
      </Field>
      <Field label="Precio orientativo (opcional)" error={e.price} hint="En pesos. Vacío = no se publica.">
        <Input name="price" type="number" min={0} step={500} defaultValue={service?.price ?? ""} />
      </Field>
      <Field label="Orden" hint="Menor número = aparece primero.">
        <Input name="sortOrder" type="number" defaultValue={service?.sortOrder ?? 0} />
      </Field>
      <Field label="Descripción" error={e.description} className="sm:col-span-2">
        <Textarea name="description" rows={3} defaultValue={service?.description} required />
      </Field>
      <div className="sm:col-span-2">
        <Checkbox name="active" label="Activo (visible y reservable)" defaultChecked={service?.active ?? true} />
      </div>
      <div className="flex items-center gap-4 sm:col-span-2">
        <SubmitButton>{service ? "Guardar cambios" : "Crear servicio"}</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
