import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { getSlotsForDay } from "@/lib/availability";
import { MODALITY_LABEL } from "@/lib/constants";
import { formatDuration, whatsappTo } from "@/lib/format";
import { formatDateTime, isDateKey, toDateKey, todayKey } from "@/lib/time";
import { PageHeader } from "@/components/admin/page-header";
import { StatusActions } from "@/components/admin/status-actions";
import { RescheduleForm } from "@/components/admin/reschedule-form";
import { StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";

export default async function AppointmentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fecha?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams, requireAdmin()]);
  const a = await prisma.appointment.findUnique({
    where: { id },
    include: { patient: { include: { insurance: true } }, service: true, professional: true },
  });
  if (!a) notFound();

  const history = await prisma.appointment.findMany({
    where: { patientId: a.patientId, id: { not: a.id } },
    include: { service: true },
    orderBy: { start: "desc" },
    take: 8,
  });

  const now = new Date();
  // Un turno cancelado se puede pasar a otro horario si el suyo ya no tiene lugar para reabrirlo.
  const canReschedule =
    ["PENDING", "CONFIRMED"].includes(a.status) || (a.status === "CANCELLED" && a.start > now && !a.patient.deletedAt);
  const rDate = isDateKey(sp.fecha) ? sp.fecha : toDateKey(a.start) >= todayKey() ? toDateKey(a.start) : todayKey();
  const slots = canReschedule
    ? await getSlotsForDay({
        professionalId: a.professionalId,
        serviceId: a.serviceId,
        dateKey: rDate,
        excludeAppointmentId: a.id,
      })
    : [];

  return (
    <>
      <Link href={`/admin?fecha=${toDateKey(a.start)}`} className="mb-4 inline-block text-sm text-muted hover:text-ink">
        ← Volver a la agenda
      </Link>
      <PageHeader title={a.patient.name} description={`${a.service.name} con ${a.professional.name}`} />

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          <Card className="space-y-5 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xl first-letter:uppercase">{formatDateTime(a.start)}</p>
              <StatusBadge status={a.status} />
            </div>
            <dl className="grid gap-4 text-[15px] sm:grid-cols-2">
              <Item label="Servicio" value={`${a.service.name} (${formatDuration(a.service.durationMin)})`} />
              <Item label="Modalidad" value={MODALITY_LABEL[a.modality]} />
              <Item label="Cobertura informada" value={a.coverage ?? "Particular"} />
              <Item label="Reservado el" value={formatDateTime(a.createdAt)} />
              {a.notes && <Item label="Comentarios" value={a.notes} wide />}
            </dl>
            <div className="border-t border-line pt-4">
              <StatusActions id={a.id} status={a.status} isPast={a.start <= now} />
            </div>
          </Card>

          {canReschedule && (
            <Card className="space-y-4 p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <h2 className="text-xl">Reprogramar</h2>
                <form className="flex items-center gap-2">
                  <input
                    type="date"
                    name="fecha"
                    defaultValue={rDate}
                    min={todayKey()}
                    className="input w-auto py-1.5 text-sm"
                  />
                  <button className={buttonClass("secondary", "sm")}>Ver horarios</button>
                </form>
              </div>
              <RescheduleForm key={rDate} id={a.id} date={rDate} slots={slots} />
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card className="space-y-3 p-6">
            <h2 className="text-xl">Contacto</h2>
            <p className="text-[15px]">
              {a.patient.deletedAt ? (
                "El paciente eliminó su cuenta: ya no hay datos de contacto."
              ) : (
                <a href={`mailto:${a.patient.email}`} className="text-primary hover:underline">
                  {a.patient.email}
                </a>
              )}
            </p>
            {a.patient.phone && (
              <p className="flex flex-wrap gap-3 text-[15px]">
                <a href={`tel:${a.patient.phone.replace(/\s/g, "")}`} className="hover:underline">
                  {a.patient.phone}
                </a>
                <a
                  href={whatsappTo(
                    a.patient.phone,
                    `Hola ${a.patient.name.split(" ")[0]}, te escribimos por tu turno de ${a.service.name}.`,
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary hover:underline"
                >
                  WhatsApp
                </a>
              </p>
            )}
            <p className="text-sm text-muted">
              Cobertura del perfil: {a.patient.insurance?.name ?? "—"}
              {a.patient.insuranceNumber ? ` · Nº ${a.patient.insuranceNumber}` : ""}
            </p>
            {a.patient.notes && <p className="rounded-lg bg-sunken px-3 py-2 text-sm">{a.patient.notes}</p>}
          </Card>

          <Card className="p-6">
            <h2 className="mb-3 text-xl">Historial del paciente</h2>
            {history.length === 0 ? (
              <p className="text-sm text-muted">Es su primer turno.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {history.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-3">
                    <Link href={`/admin/turnos/${h.id}`} className="hover:text-primary">
                      <span className="first-letter:uppercase">{formatDateTime(h.start)}</span>
                      <span className="block text-muted">{h.service.name}</span>
                    </Link>
                    <StatusBadge status={h.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

function Item({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
