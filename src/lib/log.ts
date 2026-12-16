import "server-only";
import type { ErrorEvent } from "@sentry/nextjs";
import { env } from "@/lib/env";

/**
 * Registro de errores: siempre en la consola y, si existe SENTRY_DSN, también en Sentry.
 * El SDK se importa solo en ese caso, para no cargarlo si no se usa.
 */

/** Saca emails y teléfonos de un mensaje (los errores de SMTP o WhatsApp suelen traerlos). */
export function redact(text: string) {
  return text.replace(/[^\s@<>"']+@[^\s@<>"']+/g, "[email]").replace(/\+?\d[\d\s().-]{7,}\d/g, "[número]");
}

/** Último filtro antes de enviar: nada del pedido HTTP ni de la persona sale del servidor. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.request;
  delete event.user;
  if (event.message) event.message = redact(event.message);
  for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = redact(ex.value);
  return event;
}

export async function initSentry() {
  if (!env.SENTRY_DSN) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    maxBreadcrumbs: 0,
    beforeSend: scrubEvent,
    // Son datos de salud: el SDK recolecta casi todo esto por defecto y acá se apaga.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false, // los enlaces de verificación llevan el token en la URL
      databaseQueryData: false,
      stackFrameVariables: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      queues: false,
    },
  });
}

/** Registra un error que se manejó pero conviene revisar. No lanza nunca. */
export async function logError(context: string, error: unknown) {
  console.error(`[${context}]`, error);
  if (!env.SENTRY_DSN) return;
  try {
    const Sentry = await import("@sentry/nextjs");
    Sentry.captureException(error, { tags: { contexto: context } });
    // En serverless el proceso se congela al responder: hay que esperar el envío.
    await Sentry.flush(2000);
  } catch (e) {
    console.error("[sentry]", e);
  }
}
