import type { Instrumentation } from "next";

/** Next lo ejecuta una vez al arrancar el servidor: valida el entorno antes de atender pedidos. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      await import("@/lib/env");
    } catch (e) {
      console.error(`\n${(e as Error).message}\n`);
      // Si solo se relanza el error, `next start` queda abierto sin atender: se corta para que el hosting lo detecte.
      process.exit(1);
    }
    const { initSentry } = await import("@/lib/log");
    await initSentry();
  }
}

/** Errores no manejados de páginas, rutas y Server Actions (Next ya los escribe en la consola). */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.SENTRY_DSN) return;
  const { captureRequestError } = await import("@sentry/nextjs");
  // Sin encabezados (cookies) ni parámetros (tokens de los enlaces).
  captureRequestError(error, { path: request.path.split("?")[0]!, method: request.method, headers: {} }, context);
};
