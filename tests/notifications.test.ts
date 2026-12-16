import type { AppointmentStatus } from "@/generated/prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clinicConfig } from "@/config/clinic";
import { prisma } from "@/lib/db";
import { form, resetDb } from "./helpers";

const pending = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", () => ({ after: (fn: () => unknown) => pending.push(fn) }));
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  requireAdmin: async () => ({ id: "admin", role: "ADMIN" }),
}));
type Mail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: string }[];
};
const out = vi.hoisted(() => ({
  mails: [] as unknown[],
  whatsapps: [] as { to: string }[],
  email: "SENT",
  whatsapp: "SKIPPED",
}));
vi.mock("@/lib/messaging", async (orig) => ({
  ...(await orig<typeof import("@/lib/messaging")>()),
  sendEmail: async (m: unknown) => {
    out.mails.push(m);
    return { status: out.email };
  },
  sendWhatsAppTemplate: async (m: { to: string }) => {
    out.whatsapps.push(m);
    return { status: out.whatsapp };
  },
}));

const { notify, sendDueReminders } = await import("@/lib/notifications");
const { setAppointmentStatus } = await import("@/actions/admin/appointments");
const { GET } = await import("@/app/api/cron/recordatorios/route");

const HOUR = 3_600_000;
const mails = () => out.mails as Mail[];
let ids: { patientId: string; professionalId: string; serviceId: string };

function appointment(o: { inHours: number; bookedHoursAgo?: number; status?: AppointmentStatus }) {
  const start = new Date(Date.now() + o.inHours * HOUR);
  return prisma.appointment.create({
    data: {
      ...ids,
      start,
      end: new Date(start.getTime() + HOUR),
      status: o.status ?? "CONFIRMED",
      createdAt: new Date(Date.now() - (o.bookedHoursAgo ?? 72) * HOUR),
    },
  });
}

beforeEach(async () => {
  await resetDb();
  pending.length = 0;
  Object.assign(out, { mails: [], whatsapps: [], email: "SENT", whatsapp: "SKIPPED" });
  const patient = await prisma.user.create({
    data: { name: "Lucía <b>Benítez", email: "lucia@test.test", phone: "351 612-3344" },
  });
  const service = await prisma.service.create({
    data: { name: "Kine & <i>RPG", slug: "kine", category: "Kinesiología", description: "x", durationMin: 60 },
  });
  const pro = await prisma.professional.create({
    data: { name: "Lic. Paz", title: "t", license: "l", specialty: "s", bio: "b" },
  });
  ids = { patientId: patient.id, professionalId: pro.id, serviceId: service.id };
});

