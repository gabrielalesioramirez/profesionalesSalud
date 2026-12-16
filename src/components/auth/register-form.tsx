"use client";

import { useActionState } from "react";
import { register } from "@/actions/auth";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { ConsentCheckbox } from "@/components/ui/consent-checkbox";
import { Captcha } from "@/components/ui/captcha";

export function RegisterForm({ callbackUrl, captchaSiteKey }: { callbackUrl: string; captchaSiteKey: string | null }) {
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
      <ConsentCheckbox error={e.consent} />
      <Captcha siteKey={captchaSiteKey} resetKey={state} />
      <FormMessage state={state} />
      <SubmitButton className="w-full" pendingText="Creando cuenta…">
        Crear cuenta
      </SubmitButton>
    </form>
  );
}
