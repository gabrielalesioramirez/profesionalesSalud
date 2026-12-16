import Link from "next/link";
import { clinicConfig } from "@/config/clinic";
import { prisma } from "@/lib/db";
import { requirePatient } from "@/lib/session";
import { canPatientChange } from "@/lib/booking";
import { appointmentEvent, googleCalendarUrl } from "@/lib/ics";
import { MODALITY_LABEL } from "@/lib/constants";
import { formatDuration } from "@/lib/format";
import { formatDateTime } from "@/lib/time";
import { cancelOwnAppointment } from "@/actions/booking";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { ConsentCard } from "@/components/site/consent-card";
import { hasConsent } from "@/lib/consent";
import { ResendVerificationButton } from "@/components/auth/password-forms";

export const metadata = { title: "Mis turnos" };
export const dynamic = "force-dynamic";

type Search = { reservado?: string; reprogramado?: string; cancelado?: string; error?: string };

export default async function MyAppointmentsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const user = await requirePatient("/mis-turnos");
  const appointments = await prisma.appointment.findMany({
    where: { patientId: user.id },
    include: { service: true, professional: true },
    orderBy: { start: "asc" },
  });
  const now = new Date();
  const upcoming = appointments.filter((a) => a.end >= now && ["PENDING", "CONFIRMED"].includes(a.status));
  const past = appointments.filter((a) => !upcoming.includes(a)).reverse();
  const highlight = sp.reservado ?? sp.reprogramado;

  return (
    <div className="container-page max-w-4xl py-12 sm:py-16">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Hola, {user.name.split(" ")[0]}</p>
          <h1 className="text-4xl">Mis turnos</h1>
        </div>
        <div className="flex gap-2">
          <ButtonLink href="/mi-cuenta" variant="secondary" size="sm">
            Mis datos
          </ButtonLink>
          <ButtonLink href="/reservar" size="sm">
            Nuevo turno
          </ButtonLink>
        </div>
      </div>

      {!user.emailVerified && (
        <Card className="mb-6 flex flex-col gap-4 border-accent/30 bg-accent/8 p-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="font-medium">Confirmá tu email para poder reservar</p>
            <p className="mt-1 text-sm text-muted">
              Te mandamos un enlace a {user.email}. Si no te llegó, revisá spam o pedí otro.
            </p>
          </div>
          <ResendVerificationButton />
        </Card>
      )}

      {!hasConsent(user) && (
        <div className="mb-6">
          <ConsentCard />
        </div>
      )}

      {highlight && (
        <div
          role="status"
          className="mb-6 rounded-2xl border border-primary/30 bg-primary-soft px-5 py-4 text-primary-hover"
        >
          <p className="font-medium">{sp.reprogramado ? "¡Turno reprogramado!" : "¡Turno reservado!"}</p>
          <p className="text-sm">
            {clinicConfig.booking.autoConfirm
              ? "Ya está confirmado y registrado en la agenda del profesional."
              : "Quedó pendiente de confirmación: te avisamos a la brevedad."}{" "}
            Podés agregarlo a tu calendario.
          </p>
        </div>
      )}
      {sp.cancelado && (
        <p role="status" className="mb-6 rounded-2xl bg-sunken px-5 py-4 text-sm">
          El turno fue cancelado.
        </p>
      )}
      {sp.error === "politica" && (
        <p role="alert" className="mb-6 rounded-2xl bg-danger/8 px-5 py-4 text-sm text-danger">
          Ya pasó el plazo para cancelar online. Comunicate por WhatsApp al {clinicConfig.contact.phone}.
        </p>
      )}

      <section className="space-y-4">
        <h2 className="text-2xl">Próximos</h2>
        {upcoming.length === 0 ? (
          <Card className="p-8 text-center">
            <p className="text-muted">No tenés turnos próximos.</p>
            <ButtonLink href="/reservar" className="mt-4">
              Reservar un turno
            </ButtonLink>
          </Card>
        ) : (
          upcoming.map((a) => {
            const changeable = canPatientChange(a, now);
            const event = appointmentEvent(a);
            return (
              <Card key={a.id} className={`p-5 sm:p-6 ${a.id === highlight ? "border-primary" : ""}`}>
                <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex gap-4">
                    <Avatar name={a.professional.name} src={a.professional.photoUrl} size={48} />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-lg font-medium">{a.service.name}</p>
                        <StatusBadge status={a.status} />
                      </div>
                      <p className="first-letter:uppercase">{formatDateTime(a.start)}</p>
                      <p className="text-sm text-muted">
                        {a.professional.name} · {formatDuration(a.service.durationMin)} · {MODALITY_LABEL[a.modality]}
                        {a.coverage ? ` · ${a.coverage}` : ""}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                  <a href={`/api/turnos/${a.id}/ics`} className={buttonClass("secondary", "sm")}>
                    Descargar .ics
                  </a>
                  <a
                    href={googleCalendarUrl(event)}
                    target="_blank"
                    rel="noreferrer"
                    className={buttonClass("secondary", "sm")}
                  >
                    Google Calendar
                  </a>
                  <span className="flex-1" />
                  {changeable ? (
                    <>
                      <Link href={`/reservar?reprogramar=${a.id}`} className={buttonClass("ghost", "sm")}>
                        Reprogramar
                      </Link>
                      <form action={cancelOwnAppointment}>
                        <input type="hidden" name="appointmentId" value={a.id} />
                        <ConfirmSubmit message="¿Seguro que querés cancelar este turno?" variant="danger" size="sm">
                          Cancelar
                        </ConfirmSubmit>
                      </form>
                    </>
                  ) : (
                    <p className="text-xs text-muted">
                      Faltan menos de {clinicConfig.booking.cancellationHours} h: para cambios escribinos por WhatsApp.
                    </p>
                  )}
                </div>
              </Card>
            );
          })
        )}
      </section>

      {past.length > 0 && (
        <section className="mt-12 space-y-3">
          <h2 className="text-2xl">Historial</h2>
          <Card className="divide-y divide-line">
            {past.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                  <p className="font-medium">{a.service.name}</p>
                  <p className="text-sm first-letter:uppercase text-muted">
                    {formatDateTime(a.start)} · {a.professional.name}
                  </p>
                </div>
                <StatusBadge status={a.status} />
              </div>
            ))}
          </Card>
        </section>
      )}

      <p className="mt-10 text-sm text-muted">{clinicConfig.booking.cancellationPolicy}</p>
    </div>
  );
}