describe("emails de turnos", () => {
  it("reserva: texto, HTML escapado y .ics adjunto", async () => {
    const a = await appointment({ inHours: 48 });
    await notify({ type: "APPOINTMENT_BOOKED", appointmentId: a.id });
    const [m] = mails();
    expect(m).toMatchObject({ to: "lucia@test.test", subject: expect.stringMatching(/confirmado/) });
    expect(m.text).toContain("Kine & <i>RPG con Lic. Paz");
    expect(m.html).toContain("Kine &amp; &lt;i&gt;RPG");
    expect(m.html).not.toContain("<i>");
    expect(m.attachments?.[0]).toMatchObject({
      filename: "turno.ics",
      content: expect.stringContaining(`UID:${a.id}@turnos`),
    });
  });

  it("si el consultorio tiene que confirmar, no dice que está confirmado", async () => {
    const a = await appointment({ inHours: 48, status: "PENDING" });
    await notify({ type: "APPOINTMENT_BOOKED", appointmentId: a.id });
    expect(mails()[0].subject).toMatch(/Recibimos tu pedido/);
  });

  it("reprogramación: menciona el horario anterior y adjunta el .ics", async () => {
    const before = await appointment({ inHours: 48, status: "CANCELLED" });
    const a = await appointment({ inHours: 72 });
    await notify({ type: "APPOINTMENT_RESCHEDULED", appointmentId: a.id, previousId: before.id });
    expect(mails()[0].text).toMatch(/Antes era el/);
    expect(mails()[0].attachments).toHaveLength(1);
  });

  it("cancelación: el texto cambia según quién canceló y no lleva .ics", async () => {
    const a = await appointment({ inHours: 48, status: "CANCELLED" });
    await notify({ type: "APPOINTMENT_CANCELLED", appointmentId: a.id, by: "PATIENT" });
    await notify({ type: "APPOINTMENT_CANCELLED", appointmentId: a.id, by: "STAFF" });
    expect(mails().map((m) => m.subject)).toEqual([
      expect.stringMatching(/^Cancelaste/),
      expect.stringMatching(/^Cancelamos/),
    ]);
    expect(mails()[0].attachments).toBeUndefined();
  });

  it("reabrir un turno que ya pasó no le escribe al paciente", async () => {
    const a = await appointment({ inHours: -48 });
    await notify({ type: "APPOINTMENT_STATUS_CHANGED", appointmentId: a.id, from: "CANCELLED", status: "CONFIRMED" });
    expect(mails()).toHaveLength(0);
  });

  it("desde el panel se envía después de responder, y repetir el mismo estado no repite el aviso", async () => {
    const a = await appointment({ inHours: 48, status: "PENDING" });
    await setAppointmentStatus(null, form({ id: a.id, status: "CONFIRMED" }));
    expect(mails()).toHaveLength(0);
    await Promise.all(pending.map((fn) => fn()));
    expect(mails()).toHaveLength(1);
    await setAppointmentStatus(null, form({ id: a.id, status: "CONFIRMED" }));
    expect(pending).toHaveLength(1);
  });
});

describe("qué cambios de estado mandan email", () => {
  const attendance = (value: "none" | "thanks") =>
    vi.spyOn(clinicConfig.notifications, "attendance", "get").mockReturnValue(value);
  afterEach(() => void vi.restoreAllMocks());

  /** Marca los estados uno tras otro desde el panel y devuelve los asuntos de los emails que salieron. */
  async function mark(inHours: number, from: AppointmentStatus, ...statuses: AppointmentStatus[]) {
    const a = await appointment({ inHours, status: from });
    for (const status of statuses) {
      expect(await setAppointmentStatus(null, form({ id: a.id, status }))).toEqual({ ok: true });
      for (const fn of pending.splice(0)) await fn();
    }
    return mails().map((m) => m.subject.split(" · ")[0]);
  }

  it("por defecto la asistencia no se avisa", () => {
    expect(clinicConfig.notifications.attendance).toBe("none");
  });

  it.each<[string, number, AppointmentStatus, AppointmentStatus, string[]]>([
    ["confirmar un pedido", 48, "PENDING", "CONFIRMED", ["Tu turno está confirmado"]],
    ["cancelar un turno próximo", 48, "CONFIRMED", "CANCELLED", ["Cancelamos tu turno"]],
    ["reabrir uno que ya pasó", -48, "COMPLETED", "CONFIRMED", []],
    ["cancelar uno que ya pasó", -48, "CONFIRMED", "CANCELLED", []],
    ["asistió", -2, "CONFIRMED", "COMPLETED", []],
    ["ausente", -2, "CONFIRMED", "NO_SHOW", []],
    ["corregir ausente por asistió", -2, "NO_SHOW", "COMPLETED", []],
  ])("%s", async (_, inHours, from, to, subjects) => {
    expect(await mark(inHours, from, to)).toEqual(subjects);
  });

  it("con thanks agradece la asistencia, sin hablar de registros", async () => {
    attendance("thanks");
    expect(await mark(-2, "CONFIRMED", "COMPLETED")).toEqual(["Gracias por tu visita"]);
    expect(mails()[0].text).not.toMatch(/registramos/i);
  });

  it("con thanks la ausencia tampoco se avisa", async () => {
    attendance("thanks");
    expect(await mark(-2, "CONFIRMED", "NO_SHOW")).toEqual([]);
  });

  it.each<[string, AppointmentStatus, AppointmentStatus[]]>([
    ["directa", "NO_SHOW", ["COMPLETED"]],
    ["pasando por Reabrir, como en el panel", "CONFIRMED", ["NO_SHOW", "CONFIRMED", "COMPLETED"]],
  ])("con thanks, corregir ausente por asistió no notifica: %s", async (_, from, statuses) => {
    attendance("thanks");
    expect(await mark(-2, from, ...statuses)).toEqual([]);
  });

  it("con thanks, reabrir y volver a marcar asistió no agradece dos veces", async () => {
    attendance("thanks");
    expect(await mark(-2, "CONFIRMED", "COMPLETED", "CONFIRMED", "COMPLETED")).toEqual(["Gracias por tu visita"]);
  });

  it("deshacer una asistencia marcada por error en un turno próximo no lo confirma de nuevo", async () => {
    const a = await appointment({ inHours: 48 });
    await notify({ type: "APPOINTMENT_STATUS_CHANGED", appointmentId: a.id, from: "COMPLETED", status: "CONFIRMED" });
    expect(mails()).toHaveLength(0);
    await notify({ type: "APPOINTMENT_STATUS_CHANGED", appointmentId: a.id, from: "CANCELLED", status: "CONFIRMED" });
    expect(mails()).toHaveLength(1);
  });
});

