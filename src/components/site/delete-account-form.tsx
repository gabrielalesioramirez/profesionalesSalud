"use client";

import { useActionState } from "react";
import { deleteAccount } from "@/actions/profile";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { Field, FormMessage, Input } from "@/components/ui/field";

export function DeleteAccountForm({ hasPassword }: { hasPassword: boolean }) {
  const [state, action] = useActionState(deleteAccount, null);
  return (
    <form action={action} className="space-y-4">
      <Field
        label={hasPassword ? "Para confirmar, ingresá tu contraseña" : "Para confirmar, escribí el email de tu cuenta"}
      >
        <Input
          name="confirm"
          type={hasPassword ? "password" : "email"}
          autoComplete={hasPassword ? "current-password" : "off"}
          required
        />
      </Field>
      <FormMessage state={state} />
      <ConfirmSubmit message="¿Eliminar tu cuenta? No se puede deshacer." variant="danger">
        Eliminar mi cuenta
      </ConfirmSubmit>
    </form>
  );
}
