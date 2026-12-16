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
  }
}
