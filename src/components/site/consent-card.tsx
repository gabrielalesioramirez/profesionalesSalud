"use client";

import { useActionState } from "react";
import { acceptConsent } from "@/actions/profile";
import { Card } from "@/components/ui/card";
import { ConsentCheckbox } from "@/components/ui/consent-checkbox";
import { FormMessage } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

/** Para cuentas sin la versión vigente aceptada: las de Google y las que aceptaron una anterior. */
export function ConsentCard() {
  const [state, action] = useActionState(acceptConsent, null);
  return (
    <Card className="p-6">
      <form action={action} className="space-y-4">
        <h2 className="text-2xl">Antes de reservar, necesitamos tu consentimiento</h2>
        <ConsentCheckbox />
        <FormMessage state={state} />
        <SubmitButton pendingText="Guardando…">Aceptar y continuar</SubmitButton>
      </form>
    </Card>
  );
}