describe("recordatorios", () => {
  it("solo los confirmados de las próximas 24 h reservados con anticipación", async () => {
    const due = await appointment({ inHours: 23 });
    await appointment({ inHours: 30 }); // todavía falta
    await appointment({ inHours: -1 }); // ya pasó
    await appointment({ inHours: 20, status: "PENDING" });
    await appointment({ inHours: 20, status: "CANCELLED" });
    await appointment({ inHours: 10, bookedHoursAgo: 1 }); // recién reservado
    expect(await sendDueReminders()).toEqual({ sent: 1, failed: 0, skipped: 0 });
    expect(out.whatsapps).toHaveLength(1);
    expect((await prisma.appointment.findUniqueOrThrow({ where: { id: due.id } })).reminderSentAt).not.toBeNull();
    expect(await sendDueReminders()).toEqual({ sent: 0, failed: 0, skipped: 0 });
    expect(mails()).toHaveLength(1);
  });

  it("dos corridas a la vez no lo mandan dos veces", async () => {
    await appointment({ inHours: 23 });
    const runs = await Promise.all([sendDueReminders(), sendDueReminders()]);
    expect(runs[0].sent + runs[1].sent).toBe(1);
    expect(mails()).toHaveLength(1);
  });

  it("si fallan todos los canales, reintenta en la próxima corrida", async () => {
    await appointment({ inHours: 23 });
    out.email = "FAILED";
    expect(await sendDueReminders()).toEqual({ sent: 0, failed: 1, skipped: 0 });
    out.email = "SENT";
    expect(await sendDueReminders()).toEqual({ sent: 1, failed: 0, skipped: 0 });
  });

  it("la ruta exige el secreto del cron", async () => {
    await appointment({ inHours: 23 });
    const call = (authorization?: string) =>
      GET(new Request("http://localhost/api/cron/recordatorios", { headers: authorization ? { authorization } : {} }));
    expect((await call()).status).toBe(401);
    expect((await call("Bearer undefined")).status).toBe(401);
    expect((await call("Bearer otro")).status).toBe(401);
    expect(mails()).toHaveLength(0);
    const ok = await call("Bearer secreto-del-cron-de-los-tests");
    expect(await ok.json()).toEqual({ sent: 1, failed: 0, skipped: 0 });
  });
});
