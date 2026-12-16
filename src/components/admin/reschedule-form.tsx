"use client";

import { useActionState } from "react";
import { staffReschedule } from "@/actions/admin/appointments";
import { FormMessage } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export function RescheduleForm({
  id,
  date,
  slots,
}: {
  id: string;
  date: string;
  slots: { time: string; remaining: number; capacity: number }[];
}) {
  const [state, action] = useActionState(staffReschedule, null);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="date" value={date} />
      {slots.length === 0 ? (
        <p className="text-sm text-muted">No hay horarios libres ese día.</p>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {slots.map((s) => (
            <label
              key={s.time}
              className="cursor-pointer rounded-lg border border-line bg-surface px-2 py-2 text-center text-sm has-[:checked]:border-primary has-[:checked]:bg-primary-soft"
            >
              <input type="radio" name="time" value={s.time} className="sr-only" required />
              <span className="block font-medium">{s.time}</span>
              {s.capacity > 1 && (
                <span className="text-[11px] text-muted">
                  {s.remaining}/{s.capacity}
                </span>
              )}
            </label>
          ))}
        </div>
      )}
      <FormMessage state={state} />
      {slots.length > 0 && (
        <SubmitButton size="sm" pendingText="Reprogramando…">
          Reprogramar a este horario
        </SubmitButton>
      )}
    </form>
  );
}
