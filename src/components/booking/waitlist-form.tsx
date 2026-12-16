"use client";

import { useActionState, useState } from "react";
import { joinWaitlist } from "@/actions/booking";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { ConsentCheckbox } from "@/components/ui/consent-checkbox";
import { Captcha } from "@/components/ui/captcha";

export function WaitlistForm({
  serviceId,
  professionalId,
  preferredDate,
  defaults,
  openByDefault = false,
  captchaSiteKey = null,
}: {
  serviceId: string;
  professionalId?: string;
  preferredDate?: string;
  defaults: { name: string; email: string; phone: string };
  openByDefault?: boolean;
  /** Solo para quien se anota sin cuenta. */
  captchaSiteKey?: string | null;
}) {
  const [open, setOpen] = useState(openByDefault);
  const [state, action] = useActionState(joinWaitlist, null);

  if (state?.ok) return <FormMessage state={state} />;

  return (
    <div className="rounded-2xl border border-dashed border-line p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium">¿No encontrás un horario que te sirva?</p>
          <p className="text-sm text-muted">Sumate a la lista de espera y te avisamos si se libera un lugar.</p>
        </div>
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="text-sm font-medium text-primary hover:underline"
          >
            Avisarme
          </button>
        )}
      </div>
      {open && (
        <form action={action} className="mt-5 grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="serviceId" value={serviceId} />
          {professionalId && <input type="hidden" name="professionalId" value={professionalId} />}
          <Field label="Nombre">
            <Input name="name" defaultValue={defaults.name} required />
          </Field>
          <Field label="Email">
            <Input name="email" type="email" defaultValue={defaults.email} required />
          </Field>
          <Field label="Teléfono">
            <Input name="phone" type="tel" defaultValue={defaults.phone} />
          </Field>
          <Field label="Fecha preferida">
            <Input name="preferredDate" type="date" defaultValue={preferredDate} />
          </Field>
          <Field label="Disponibilidad o comentarios" className="sm:col-span-2">
            <Textarea name="notes" rows={2} placeholder="Ej.: martes o jueves después de las 17 h" />
          </Field>
          <div className="space-y-4 sm:col-span-2">
            <ConsentCheckbox />
            <Captcha siteKey={captchaSiteKey} resetKey={state} />
          </div>
          <div className="sm:col-span-2 flex items-center gap-3">
            <SubmitButton variant="secondary" pendingText="Enviando…">
              Sumarme a la lista de espera
            </SubmitButton>
            <FormMessage state={state} />
          </div>
        </form>
      )}
    </div>
  );
}
