import { exportUserData } from "@/lib/privacy";
import { getCurrentUser } from "@/lib/session";
import { todayKey } from "@/lib/time";

/** Descarga de "Mis datos" en JSON. Solo los de la cuenta con la sesión iniciada. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("No autorizado", { status: 401 });
  return new Response(JSON.stringify(await exportUserData(user), null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="mis-datos-${todayKey()}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
