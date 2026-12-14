import type { ZodError } from "zod";
import type { FormState } from "@/actions/auth";

export function zodState(error: ZodError): FormState {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[String(issue.path[0])] ??= issue.message;
  return { ok: false, message: "Revisá los campos marcados.", errors };
}

export const checkbox = (v: FormDataEntryValue | null) => v === "on" || v === "true";
