"use client";

import { useActionState } from "react";
import { bookAppointment } from "@/actions/booking";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

type Props = {
  serviceId: string;
  professionalId: string;
  date: string;
  time: string;
  serviceModality: string;
  reschedule?: string;
  defaults: { phone: string; insuranceId: string; insuranceNumber: string };
  insurances: { id: string; name: string }[];
  policy: string;
};

export function ConfirmForm(p: Props) {
  const [state, action] = useActionState(bookAppointment, null);
  const e = state?.errors ?? {};
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="serviceId" value={p.serviceId} />
      <input type="hidden" name="professionalId" value={p.professionalId} />
      <input type="hidden" name="date" value={p.date} />
      <input type="hidden" name="time" value={p.time} />
      {p.reschedule && <input type="hidden" name="reschedule" value={p.reschedule} />}

      {p.serviceModality === "BOTH" ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Modalidad</legend>
          <div className="grid grid-cols-2 gap-2">
            {[
              { v: "IN_PERSON", l: "Presencial" },
              { v: "ONLINE", l: "Online (videollamada)" },
            ].map((o, i) => (
              <label
                key={o.v}
                className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-surface px-4 py-3 text-[15px] has-[:checked]:border-primary has-[:checked]:bg-primary-soft"
              >
                <input type="radio" name="modality" value={o.v} defaultChecked={i === 0} className="accent-primary" />
                {o.l}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <input type="hidden" name="modality" value={p.serviceModality === "ONLINE" ? "ONLINE" : "IN_PERSON"} />
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Teléfono / WhatsApp" error={e.phone}>
          <Input name="phone" type="tel" defaultValue={p.defaults.phone} required />
        </Field>
        <Field label="Cobertura">
          <Select name="insuranceId" defaultValue={p.defaults.insuranceId}>
            <option value="">Sin cobertura / particular</option>
            {p.insurances.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Nº de afiliado" hint="Si usás obra social o prepaga." className="sm:col-span-2">
          <Input name="insuranceNumber" defaultValue={p.defaults.insuranceNumber} />
        </Field>
        <Field label="Comentarios para el profesional (opcional)" className="sm:col-span-2">
          <Textarea name="notes" placeholder="Motivo de consulta, lesión, estudios que vas a traer…" />
        </Field>
      </div>

      <p className="rounded-xl bg-sunken px-4 py-3 text-sm leading-relaxed text-muted">{p.policy}</p>
      <FormMessage state={state} />
      <SubmitButton size="lg" className="w-full sm:w-auto" pendingText="Confirmando…">
        {p.reschedule ? "Confirmar nuevo horario" : "Confirmar turno"}
      </SubmitButton>
    </form>
  );
}
