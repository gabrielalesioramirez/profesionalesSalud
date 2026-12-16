import type { Service } from "@/generated/prisma/client";
import Link from "next/link";
import { clinicConfig } from "@/config/clinic";
import { prisma } from "@/lib/db";
import { getCurrentUser, isAdmin } from "@/lib/session";
import { getNextAvailable, getSlotsByDay } from "@/lib/availability";
import { canPatientChange } from "@/lib/booking";
import { MODALITY_LABEL, groupFormatLabel } from "@/lib/constants";
import { formatDuration, formatPrice } from "@/lib/format";
import {
  addDays,
  dateKeyToDate,
  formatDateTime,
  formatLongDate,
  formatShortDate,
  isDateKey,
  isTimeKey,
  todayKey,
  weekdayOf,
  zonedDate,
} from "@/lib/time";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmForm } from "@/components/booking/confirm-form";
import { WaitlistForm } from "@/components/booking/waitlist-form";
import { ServiceInfo } from "@/components/booking/service-info";
import { ConsentCard } from "@/components/site/consent-card";
import { hasConsent } from "@/lib/consent";
import { ResendVerificationButton } from "@/components/auth/password-forms";
import { captchaSiteKey } from "@/lib/captcha";

export const metadata = { title: "Reservar turno" };
export const dynamic = "force-dynamic";

type Search = {
  servicio?: string;
  profesional?: string;
  fecha?: string;
  hora?: string;
  reprogramar?: string;
  /** Pedido de lista de espera desde el que llegó el aviso. */
  espera?: string;
};

const STEP_LABELS = ["Servicio", "Profesional", "Día y horario", "Confirmación"];

function Steps({ current, links }: { current: number; links: (string | null)[] }) {
  return (
    <ol className="mb-10 grid grid-cols-4 gap-2 text-xs sm:text-sm">
      {STEP_LABELS.map((label, i) => {
        const state = i < current ? "done" : i === current ? "current" : "todo";
        const content = (
          <>
            <span className={`block h-1 rounded-full ${state === "todo" ? "bg-line" : "bg-primary"}`} />
            <span className={`mt-2 block ${state === "current" ? "font-medium text-ink" : "text-muted"}`}>
              {i + 1}. {label}
            </span>
          </>
        );
        const href = links[i];
        return (
          <li key={label}>
            {state === "done" && href ? (
              <Link href={href} className="block hover:opacity-80">
                {content}
              </Link>
            ) : (
              content
            )}
          </li>
        );
      })}
    </ol>
  );
}

