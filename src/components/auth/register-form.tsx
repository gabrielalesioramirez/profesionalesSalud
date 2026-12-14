"use client";

import { useActionState } from "react";
import { register } from "@/actions/auth";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export function RegisterForm({ callbackUrl }: { callbackUrl: string }) {
  const [state, action] = useActionState(register, null);
  const e = state?.errors ?? {};
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <Field label="Nombre y apellido" error={e.name}>
        <Input name="name" autoComplete="name" required />
      </Field>
      <Field label="Email" error={e.email}>
        <Input name="email" type="email" autoComplete="email" required />
      </Field>
      <Field label="Teléfono / WhatsApp" error={e.phone} hint="Lo usamos solo para avisos sobre tus turnos.">
        <Input name="phone" type="tel" autoComplete="tel" required />
      </Field>
      <Field label="Contraseña" error={e.password} hint="Mínimo 8 caracteres.">
        <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <FormMessage state={state} />
      <SubmitButton className="w-full" pendingText="Creando cuenta…">
        Crear cuenta
      </SubmitButton>
    </form>
  );
}
