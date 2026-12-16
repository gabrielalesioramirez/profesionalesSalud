"use client";

import { useActionState } from "react";
import { updateProfile } from "@/actions/profile";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export function ProfileForm({
  user,
  insurances,
}: {
  user: {
    name: string;
    email: string;
    phone: string | null;
    insuranceId: string | null;
    insuranceNumber: string | null;
    notes: string | null;
  };
  insurances: { id: string; name: string }[];
}) {
  const [state, action] = useActionState(updateProfile, null);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <Field label="Nombre y apellido">
        <Input name="name" defaultValue={user.name} required />
      </Field>
      <Field label="Email" hint="El email no se puede modificar.">
        <Input value={user.email} disabled readOnly />
      </Field>
      <Field label="Teléfono / WhatsApp">
        <Input name="phone" type="tel" defaultValue={user.phone ?? ""} />
      </Field>
      <Field label="Cobertura">
        <Select name="insuranceId" defaultValue={user.insuranceId ?? ""}>
          <option value="">Sin cobertura</option>
          {insurances.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Nº de afiliado" className="sm:col-span-2">
        <Input name="insuranceNumber" defaultValue={user.insuranceNumber ?? ""} />
      </Field>
      <Field
        label="Notas y preferencias"
        hint="Ej.: horarios que te quedan cómodos, alergias, indicaciones médicas."
        className="sm:col-span-2"
      >
        <Textarea name="notes" defaultValue={user.notes ?? ""} />
      </Field>
      <div className="flex items-center gap-4 sm:col-span-2">
        <SubmitButton>Guardar cambios</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
