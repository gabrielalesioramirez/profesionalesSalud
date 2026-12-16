import { clinicConfig } from "@/config/clinic";

/**
 * Utilidades de fecha. Toda la agenda se razona en "hora local del
 * consultorio" (clinicConfig.timeZone). En la base se guardan instantes UTC.
 * Un "dateKey" es un día calendario local con formato YYYY-MM-DD.
 */

const { timeZone, utcOffset, locale } = clinicConfig;

const keyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const hmFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Día calendario local (YYYY-MM-DD) de un instante. */
export function toDateKey(date: Date): string {
  return keyFormatter.format(date);
}

/** Hora local "HH:MM" de un instante. */
export function toTimeKey(date: Date): string {
  return hmFormatter.format(date);
}

/** Instante UTC correspondiente a un día y hora local. */
export function zonedDate(dateKey: string, time: string): Date {
  return new Date(`${dateKey}T${time}:00${utcOffset}`);
}

export function todayKey(): string {
  return toDateKey(new Date());
}

export function addDays(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 = domingo … 6 = sábado (el día de la semana no depende de la zona). */
export function weekdayOf(dateKey: string): number {
  return new Date(`${dateKey}T00:00:00Z`).getUTCDay();
}

/** Lunes de la semana del día dado. */
export function startOfWeek(dateKey: string): string {
  const wd = weekdayOf(dateKey);
  return addDays(dateKey, wd === 0 ? -6 : 1 - wd);
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  // Descarta días que no existen (2026-02-30): llegan por la URL y romperían la página.
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

export function isTimeKey(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

function fmt(date: Date, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(date);
}

/** "martes 16 de diciembre" */
export function formatLongDate(date: Date) {
  return fmt(date, { weekday: "long", day: "numeric", month: "long" });
}

/** "mar 16 dic" */
export function formatShortDate(date: Date) {
  return fmt(date, { weekday: "short", day: "numeric", month: "short" });
}

/** "16:30" */
export function formatTime(date: Date) {
  return toTimeKey(date);
}

/** Fecha y hora completas: "martes 16 de diciembre, 16:30 h" */
export function formatDateTime(date: Date) {
  return `${formatLongDate(date)}, ${formatTime(date)} h`;
}

/** Interpreta un dateKey como fecha para formatear (mediodía local, sin saltos de día). */
export function dateKeyToDate(dateKey: string): Date {
  return zonedDate(dateKey, "12:00");
}
