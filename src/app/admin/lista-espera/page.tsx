import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { WAITLIST_STATUS_LABEL } from "@/lib/constants";
import { emailEnabled, whatsappEnabled } from "@/lib/messaging";
import { addMinutes, dateKeyToDate, formatShortDate, formatDateTime } from "@/lib/time";
import { whatsappTo } from "@/lib/format";
import { deleteWaitlistEntry, setWaitlistStatus } from "@/actions/admin/catalog";
import { PageHeader } from "@/components/admin/page-header";
import { OfferButton } from "@/components/admin/offer-button";
import { SendStatus } from "@/components/admin/send-status";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";

type Tab = "activos" | "cerrados";

export default async function WaitlistPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  await requireAdmin();
  const { ver } = await searchParams;
  const tab: Tab = ver === "cerrados" ? "cerrados" : "activos";
  const now = new Date();
  const since = addMinutes(now, -7 * 24 * 60);

  const [entries, offers, professionals] = await Promise.all([
    prisma.waitlistEntry.findMany({
      where: { status: tab === "activos" ? { in: ["PENDING_CONFIRMATION", "OPEN", "NOTIFIED"] } : "CLOSED" },
      include: {
        service: true,
        professional: true,
        offers: { orderBy: { createdAt: "desc" } },
      },
      orderBy: tab === "activos" ? { createdAt: "asc" } : { closedAt: "desc" },
    }),
    prisma.waitlistOffer.findMany({
      where: { createdAt: { gte: since } },
      include: { entry: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.professional.findMany({ select: { id: true, name: true } }),
  ]);
  const services = await prisma.service.findMany({ select: { id: true, name: true } });
  const proName = new Map(professionals.map((p) => [p.id, p.name]));
  const serviceName = new Map(services.map((s) => [s.id, s.name]));

  // Agrupa los avisos por horario liberado.
  const slots = new Map<string, { start: Date; serviceId: string; professionalId: string; offers: typeof offers }>();
  for (const o of offers) {
    const key = `${o.professionalId}|${o.serviceId}|${o.start.getTime()}`;
    const s = slots.get(key) ?? {
      start: o.start,
      serviceId: o.serviceId,
      professionalId: o.professionalId,
      offers: [],
    };
    s.offers.push(o);
    slots.set(key, s);
  }

  return (
    <>
      <PageHeader
        title="Lista de espera"
        description="Cuando se cancela o reprograma un turno, se avisa automáticamente por email y WhatsApp a quienes esperan ese servicio, con un enlace para reservar ese horario. El lugar es para quien confirme primero."
        actions={
          <div className="flex rounded-full border border-line bg-surface p-1 text-sm">
            {(["activos", "cerrados"] as const).map((t) => (
              <Link
                key={t}
                href={`/admin/lista-espera?ver=${t}`}
                className={`rounded-full px-3.5 py-1.5 ${t === tab ? "bg-primary text-white" : "text-muted hover:text-ink"}`}
              >
                {t === "activos" ? "En espera" : "Cerrados"}
              </Link>
            ))}
          </div>
        }
      />

      {(!emailEnabled || !whatsappEnabled) && (
        <p className="mb-6 rounded-xl border border-accent/30 bg-accent/8 px-4 py-3 text-sm">
          {!emailEnabled && !whatsappEnabled
            ? "Ningún canal de envío está configurado: los avisos se registran, pero el texto solo se imprime en la consola del servidor."
            : !emailEnabled
              ? "El email no está configurado: los avisos solo salen por WhatsApp."
              : "WhatsApp no está configurado: los avisos solo salen por email."}{" "}
          Ver la sección “Avisos automáticos” del README.
        </p>
      )}

      {slots.size > 0 && (
        <section className="mb-10">
          <h2 className="mb-3 text-xl">Lugares liberados (últimos 7 días)</h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {[...slots.values()].map((s) => {
              const booked = s.offers.find((o) => o.bookedAppointmentId);
              const past = s.start <= now;
              return (
                <Card key={`${s.professionalId}${s.serviceId}${s.start.getTime()}`} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium first-letter:uppercase">{formatDateTime(s.start)}</p>
                      <p className="text-sm text-muted">
                        {serviceName.get(s.serviceId)} · {proName.get(s.professionalId)}
                      </p>
                    </div>
                    {booked ? (
                      <Badge tone="primary">Tomado por {booked.entry.name}</Badge>
                    ) : past ? (
                      <Badge tone="muted">Vencido</Badge>
                    ) : (
                      <Badge tone="accent">Esperando respuesta</Badge>
                    )}
                  </div>
                  <ul className="mt-3 space-y-1 border-t border-line pt-3">
                    {s.offers.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
                        <span className="font-medium">{o.entry.name}</span>
                        <SendStatus channel="Email" status={o.emailStatus} />
                        <SendStatus channel="WhatsApp" status={o.whatsappStatus} />
                        {o.trigger === "MANUAL" && <span className="text-xs text-muted">(manual)</span>}
                        {o.error && <span className="w-full text-xs text-danger">{o.error}</span>}
                      </li>
                    ))}
                  </ul>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      <h2 className="mb-3 text-xl">{tab === "activos" ? "Pacientes en espera" : "Pedidos cerrados"}</h2>
      {entries.length === 0 ? (
        <Card className="p-10 text-center text-muted">
          No hay pedidos {tab === "activos" ? "en espera" : "cerrados"}.
        </Card>
      ) : (
        <Card className="divide-y divide-line">
          {entries.map((e) => {
            const last = e.offers[0];
            return (
              <div key={e.id} className="grid gap-3 p-5 lg:grid-cols-[1fr_auto] lg:items-start">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{e.name}</p>
                    <Badge tone={e.status === "OPEN" ? "accent" : e.status === "NOTIFIED" ? "primary" : "neutral"}>
                      {WAITLIST_STATUS_LABEL[e.status]}
                    </Badge>
                    {e.offers.some((o) => o.bookedAppointmentId) && (
                      <Badge tone="primary">Reservó desde un aviso</Badge>
                    )}
                  </div>
                  <p className="text-sm">
                    {e.service.name}
                    {e.professional ? ` · con ${e.professional.name}` : " · cualquier profesional"}
                    {e.preferredDate
                      ? ` · prefiere ${formatShortDate(dateKeyToDate(e.preferredDate))}`
                      : " · cualquier día"}
                  </p>
                  <p className="text-sm text-muted">
                    <a href={`mailto:${e.email}`} className="hover:text-ink">
                      {e.email}
                    </a>
                    {e.phone && (
                      <>
                        {" "}
                        ·{" "}
                        <a
                          href={whatsappTo(
                            e.phone,
                            `Hola ${e.name.split(" ")[0]}, te escribimos de la lista de espera para ${e.service.name}.`,
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary hover:underline"
                        >
                          {e.phone}
                        </a>
                      </>
                    )}
                    {" · "}pedido el {formatDateTime(e.createdAt)}
                  </p>
                  {e.notes && <p className="text-sm italic text-muted">“{e.notes}”</p>}
                  {last && (
                    <p className="text-xs text-muted">
                      {e.offers.length} aviso{e.offers.length > 1 ? "s" : ""} · último: {formatDateTime(last.start)}{" "}
                      (enviado el {formatDateTime(last.createdAt)})
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-start justify-end gap-1.5">
                  {tab === "activos" && e.status !== "PENDING_CONFIRMATION" && <OfferButton id={e.id} />}
                  <form action={setWaitlistStatus}>
                    <input type="hidden" name="id" value={e.id} />
                    <input type="hidden" name="status" value={tab === "activos" ? "CLOSED" : "OPEN"} />
                    <button className={buttonClass("secondary", "sm")}>
                      {tab === "activos" ? "Cerrar" : "Reabrir"}
                    </button>
                  </form>
                  <form action={deleteWaitlistEntry}>
                    <input type="hidden" name="id" value={e.id} />
                    <ConfirmSubmit message="¿Eliminar este pedido?" variant="danger" size="sm">
                      Eliminar
                    </ConfirmSubmit>
                  </form>
                </div>
              </div>
            );
          })}
        </Card>
      )}
    </>
  );
}
