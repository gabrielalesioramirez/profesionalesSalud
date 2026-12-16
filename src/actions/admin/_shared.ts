import { after } from "next/server";
import type { ZodError } from "zod";
import type { FormState } from "@/actions/auth";
import { logError } from "@/lib/log";
import { deleteUnusedUpload } from "@/lib/uploads";

export function zodState(error: ZodError): FormState {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[String(issue.path[0])] ??= issue.message;
  return { ok: false, message: "Revisá los campos marcados.", errors };
}

export const checkbox = (v: FormDataEntryValue | null) => v === "on" || v === "true";

/**
 * Después de responder, borra el archivo de una imagen si ya nadie la usa.
 * Si falla solo queda registrado: lo limpia `npm run uploads:huerfanos`.
 */
export function discardUpload(url: string | null | undefined) {
  if (url) after(() => deleteUnusedUpload(url).catch((e) => logError("uploads", e)));
}
