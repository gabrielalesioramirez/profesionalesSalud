"use client";

import { useActionState } from "react";
import { setAppointmentStatus } from "@/actions/admin/appointments";
import { buttonClass } from "@/components/ui/button";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { FormMessage } from "@/components/ui/field";
import type { AppointmentStatus } from "@/lib/constants";

/** Botones de cambio de estado según el estado actual del turno. */
export function StatusActions({ id, status, isPast }: { id: string; status: AppointmentStatus; isPast: boolean }) {
  const [state, action] = useActionState(setAppointmentStatus, null);
  const actions: { status: AppointmentStatus; label: string; tone: "primary" | "secondary" | "danger" }[] = [];
  if (status === "PENDING") actions.push({ status: "CONFIRMED", label: "Confirmar", tone: "primary" });
  if (["PENDING", "CONFIRMED"].includes(status)) {
    if (isPast) {
      actions.push({ status: "COMPLETED", label: "Asistió", tone: "secondary" });
      actions.push({ status: "NO_SHOW", label: "Ausente", tone: "secondary" });
    }
    actions.push({ status: "CANCELLED", label: "Cancelar", tone: "danger" });
  }
  if (["COMPLETED", "NO_SHOW"].includes(status) || (status === "CANCELLED" && !isPast)) {
    actions.push({ status: "CONFIRMED", label: "Reabrir", tone: "secondary" });
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {actions.map((a) =>
          a.status === "CANCELLED" ? (
            <form key={a.status} action={action}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="status" value={a.status} />
              <ConfirmSubmit message="¿Cancelar este turno? Se liberará el cupo." variant="danger" size="sm">
                {a.label}
              </ConfirmSubmit>
            </form>
          ) : (
            <form key={a.status} action={action}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="status" value={a.status} />
              <button className={buttonClass(a.tone === "primary" ? "primary" : "secondary", "sm")}>{a.label}</button>
            </form>
          ),
        )}
      </div>
      {/* Acotado: en la agenda, un mensaje largo aplastaría los datos del turno. */}
      <div className="max-w-60">
        <FormMessage state={state} />
      </div>
    </div>
  );
}
