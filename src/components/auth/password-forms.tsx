"use client";

import { useActionState } from "react";
import { requestPasswordReset, resendVerification, resetPassword } from "@/actions/auth";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Captcha } from "@/components/ui/captcha";

export function ForgotPasswordForm({ captchaSiteKey }: { captchaSiteKey: string | null }) {
  const [state, action] = useActionState(requestPasswordReset, null);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="space-y-4">
      <Field label="Email de tu cuenta" error={state?.errors?.email}>
        <Input name="email" type="email" autoComplete="email" required />
      </Field>
      <Captcha siteKey={captchaSiteKey} resetKey={state} />
      <FormMessage state={state} />
      <SubmitButton className="w-full" pendingText="Enviando…">
        Enviarme el enlace
      </SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPassword, null);
  const e = state?.errors ?? {};
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <Field label="Contraseña nueva" hint="Mínimo 8 caracteres." error={e.password}>
        <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <Field label="Repetila" error={e.confirm}>
        <Input name="confirm" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <FormMessage state={state} />
      <SubmitButton className="w-full" pendingText="Guardando…">
        Guardar contraseña
      </SubmitButton>
    </form>
  );
}

/** Botón "Reenviar email" para cuentas sin email confirmado. */
export function ResendVerificationButton() {
  const [state, action] = useActionState(resendVerification, null);
  return (
    <form action={action} className="space-y-3">
      <SubmitButton variant="secondary" size="sm" pendingText="Enviando…">
        Reenviar email
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
