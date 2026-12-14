import Link from "next/link";
import { STATUS_LABEL, type AppointmentStatus } from "@/lib/constants";
import { formatTime, minutesToTime } from "@/lib/time";

/** Píxeles por minuto del calendario (60 min ≈ 66 px). */
const PPM = 1.1;

/** Colores sobrios para distinguir a cada profesional. */
export const PRO_COLORS = ["#56684F", "#A86F4C", "#58708A", "#86688A", "#7A8546", "#9A5B57", "#4F7F7A"];

export type CalendarGroup = {
  key: string;
  start: Date;
  end: Date;
  startMin: number;
  endMin: number;
  serviceName: string;
  capacity: number;
  items: { id: string; patientName: string; status: string }[];
};

export type Interval = { start: number; end: number; label?: string };

function Hours({ from, to }: { from: number; to: number }) {
  const hours = [];
  for (let m = Math.ceil(from / 60) * 60; m < to; m += 60) hours.push(m);
  return (
    <>
      {hours.map((m) => (
        <div key={m} className="absolute inset-x-0 border-t border-line/70" style={{ top: (m - from) * PPM }} />
      ))}
    </>
  );
}

export function TimeAxis({
  from,
  to,
  occupancy,
  limit,
}: {
  from: number;
  to: number;
  /** Pico de pacientes en el local por hora (clave = minuto de inicio). */
  occupancy?: Map<number, number>;
  limit?: number;
}) {
  const hours = [];
  for (let m = Math.ceil(from / 60) * 60; m < to; m += 60) hours.push(m);
  return (
    <div className="relative w-16 shrink-0" style={{ height: (to - from) * PPM }}>
      {hours.map((m) => {
        const occ = occupancy?.get(m) ?? 0;
        const full = !!limit && occ >= limit;
        return (
          <div key={m} className="absolute inset-x-0 -translate-y-2 pr-2 text-right" style={{ top: (m - from) * PPM }}>
            <p className="text-xs text-muted">{minutesToTime(m)}</p>
            {occupancy && (
              <p
                className={`text-[10px] ${full ? "font-semibold text-accent" : "text-muted/80"}`}
                title="Pico de pacientes en el consultorio en esa hora"
              >
                {occ}
                {limit ? `/${limit}` : ""} pac.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function CalendarColumn({
  from,
  to,
  color,
  work,
  off,
  groups,
}: {
  from: number;
  to: number;
  color: string;
  work: Interval[];
  off: Interval[];
  groups: CalendarGroup[];
}) {
  const clip = (m: number) => Math.min(Math.max(m, from), to);
  return (
    <div
      className="relative overflow-hidden rounded-xl border border-line"
      style={{
        height: (to - from) * PPM,
        background: "repeating-linear-gradient(135deg, var(--c-sunken) 0 6px, var(--c-canvas) 6px 12px)",
      }}
    >
      {work.map((w, i) => (
        <div
          key={`w${i}`}
          className="absolute inset-x-0 bg-surface"
          style={{ top: (clip(w.start) - from) * PPM, height: (clip(w.end) - clip(w.start)) * PPM }}
        />
      ))}
      <Hours from={from} to={to} />
      {off.map((o, i) => (
        <div
          key={`o${i}`}
          className="absolute inset-x-0 flex items-start justify-center border-y border-danger/20 bg-danger/6 pt-1 text-[11px] text-danger"
          style={{ top: (clip(o.start) - from) * PPM, height: Math.max(18, (clip(o.end) - clip(o.start)) * PPM) }}
        >
          {o.label}
        </div>
      ))}
      {groups.map((g) => {
        const pending = g.items.some((i) => i.status === "PENDING");
        const top = (clip(g.startMin) - from) * PPM;
        const height = Math.max(28, (clip(g.endMin) - clip(g.startMin)) * PPM - 2);
        return (
          <div
            key={g.key}
            className="absolute inset-x-1 overflow-hidden rounded-lg border-l-[3px] px-2 py-1 text-[11px] leading-tight"
            style={{ top: top + 1, height, borderColor: pending ? "var(--c-accent)" : color, background: `${color}1f` }}
          >
            <p className="flex gap-1 font-medium text-ink">
              <span className="truncate">
                {formatTime(g.start)} · {g.serviceName}
              </span>
              {g.capacity > 1 && (
                <span className="shrink-0 font-normal text-muted">
                  {g.items.length}/{g.capacity}
                </span>
              )}
            </p>
            {g.items.map((it) => (
              <Link
                key={it.id}
                href={`/admin/turnos/${it.id}`}
                className="block truncate text-ink/80 hover:underline"
                title={`${it.patientName} · ${STATUS_LABEL[it.status as AppointmentStatus] ?? it.status}`}
              >
                {it.patientName}
                {it.status === "PENDING" && <span className="text-accent"> · pendiente</span>}
              </Link>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export const CALENDAR_PPM = PPM;
