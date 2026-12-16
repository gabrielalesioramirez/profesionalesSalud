"use client";

import { useActionState } from "react";
import { offerToWaitlistEntry } from "@/actions/admin/catalog";
import { SubmitButton } from "@/components/ui/submit-button";

export function OfferButton({ id }: { id: string }) {
  const [state, action] = useActionState(offerToWaitlistEntry, null);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="id" value={id} />
      <SubmitButton size="sm" pendingText="Enviando…">
        Ofrecer próximo turno
      </SubmitButton>
      {state?.message && (
        <p className={`max-w-72 text-right text-xs ${state.ok ? "text-primary-hover" : "text-danger"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}