export default async function BookingPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();

  // ── Reprogramación: servicio y profesional quedan fijos ────────────
  let reschedule: Awaited<ReturnType<typeof loadReschedule>> = null;
  if (sp.reprogramar) {
    reschedule = await loadReschedule(sp.reprogramar, user?.id);
    if (!reschedule) {
      return (
        <div className="container-page max-w-3xl py-14">
          <Card className="p-8">
            <h1 className="text-2xl">No es posible reprogramar este turno</h1>
            <p className="mt-2 text-muted">
              El turno no existe, no te pertenece o ya pasó el plazo de {clinicConfig.booking.cancellationHours} h
              previsto en la política de cancelación.
            </p>
            <ButtonLink href="/mis-turnos" className="mt-6" variant="secondary">
              Volver a mis turnos
            </ButtonLink>
          </Card>
        </div>
      );
    }
  }

  const serviceId = reschedule?.serviceId ?? sp.servicio;
  const professionalIdParam = reschedule?.professionalId ?? sp.profesional;

  const [service, professional] = await Promise.all([
    serviceId ? prisma.service.findFirst({ where: { id: serviceId, active: true } }) : null,
    professionalIdParam
      ? prisma.professional.findFirst({
          where: { id: professionalIdParam, active: true },
          include: { services: { select: { serviceId: true } } },
        })
      : null,
  ]);
  const proOffersService = !!(service && professional?.services.some((s) => s.serviceId === service.id));
  const pro = professional && (!service || proOffersService) ? professional : null;

  const base: Record<string, string> = {};
  if (reschedule) base.reprogramar = reschedule.id;
  else if (sp.espera && /^[a-z0-9]+$/i.test(sp.espera)) base.espera = sp.espera;
  const href = (params: Partial<Record<keyof Search, string | undefined>>) => {
    const q = new URLSearchParams(base);
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    const s = q.toString();
    return `/reservar${s ? `?${s}` : ""}`;
  };

  const hora = isTimeKey(sp.hora) ? sp.hora : undefined;
  const step = !service ? 0 : !pro ? 1 : !hora ? 2 : 3;
  const stepLinks = [
    reschedule ? null : href({ profesional: sp.profesional && !service ? sp.profesional : undefined }),
    reschedule || !service ? null : href({ servicio: service.id }),
    service && pro ? href({ servicio: service.id, profesional: pro.id, fecha: sp.fecha }) : null,
    null,
  ];

  return (
    <div className="container-page max-w-4xl py-12 sm:py-16">
      <div className="mb-8 space-y-2">
        <p className="eyebrow">{reschedule ? "Reprogramar turno" : "Reserva online"}</p>
        <h1 className="text-4xl">{reschedule ? "Elegí un nuevo horario" : "Reservá tu turno"}</h1>
        {reschedule && (
          <p className="text-muted">
            Turno actual: {reschedule.service.name} con {reschedule.professional.name},{" "}
            {formatDateTime(reschedule.start)}. Se cancelará al confirmar el nuevo horario.
          </p>
        )}
      </div>
      {isAdmin(user?.role) && (
        <p role="note" className="mb-8 rounded-2xl border border-accent/30 bg-accent/8 px-5 py-4 text-sm">
          Estás con una cuenta de administración: podés consultar la disponibilidad, pero no reservar turnos.{" "}
          <Link href="/admin" className="font-medium text-primary hover:underline">
            Ir al panel
          </Link>
        </p>
      )}
      <Steps current={step} links={stepLinks} />

      {step === 0 && <ServiceStep professional={professional} href={href} />}
      {step === 1 && service && <ProfessionalStep service={service} href={href} />}
      {step === 2 && service && pro && (
        <SlotStep
          service={service}
          professional={pro}
          fecha={sp.fecha}
          rescheduleId={reschedule?.id}
          href={href}
          user={user}
        />
      )}
      {step === 3 && service && pro && hora && (
        <ConfirmStep
          service={service}
          professional={pro}
          fecha={sp.fecha}
          hora={hora}
          rescheduleId={reschedule?.id}
          fromWaitlist={!!base.espera}
          user={user}
          href={href}
        />
      )}
    </div>
  );
}

async function loadReschedule(id: string, userId?: string) {
  if (!userId) return null;
  const appt = await prisma.appointment.findUnique({
    where: { id },
    include: { service: true, professional: true },
  });
  if (!appt || appt.patientId !== userId || !canPatientChange(appt)) return null;
  return appt;
}

type Href = (params: Partial<Record<keyof Search, string | undefined>>) => string;
type ServiceRow = Service;
type ProRow = { id: string; name: string; title: string; specialty: string; photoUrl: string | null };

