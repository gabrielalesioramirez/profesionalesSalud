import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { getClinicSettings } from "@/lib/settings";
import { peakOccupancy } from "@/lib/availability";
import { ACTIVE_STATUSES, APPOINTMENT_STATUSES, STATUS_LABEL, MODALITY_LABEL } from "@/lib/constants";
import {
  addDays,
  addMinutes,
  dateKeyToDate,
  formatLongDate,
  formatShortDate,
  formatTime,
  isDateKey,
  startOfWeek,
  timeToMinutes,
  toDateKey,
  toTimeKey,
  todayKey,
  weekdayOf,
  zonedDate,
} from "@/lib/time";
import { whatsappTo } from "@/lib/format";
import { PageHeader } from "@/components/admin/page-header";
import { StatusActions } from "@/components/admin/status-actions";
import { CalendarColumn, PRO_COLORS, TimeAxis, type CalendarGroup, type Interval } from "@/components/admin/calendar";
import { Avatar } from "@/components/ui/avatar";
import { StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";

type Search = { vista?: string; fecha?: string; profesional?: string; servicio?: string; estado?: string };
type View = "dia" | "semana" | "lista";

const VIEW_LABEL: Record<View, string> = { dia: "Día", semana: "Semana", lista: "Lista" };

type Appt = Prisma.AppointmentGetPayload<{
  include: { patient: { include: { insurance: true } }; service: true; professional: true };
}>;

const minutesOf = (d: Date) => timeToMinutes(toTimeKey(d));

/** Agrupa los turnos que comparten profesional, servicio e inicio (sesiones grupales). */
function toGroups(appts: Appt[]): CalendarGroup[] {
  const map = new Map<string, CalendarGroup>();
  for (const a of appts) {
    const key = `${a.professionalId}|${a.serviceId}|${a.start.getTime()}`;
    const g = map.get(key) ?? {
      key,
      start: a.start,
      end: a.end,
      startMin: minutesOf(a.start),
      endMin: minutesOf(a.end) || 24 * 60,
      serviceName: a.service.name,
      capacity: a.service.capacity,
      items: [],
    };
    g.items.push({ id: a.id, patientName: a.patient.name, status: a.status });
    map.set(key, g);
  }
  return [...map.values()];
}

export default async function AgendaPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  await requireAdmin();

  const now = new Date();
  const view: View = sp.vista === "semana" || sp.vista === "lista" ? sp.vista : "dia";
  const date = isDateKey(sp.fecha) ? sp.fecha : todayKey();
  const fromKey = view === "semana" ? startOfWeek(date) : date;
  const days = view === "semana" ? 7 : 1;
  const rangeStart = zonedDate(fromKey, "00:00");
  const rangeEnd = zonedDate(addDays(fromKey, days), "00:00");
  const serviceId = sp.servicio || undefined;
  const status = APPOINTMENT_STATUSES.find((s) => s === sp.estado);

  const professionals = await prisma.professional.findMany({
    // Los eliminados solo aparecen en las fechas en que atendieron.
    where: { OR: [{ deletedAt: null }, { appointments: { some: { start: { gte: rangeStart, lt: rangeEnd } } } }] },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      availability: true,
      timeOff: { where: { start: { lt: rangeEnd }, end: { gt: rangeStart } } },
    },
  });
  const colorOf = new Map(professionals.map((p, i) => [p.id, PRO_COLORS[i % PRO_COLORS.length]]));
  const selectedPro = professionals.find((p) => p.id === sp.profesional);

  const where: Prisma.AppointmentWhereInput = {
    start: { gte: rangeStart, lt: rangeEnd },
    ...(selectedPro ? { professionalId: selectedPro.id } : {}),
    ...(serviceId ? { serviceId } : {}),
    ...(status ? { status } : { status: { not: "CANCELLED" } }),
  };

  const [appointments, services, clinicWide, settings, openOffers] = await Promise.all([
    prisma.appointment.findMany({
      where,
      include: { patient: { include: { insurance: true } }, service: true, professional: true },
      orderBy: [{ start: "asc" }, { professionalId: "asc" }],
    }),
    prisma.service.findMany({ orderBy: { sortOrder: "asc" } }),
    // Ocupación real del local: todos los turnos activos, sin filtros.
    prisma.appointment.findMany({
      where: { status: { in: ACTIVE_STATUSES }, start: { lt: rangeEnd }, end: { gt: rangeStart } },
      select: { start: true, end: true },
    }),
    getClinicSettings(),
    // Lugares liberados con avisos enviados que todavía nadie tomó.
    prisma.waitlistOffer.findMany({
      where: {
        trigger: "RELEASE",
        start: { gt: now },
        bookedAppointmentId: null,
        createdAt: { gte: addMinutes(now, -2 * 24 * 60) },
      },
      select: { start: true, serviceId: true, professionalId: true },
    }),
  ]);
  const releasedSlots = new Set(openOffers.map((o) => `${o.professionalId}|${o.serviceId}|${o.start.getTime()}`)).size;

  const qs = (patch: Partial<Search>) => {
    const q = new URLSearchParams();
    const merged = {
      vista: view,
      fecha: date,
      profesional: sp.profesional,
      servicio: sp.servicio,
      estado: sp.estado,
      ...patch,
    };
    for (const [k, v] of Object.entries(merged)) if (v) q.set(k, v);
    return `/admin?${q.toString()}`;
  };
  const step = view === "semana" ? 7 : 1;
  const active = appointments.filter((a) => ACTIVE_STATUSES.includes(a.status));
  const pending = appointments.filter((a) => a.status === "PENDING").length;
  const limit = settings.maxConcurrentPatients;

  const rangeLabel =
    view === "semana"
      ? `Semana del ${formatShortDate(dateKeyToDate(fromKey))} al ${formatShortDate(dateKeyToDate(addDays(fromKey, 6)))}`
      : formatLongDate(dateKeyToDate(date));

  // ── Rango horario del calendario ────────────────────────────────
  const dayKeys = Array.from({ length: days }, (_, i) => addDays(fromKey, i));
  const shownPros = selectedPro
    ? [selectedPro]
    : professionals.filter((p) => p.active || appointments.some((a) => a.professionalId === p.id));
  const weekdays = new Set(dayKeys.map(weekdayOf));
  let from = 24 * 60;
  let to = 0;
  for (const p of shownPros) {
    for (const r of p.availability.filter((r) => weekdays.has(r.weekday))) {
      from = Math.min(from, timeToMinutes(r.startTime));
      to = Math.max(to, timeToMinutes(r.endTime));
    }
  }
  for (const a of appointments) {
    from = Math.min(from, minutesOf(a.start));
    to = Math.max(to, minutesOf(a.end) || 24 * 60);
  }
  if (from >= to) [from, to] = [8 * 60, 20 * 60];
  from = Math.floor(from / 60) * 60;
  to = Math.ceil(to / 60) * 60;

  /** Franjas de atención y bloqueos de un profesional para un día, en minutos. */
  const columnData = (p: (typeof professionals)[number], dayKey: string) => {
    const work: Interval[] = p.availability
      .filter((r) => r.weekday === weekdayOf(dayKey))
      .map((r) => ({ start: timeToMinutes(r.startTime), end: timeToMinutes(r.endTime) }));
    const dayStart = zonedDate(dayKey, "00:00");
    const dayEnd = zonedDate(addDays(dayKey, 1), "00:00");
    const off: Interval[] = p.timeOff
      .filter((t) => t.start < dayEnd && t.end > dayStart)
      .map((t) => ({
        start: t.start <= dayStart ? 0 : minutesOf(t.start),
        end: t.end >= dayEnd ? 24 * 60 : minutesOf(t.end),
        label: t.reason,
      }));
    const groups = toGroups(appointments.filter((a) => a.professionalId === p.id && toDateKey(a.start) === dayKey));
    return { work, off, groups };
  };

  // Ocupación del local por hora (solo vista de un día).
  const occupancy = new Map<number, number>();
  if (view === "dia") {
    for (let m = from; m < to; m += 60) {
      const s = zonedDate(date, `${String(m / 60).padStart(2, "0")}:00`);
      occupancy.set(m, peakOccupancy(clinicWide, s, new Date(s.getTime() + 3_600_000)));
    }
  }
  const dayPeak = occupancy.size ? Math.max(...occupancy.values()) : 0;

  return (
    <>
      <PageHeader
        title="Agenda"
        description="Reservas separadas por el calendario de cada profesional."
        actions={
          <div className="flex rounded-full border border-line bg-surface p-1 text-sm">
            {(Object.keys(VIEW_LABEL) as View[]).map((v) => (
              <Link
                key={v}
                href={qs({ vista: v })}
                className={`rounded-full px-4 py-1.5 ${view === v ? "bg-primary text-white" : "text-muted hover:text-ink"}`}
              >
                {VIEW_LABEL[v]}
              </Link>
            ))}
          </div>
        }
      />

      {releasedSlots > 0 && (
        <div
          role="status"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/30 bg-accent/8 px-5 py-3 text-sm"
        >
          <p>
            <span className="font-medium">
              {releasedSlots === 1 ? "Se liberó 1 lugar" : `Se liberaron ${releasedSlots} lugares`}
            </span>{" "}
            y se avisó a {openOffers.length} {openOffers.length === 1 ? "persona" : "personas"} de la lista de espera.
            Todavía nadie lo tomó.
          </p>
          <Link href="/admin/lista-espera" className="font-medium text-primary hover:underline">
            Ver avisos →
          </Link>
        </div>
      )}

      {/* Calendarios por profesional */}
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Calendario">
        <Link
          href={qs({ profesional: undefined })}
          role="tab"
          aria-selected={!selectedPro}
          className={`shrink-0 rounded-full border px-4 py-2 text-sm ${!selectedPro ? "border-ink bg-ink text-white" : "border-line bg-surface text-muted hover:text-ink"}`}
        >
          Todos
        </Link>
        {professionals.map((p) => {
          const sel = selectedPro?.id === p.id;
          return (
            <Link
              key={p.id}
              href={qs({ profesional: p.id })}
              role="tab"
              aria-selected={sel}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm ${sel ? "border-ink bg-ink text-white" : "border-line bg-surface text-muted hover:text-ink"} ${p.active ? "" : "opacity-60"}`}
            >
              <span className="size-2.5 rounded-full" style={{ background: colorOf.get(p.id) }} aria-hidden />
              {p.name}
            </Link>
          );
        })}
      </div>

      <Card className="mb-6 flex flex-col gap-4 p-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-2">
          <Link
            href={qs({ fecha: addDays(date, -step) })}
            className={buttonClass("secondary", "sm")}
            aria-label="Anterior"
          >
            ←
          </Link>
          <Link href={qs({ fecha: todayKey() })} className={buttonClass("secondary", "sm")}>
            Hoy
          </Link>
          <Link
            href={qs({ fecha: addDays(date, step) })}
            className={buttonClass("secondary", "sm")}
            aria-label="Siguiente"
          >
            →
          </Link>
          <p className="ml-2 font-medium first-letter:uppercase">{rangeLabel}</p>
        </div>
        <form className="flex flex-wrap items-center gap-2" action="/admin">
          <input type="hidden" name="vista" value={view} />
          {selectedPro && <input type="hidden" name="profesional" value={selectedPro.id} />}
          <input
            type="date"
            name="fecha"
            defaultValue={date}
            className="input w-auto py-1.5 text-sm"
            aria-label="Fecha"
          />
          <Select
            name="servicio"
            defaultValue={sp.servicio ?? ""}
            className="w-auto py-1.5 text-sm"
            aria-label="Servicio"
          >
            <option value="">Todos los servicios</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select name="estado" defaultValue={sp.estado ?? ""} className="w-auto py-1.5 text-sm" aria-label="Estado">
            <option value="">Activos</option>
            {APPOINTMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
          <button className={buttonClass("primary", "sm")}>Filtrar</button>
        </form>
      </Card>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:max-w-2xl sm:grid-cols-4">
        <Stat label="Turnos" value={String(active.length)} />
        <Stat label="Pendientes" value={String(pending)} tone={pending ? "accent" : undefined} />
        <Stat label="Pacientes" value={String(new Set(active.map((a) => a.patientId)).size)} />
        <Stat
          label={view === "dia" ? "Pico en el local" : "Límite del local"}
          value={view === "dia" ? `${dayPeak}${limit ? ` / ${limit}` : ""}` : limit ? `${limit} pac.` : "Sin límite"}
          tone={view === "dia" && limit && dayPeak >= limit ? "accent" : undefined}
        />
      </div>

      {view === "dia" && (
        <div className="overflow-x-auto pb-2">
          <div className="flex min-w-fit gap-2">
            <div className="w-16 shrink-0">
              <div className="h-14" />
              <TimeAxis from={from} to={to} occupancy={occupancy} limit={limit || undefined} />
            </div>
            {shownPros.map((p) => {
              const d = columnData(p, date);
              return (
                <div key={p.id} className={selectedPro ? "min-w-[320px] flex-1" : "w-52 shrink-0"}>
                  <Link
                    href={qs({ profesional: p.id })}
                    className="mb-2 flex h-12 items-center gap-2 rounded-xl px-1 hover:bg-sunken"
                  >
                    <Avatar name={p.name} src={p.photoUrl} size={32} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      <span className="block text-xs text-muted">
                        {d.groups.reduce((n, g) => n + g.items.length, 0)} turnos
                      </span>
                    </span>
                  </Link>
                  <CalendarColumn from={from} to={to} color={colorOf.get(p.id)!} {...d} />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view === "semana" &&
        (selectedPro ? (
          <div className="overflow-x-auto pb-2">
            <div className="flex min-w-fit gap-2">
              <div className="w-16 shrink-0">
                <div className="h-10" />
                <TimeAxis from={from} to={to} />
              </div>
              {dayKeys.map((k) => (
                <div key={k} className="w-40 shrink-0 2xl:flex-1">
                  <Link
                    href={qs({ vista: "dia", fecha: k })}
                    className={`mb-2 block h-8 text-sm font-medium first-letter:uppercase hover:text-primary ${k === todayKey() ? "text-primary" : ""}`}
                  >
                    {formatShortDate(dateKeyToDate(k))}
                  </Link>
                  <CalendarColumn
                    from={from}
                    to={to}
                    color={colorOf.get(selectedPro.id)!}
                    {...columnData(selectedPro, k)}
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted">Elegí un profesional arriba para ver su calendario semanal.</p>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
              {dayKeys.map((k) => {
                const dayAppts = appointments.filter((a) => toDateKey(a.start) === k);
                return (
                  <div
                    key={k}
                    className={`rounded-2xl border bg-surface p-3 ${k === todayKey() ? "border-primary" : "border-line"}`}
                  >
                    <Link
                      href={qs({ vista: "dia", fecha: k })}
                      className="mb-3 block text-sm font-medium first-letter:uppercase hover:text-primary"
                    >
                      {formatShortDate(dateKeyToDate(k))}
                      <span className="ml-1 text-xs font-normal text-muted">({dayAppts.length})</span>
                    </Link>
                    <div className="space-y-2">
                      {dayAppts.length === 0 && <p className="text-xs text-muted">Sin turnos</p>}
                      {dayAppts.map((a) => (
                        <Link
                          key={a.id}
                          href={`/admin/turnos/${a.id}`}
                          className="block rounded-lg border-l-[3px] bg-canvas px-2.5 py-2 text-xs hover:bg-sunken"
                          style={{
                            borderColor: a.status === "PENDING" ? "var(--c-accent)" : colorOf.get(a.professionalId),
                          }}
                        >
                          <span className="font-medium">{formatTime(a.start)}</span> {a.patient.name}
                          <span className="block truncate text-muted">{a.service.name}</span>
                          <span className="block truncate text-muted">{a.professional.name}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ))}

      {view === "lista" &&
        (appointments.length === 0 ? (
          <Card className="p-10 text-center text-muted">No hay turnos para este día con los filtros elegidos.</Card>
        ) : (
          <Card className="divide-y divide-line">
            {appointments.map((a) => (
              <div key={a.id} className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[90px_1fr_auto] lg:items-center">
                <div>
                  <p className="font-serif text-2xl leading-none">{formatTime(a.start)}</p>
                  <p className="mt-1 text-xs text-muted">a {formatTime(a.end)}</p>
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/turnos/${a.id}`} className="font-medium hover:text-primary">
                      {a.patient.name}
                    </Link>
                    <StatusBadge status={a.status} />
                  </div>
                  <p className="flex items-center gap-1.5 text-sm text-muted">
                    <span
                      className="size-2 rounded-full"
                      style={{ background: colorOf.get(a.professionalId) }}
                      aria-hidden
                    />
                    {a.professional.name} · {a.service.name} · {MODALITY_LABEL[a.modality]}
                  </p>
                  <p className="text-sm text-muted">
                    {a.patient.phone && (
                      <>
                        <a
                          href={whatsappTo(a.patient.phone)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary hover:underline"
                        >
                          {a.patient.phone}
                        </a>
                        {" · "}
                      </>
                    )}
                    {!a.patient.deletedAt && (
                      <a href={`mailto:${a.patient.email}`} className="hover:text-ink">
                        {a.patient.email}
                      </a>
                    )}
                    {a.coverage ? ` · ${a.coverage}` : a.patient.insurance ? ` · ${a.patient.insurance.name}` : ""}
                  </p>
                  {a.notes && <p className="text-sm italic text-muted">“{a.notes}”</p>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
                  <StatusActions id={a.id} status={a.status} isPast={a.start <= now} />
                  <Link href={`/admin/turnos/${a.id}`} className={buttonClass("ghost", "sm")}>
                    Ficha
                  </Link>
                </div>
              </div>
            ))}
          </Card>
        ))}

      {view !== "lista" && (
        <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded border border-line bg-surface" /> Horario de atención
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="size-3 rounded border border-line"
              style={{
                background: "repeating-linear-gradient(135deg, var(--c-sunken) 0 3px, var(--c-canvas) 3px 6px)",
              }}
            />
            Fuera de horario
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded bg-danger/15" /> Bloqueo
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded border-l-[3px] border-accent bg-accent/10" /> Pendiente de confirmar
          </span>
          {view === "dia" && <span>“pac.” = pico de pacientes en el local en esa hora</span>}
        </p>
      )}
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "accent" }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={`font-serif text-2xl ${tone === "accent" ? "text-accent" : ""}`}>{value}</p>
    </div>
  );
}
