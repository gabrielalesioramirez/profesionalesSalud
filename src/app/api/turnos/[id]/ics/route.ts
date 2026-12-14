import { prisma } from "@/lib/db";
import { getCurrentUser, isAdmin } from "@/lib/session";
import { appointmentEvent, buildIcs } from "@/lib/ics";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return new Response("No autorizado", { status: 401 });

  const appt = await prisma.appointment.findUnique({
    where: { id },
    include: { service: true, professional: true },
  });
  if (!appt || (appt.patientId !== user.id && !isAdmin(user.role))) {
    return new Response("No encontrado", { status: 404 });
  }

  return new Response(buildIcs(appointmentEvent(appt)), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="turno-${appt.id}.ics"`,
    },
  });
}