// ── Paso 1: servicio ───────────────────────────────────────────────
async function ServiceStep({
  professional,
  href,
}: {
  professional: (ProRow & { services: { serviceId: string }[] }) | null;
  href: Href;
}) {
  const services = await prisma.service.findMany({
    where: {
      active: true,
      ...(professional ? { id: { in: professional.services.map((s) => s.serviceId) } } : {}),
      professionals: { some: { professional: { active: true } } },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  const categories = [...new Set(services.map((s) => s.category))];

  return (
    <div className="space-y-8">
      {professional ? (
        <Card className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3">
            <Avatar name={professional.name} src={professional.photoUrl} size={44} />
            <div>
              <p className="text-sm text-muted">Reservando con</p>
              <p className="font-medium">{professional.name}</p>
            </div>
          </div>
          <Link href="/reservar" className="text-sm text-primary hover:underline">
            Cambiar
          </Link>
        </Card>
      ) : (
        <p className="text-muted">
          ¿Preferís empezar por el profesional?{" "}
          <Link href="/#equipo" className="font-medium text-primary hover:underline">
            Ver el equipo
          </Link>
        </p>
      )}
      {categories.map((cat) => (
        <section key={cat}>
          <h2 className="mb-3 text-lg text-muted">{cat}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {services
              .filter((s) => s.category === cat)
              .map((s) => (
                <div
                  key={s.id}
                  className="group relative flex flex-col rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-primary hover:bg-primary-soft/40"
                >
                  <Link
                    href={href({ servicio: s.id, profesional: professional?.id })}
                    className="pr-9 font-serif text-xl leading-snug after:absolute after:inset-0 after:rounded-2xl group-hover:text-primary"
                  >
                    {s.name}
                  </Link>
                  {s.description && <ServiceInfo name={s.name} description={s.description} />}
                  <ul className="mt-3 flex flex-wrap gap-1.5 text-sm">
                    <li className="rounded-full bg-primary-soft px-2.5 py-0.5 text-primary">
                      {formatDuration(s.durationMin)}
                    </li>
                    <li className="rounded-full bg-primary-soft px-2.5 py-0.5 text-primary">
                      {MODALITY_LABEL[s.modality]}
                    </li>
                    <li className="rounded-full bg-primary-soft px-2.5 py-0.5 text-primary">
                      {groupFormatLabel(s.capacity)}
                    </li>
                  </ul>
                  <p className="mt-auto pt-4 text-lg font-semibold text-ink">
                    {s.price != null ? (
                      formatPrice(s.price)
                    ) : (
                      <span className="text-base font-normal text-muted">Consultar valor</span>
                    )}
                  </p>
                </div>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}

// ── Paso 2: profesional ────────────────────────────────────────────
async function ProfessionalStep({ service, href }: { service: ServiceRow; href: Href }) {
  const pros = await prisma.professional.findMany({
    where: { active: true, services: { some: { serviceId: service.id } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  const next = await Promise.all(pros.map((p) => getNextAvailable(p.id, service.id)));

  return (
    <div className="space-y-6">
      <SelectedService service={service} changeHref="/reservar" />
      <h2 className="text-2xl">¿Con quién querés atenderte?</h2>
      {pros.length === 0 && <p className="text-muted">Por el momento no hay profesionales para este servicio.</p>}
      <div className="grid gap-3">
        {pros.map((p, i) => {
          const n = next[i];
          return (
            <Link
              key={p.id}
              href={href({ servicio: service.id, profesional: p.id, fecha: n?.dateKey })}
              className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-primary sm:flex-row sm:items-center"
            >
              <Avatar name={p.name} src={p.photoUrl} size={56} />
              <div className="flex-1">
                <p className="font-medium">{p.name}</p>
                <p className="text-sm text-muted">{p.specialty}</p>
              </div>
              <div className="text-sm sm:text-right">
                {n ? (
                  <>
                    <p className="text-muted">Próximo turno</p>
                    <p className="font-medium">
                      {formatShortDate(n.slot.start)} · {n.slot.time} h
                    </p>
                    {service.capacity > 1 && (
                      <p className="text-xs text-muted">
                        {n.slot.remaining} de {n.slot.capacity} lugares libres
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-muted">Sin turnos en los próximos {clinicConfig.booking.windowDays} días</p>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// ── Paso 3: día y horario ──────────────────────────────────────────
async function SlotStep({
  service,
  professional,
  fecha,
  rescheduleId,
  href,
  user,
}: {
  service: ServiceRow;
  professional: ProRow;
  fecha?: string;
  rescheduleId?: string;
  href: Href;
  user: Awaited<ReturnType<typeof getCurrentUser>>;
}) {
  const from = todayKey();
  const days = clinicConfig.booking.windowDays + 1;
  const byDay = await getSlotsByDay({
    professionalId: professional.id,
    serviceId: service.id,
    fromKey: from,
    days,
    excludeAppointmentId: rescheduleId,
  });
  const firstAvailable = [...byDay.keys()][0];
  const selected = isDateKey(fecha) ? fecha : (firstAvailable ?? from);
  const slots = byDay.get(selected) ?? [];
  const dayKeys = Array.from({ length: days }, (_, i) => addDays(from, i));

  return (
    <div className="space-y-8">
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectedService service={service} changeHref={rescheduleId ? undefined : "/reservar"} />
        <Card className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <Avatar name={professional.name} src={professional.photoUrl} size={40} />
            <div>
              <p className="text-xs text-muted">Profesional</p>
              <p className="font-medium">{professional.name}</p>
            </div>
          </div>
          {!rescheduleId && (
            <Link href={href({ servicio: service.id })} className="text-sm text-primary hover:underline">
              Cambiar
            </Link>
          )}
        </Card>
      </div>

      <section>
        <h2 className="mb-4 text-2xl">Elegí el día</h2>
        <div className="-mx-5 overflow-x-auto px-5 pb-2 sm:mx-0 sm:px-0">
          <div className="flex gap-2">
            {dayKeys.map((k) => {
              const count = byDay.get(k)?.length ?? 0;
              const d = dateKeyToDate(k);
              const isSel = k === selected;
              const label = formatShortDate(d).split(" ");
              const cls = `flex w-[68px] shrink-0 flex-col items-center rounded-xl border px-2 py-2.5 text-center ${
                isSel
                  ? "border-primary bg-primary text-white"
                  : count
                    ? "border-line bg-surface hover:border-primary"
                    : "border-transparent text-muted/60"
              }`;
              const inner = (
                <>
                  <span className="text-xs first-letter:uppercase">{label[0]?.replace(".", "")}</span>
                  <span className="font-serif text-xl leading-tight">{label[1]}</span>
                  <span className="text-[11px]">{label[2]?.replace(".", "")}</span>
                  {weekdayOf(k) !== 0 && (
                    <span className={`mt-1 text-[10px] ${isSel ? "text-white/80" : "text-muted"}`}>
                      {count ? `${count} turnos` : "—"}
                    </span>
                  )}
                </>
              );
              return count ? (
                <Link
                  key={k}
                  href={href({ servicio: service.id, profesional: professional.id, fecha: k })}
                  className={cls}
                  aria-current={isSel ? "date" : undefined}
                >
                  {inner}
                </Link>
              ) : (
                <span key={k} className={cls} aria-disabled>
                  {inner}
                </span>
              );
            })}
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-1 text-2xl first-letter:uppercase">{formatLongDate(dateKeyToDate(selected))}</h2>
        <p className="mb-4 text-sm text-muted">
          Turnos de {formatDuration(service.durationMin)} · {groupFormatLabel(service.capacity)}
        </p>
        {slots.length === 0 ? (
          <p className="rounded-xl bg-sunken px-4 py-4 text-muted">
            No hay horarios disponibles este día.{" "}
            {firstAvailable && firstAvailable !== selected && (
              <Link
                href={href({ servicio: service.id, profesional: professional.id, fecha: firstAvailable })}
                className="font-medium text-primary hover:underline"
              >
                Ver el próximo día disponible
              </Link>
            )}
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {slots.map((s) => (
              <Link
                key={s.time}
                href={href({ servicio: service.id, profesional: professional.id, fecha: selected, hora: s.time })}
                className="rounded-xl border border-line bg-surface px-3 py-3 text-center transition-colors hover:border-primary hover:bg-primary-soft"
              >
                <span className="block text-lg font-medium">{s.time}</span>
                {s.capacity > 1 && (
                  <span className={`block text-xs ${s.remaining === 1 ? "text-accent" : "text-muted"}`}>
                    {s.remaining === 1 ? "Último lugar" : `${s.remaining} de ${s.capacity} libres`}
                  </span>
                )}
              </Link>
            ))}
          </div>
        )}
      </section>

      {!rescheduleId && (
        <WaitlistForm
          serviceId={service.id}
          professionalId={professional.id}
          preferredDate={selected}
          openByDefault={slots.length === 0}
          defaults={{ name: user?.name ?? "", email: user?.email ?? "", phone: user?.phone ?? "" }}
          captchaSiteKey={user ? null : captchaSiteKey}
        />
      )}
    </div>
  );
}

// ── Paso 4: confirmación ───────────────────────────────────────────
async function ConfirmStep({
  service,
  professional,
  fecha,
  hora,
  rescheduleId,
  fromWaitlist,
  user,
  href,
}: {
  service: ServiceRow;
  professional: ProRow;
  fecha?: string;
  hora: string;
  rescheduleId?: string;
  fromWaitlist?: boolean;
  user: Awaited<ReturnType<typeof getCurrentUser>>;
  href: Href;
}) {
  const backHref = href({ servicio: service.id, profesional: professional.id, fecha });
  const dateKey = isDateKey(fecha) ? fecha : null;
  const slots = dateKey
    ? ((
        await getSlotsByDay({
          professionalId: professional.id,
          serviceId: service.id,
          fromKey: dateKey,
          days: 1,
          excludeAppointmentId: rescheduleId,
        })
      ).get(dateKey) ?? [])
    : [];
  const slot = slots.find((s) => s.time === hora);

  if (!dateKey || !slot) {
    return (
      <Card className="p-8">
        <h2 className="text-2xl">Ese horario ya no está disponible</h2>
        <p className="mt-2 text-muted">
          {fromWaitlist
            ? "Otra persona de la lista de espera confirmó antes. No te preocupes: seguís en la lista y te avisamos si se libera otro lugar."
            : "Alguien lo reservó hace instantes o quedó fuera de la agenda."}
        </p>
        <ButtonLink href={backHref} className="mt-6" variant="secondary">
          Elegir otro horario
        </ButtonLink>
      </Card>
    );
  }

  const start = zonedDate(dateKey, hora);
  const currentUrl = href({ servicio: service.id, profesional: professional.id, fecha: dateKey, hora });
  const insurances = await prisma.insurance.findMany({
    where: { active: true, kind: { not: "PARTICULAR" } },
    orderBy: { name: "asc" },
  });

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_1.4fr]">
      {fromWaitlist && (
        <p
          role="status"
          className="rounded-2xl border border-primary/30 bg-primary-soft px-5 py-4 text-primary-hover lg:col-span-2"
        >
          <span className="font-medium">Se liberó este lugar y estabas en la lista de espera.</span> Confirmalo para
          quedártelo: es para quien confirme primero.
        </p>
      )}
      <Card className="h-fit space-y-4 p-6">
        <p className="eyebrow">Resumen</p>
        <div>
          <p className="text-xl font-medium">{service.name}</p>
          <p className="text-sm text-muted">
            {formatDuration(service.durationMin)} · {groupFormatLabel(service.capacity)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Avatar name={professional.name} src={professional.photoUrl} size={40} />
          <div>
            <p className="font-medium">{professional.name}</p>
            <p className="text-sm text-muted">{professional.title}</p>
          </div>
        </div>
        <div className="rounded-xl bg-primary-soft px-4 py-3">
          <p className="font-medium first-letter:uppercase text-primary-hover">{formatDateTime(start)}</p>
          {slot.capacity > 1 && (
            <p className="text-sm text-primary-hover/80">
              Quedan {slot.remaining} de {slot.capacity} lugares
            </p>
          )}
        </div>
        {service.price != null && (
          <p className="text-sm text-muted">
            Valor particular orientativo: <span className="text-ink">{formatPrice(service.price)}</span>
          </p>
        )}
        <Link href={backHref} className="inline-block text-sm text-primary hover:underline">
          ← Cambiar horario
        </Link>
      </Card>

      <div>
        {user && isAdmin(user.role) ? (
          <Card className="space-y-3 p-7">
            <h2 className="text-2xl">Reserva no disponible</h2>
            <p className="text-muted">
              Las cuentas de administración no pueden reservar turnos. Para probar el flujo, ingresá con una cuenta de
              paciente.
            </p>
            <ButtonLink href="/admin" variant="secondary">
              Volver al panel
            </ButtonLink>
          </Card>
        ) : user && !user.emailVerified ? (
          <Card className="space-y-3 p-7">
            <h2 className="text-2xl">Confirmá tu email para reservar</h2>
            <p className="text-muted">
              Te enviamos un enlace a <span className="text-ink">{user.email}</span>. Abrilo y volvé a esta página: el
              horario elegido no se guarda hasta que confirmes el turno.
            </p>
            <ResendVerificationButton />
          </Card>
        ) : user && !hasConsent(user) ? (
          <ConsentCard />
        ) : user ? (
          <>
            <h2 className="mb-1 text-2xl">Tus datos</h2>
            <p className="mb-6 text-sm text-muted">
              Reservás como <span className="text-ink">{user.name}</span> ({user.email}).
            </p>
            <ConfirmForm
              serviceId={service.id}
              professionalId={professional.id}
              date={dateKey}
              time={hora}
              serviceModality={service.modality}
              reschedule={rescheduleId}
              insurances={insurances}
              policy={clinicConfig.booking.cancellationPolicy}
              defaults={{
                phone: user.phone ?? "",
                insuranceId: user.insurance?.kind === "PARTICULAR" ? "" : (user.insuranceId ?? ""),
                insuranceNumber: user.insuranceNumber ?? "",
              }}
            />
          </>
        ) : (
          <Card className="space-y-4 p-7">
            <h2 className="text-2xl">Un último paso</h2>
            <p className="text-muted">
              Ingresá o creá tu cuenta para confirmar el turno. Vas a volver a este mismo paso con el horario elegido.
            </p>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href={`/ingresar?callbackUrl=${encodeURIComponent(currentUrl)}`}>Ingresar</ButtonLink>
              <ButtonLink href={`/registro?callbackUrl=${encodeURIComponent(currentUrl)}`} variant="secondary">
                Crear cuenta
              </ButtonLink>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

function SelectedService({ service, changeHref }: { service: ServiceRow; changeHref?: string }) {
  return (
    <Card className="flex items-center justify-between gap-3 p-4">
      <div>
        <p className="text-xs text-muted">Servicio</p>
        <p className="font-medium">{service.name}</p>
        <p className="text-xs text-muted">
          {formatDuration(service.durationMin)} · {MODALITY_LABEL[service.modality]}
        </p>
      </div>
      {changeHref && (
        <Link href={changeHref} className="text-sm text-primary hover:underline">
          Cambiar
        </Link>
      )}
    </Card>
  );
}
