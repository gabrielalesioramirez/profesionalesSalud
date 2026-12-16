import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { WEEKDAYS } from "@/lib/constants";
import { formatDateTime, todayKey, zonedDate } from "@/lib/time";
import { deleteAvailabilityRule, deleteTimeOff } from "@/actions/admin/schedule";
import { PageHeader } from "@/components/admin/page-header";
import { RuleForm, TimeOffForm } from "@/components/admin/schedule-forms";
import { Card } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";

const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default async function SchedulePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;

  const today = todayKey();
  const pro = await prisma.professional.findFirst({
    where: { id, deletedAt: null },
    include: {
      availability: { orderBy: [{ weekday: "asc" }, { startTime: "asc" }] },
      timeOff: { where: { end: { gte: zonedDate(today, "00:00") } }, orderBy: { start: "asc" } },
    },
  });
  if (!pro) notFound();

  return (
    <>
      <Link href="/admin/profesionales" className="mb-4 inline-block text-sm text-muted hover:text-ink">
        ← Profesionales
      </Link>
      <PageHeader
        title={`Horarios · ${pro.name}`}
        description="Las franjas semanales definen cuándo se ofrecen turnos. Los bloqueos anulan la disponibilidad en fechas puntuales."
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="p-6">
          <h2 className="mb-4 text-xl">Semana de atención</h2>
          <div className="mb-6 divide-y divide-line rounded-xl border border-line">
            {ORDER.map((d) => {
              const rules = pro.availability.filter((r) => r.weekday === d);
              return (
                <div key={d} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <p className="w-24 text-sm font-medium">{WEEKDAYS[d]}</p>
                  {rules.length === 0 ? (
                    <p className="text-sm text-muted">No atiende</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {rules.map((r) => (
                        <form
                          key={r.id}
                          action={deleteAvailabilityRule}
                          className="flex items-center gap-1 rounded-full bg-primary-soft py-1 pl-3 pr-1 text-sm text-primary-hover"
                        >
                          <input type="hidden" name="id" value={r.id} />
                          {r.startTime}–{r.endTime}
                          <span className="text-xs opacity-70">· c/{r.slotMinutes}′</span>
                          <ConfirmSubmit
                            message="¿Quitar esta franja?"
                            variant="ghost"
                            size="sm"
                            className="!h-6 !px-2"
                            aria-label="Quitar franja"
                          >
                            ×
                          </ConfirmSubmit>
                        </form>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <h3 className="mb-3 font-sans text-sm font-semibold uppercase tracking-wide text-muted">Agregar franja</h3>
          <RuleForm professionalId={pro.id} />
        </Card>

        <Card className="p-6">
          <h2 className="mb-4 text-xl">Bloqueos y ausencias</h2>
          {pro.timeOff.length === 0 ? (
            <p className="mb-6 text-sm text-muted">No hay bloqueos próximos.</p>
          ) : (
            <ul className="mb-6 divide-y divide-line rounded-xl border border-line">
              {pro.timeOff.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <p className="text-sm font-medium">{t.reason}</p>
                    <p className="text-xs first-letter:uppercase text-muted">
                      {formatDateTime(t.start)} → {formatDateTime(t.end)}
                    </p>
                  </div>
                  <form action={deleteTimeOff}>
                    <input type="hidden" name="id" value={t.id} />
                    <ConfirmSubmit message="¿Eliminar este bloqueo?" variant="ghost" size="sm">
                      Quitar
                    </ConfirmSubmit>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <h3 className="mb-3 font-sans text-sm font-semibold uppercase tracking-wide text-muted">Nuevo bloqueo</h3>
          <TimeOffForm professionalId={pro.id} today={today} />
        </Card>
      </div>
    </>
  );
}
