import "server-only";
import type { Prisma, User } from "@prisma/client";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";

/**
 * Derechos del titular de los datos (Ley 25.326): acceso y supresión.
 * Si agregás una tabla o un campo con datos personales, sumalo a las dos funciones.
 */

/**
 * Pedidos de lista de espera de la persona. Los que hizo sin cuenta se buscan por email,
 * pero solo si lo confirmó: si no, cualquiera podría ver o borrar los de otra persona.
 */
function ownWaitlist(user: User): Prisma.WaitlistEntryWhereInput {
  return { OR: [{ userId: user.id }, ...(user.emailVerified ? [{ email: user.email }] : [])] };
}

/** Todo lo que el sitio guarda de una persona, sin claves ni datos de otros. */
export async function exportUserData(user: User) {
  const [insurance, appointments, waitlist, activity] = await Promise.all([
    user.insuranceId ? prisma.insurance.findUnique({ where: { id: user.insuranceId } }) : null,
    prisma.appointment.findMany({
      where: { patientId: user.id },
      include: { service: { select: { name: true } }, professional: { select: { name: true } } },
      orderBy: { start: "asc" },
    }),
    prisma.waitlistEntry.findMany({
      where: ownWaitlist(user),
      include: {
        service: { select: { name: true } },
        professional: { select: { name: true } },
        offers: { orderBy: { createdAt: "asc" } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.auditLog.findMany({
      where: { OR: [{ actorId: user.id }, { entity: "User", entityId: user.id }] },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  return {
    generado: new Date(),
    cuenta: {
      nombre: user.name,
      email: user.email,
      emailConfirmado: user.emailVerified,
      telefono: user.phone,
      foto: user.image,
      cobertura: insurance?.name ?? null,
      numeroDeAfiliado: user.insuranceNumber,
      notas: user.notes,
      consentimiento: { fecha: user.consentAt, version: user.consentVersion },
      creada: user.createdAt,
      modificada: user.updatedAt,
    },
    turnos: appointments.map((a) => ({
      servicio: a.service.name,
      profesional: a.professional.name,
      inicio: a.start,
      fin: a.end,
      estado: a.status,
      modalidad: a.modality,
      cobertura: a.coverage,
      comentarios: a.notes,
      reservado: a.createdAt,
      cancelado: a.cancelledAt,
      recordatorioEnviado: a.reminderSentAt,
    })),
    listaDeEspera: waitlist.map((w) => ({
      servicio: w.service.name,
      profesional: w.professional?.name ?? null,
      nombre: w.name,
      email: w.email,
      telefono: w.phone,
      fechaPreferida: w.preferredDate,
      comentarios: w.notes,
      estado: w.status,
      consentimiento: { fecha: w.consentAt, version: w.consentVersion },
      creado: w.createdAt,
      cerrado: w.closedAt,
      avisos: w.offers.map((o) => ({
        turnoOfrecido: o.start,
        enviado: o.createdAt,
        email: o.emailStatus,
        whatsapp: o.whatsappStatus,
      })),
    })),
    actividad: activity.map((l) => ({ fecha: l.createdAt, accion: l.action, sobre: l.entity, detalle: l.data })),
  };
}

/**
 * Anonimiza la cuenta de un paciente: borra lo que permite identificarlo y conserva sus
 * turnos con fecha, servicio, profesional y estado. No se puede deshacer.
 * Devuelve los turnos futuros que canceló, para ofrecer esos lugares.
 */
export async function anonymizeUser(user: User) {
  return prisma.$transaction(async (tx) => {
    const upcoming = await tx.appointment.findMany({
      where: { patientId: user.id, status: { in: ["PENDING", "CONFIRMED"] }, start: { gt: new Date() } },
    });
    await tx.appointment.updateMany({
      where: { id: { in: upcoming.map((a) => a.id) } },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    // La cobertura incluye el número de afiliado, y los comentarios son texto libre.
    await tx.appointment.updateMany({ where: { patientId: user.id }, data: { notes: null, coverage: null } });
    await tx.waitlistEntry.deleteMany({ where: ownWaitlist(user) });
    await tx.verificationToken.deleteMany({ where: { userId: user.id } });
    // Las claves del rate limit terminan con el email o el id.
    await tx.rateLimit.deleteMany({
      where: { OR: [{ key: { endsWith: `:${user.email}` } }, { key: { endsWith: `:${user.id}` } }] },
    });
    await tx.user.update({
      where: { id: user.id },
      data: {
        name: "Cuenta eliminada",
        email: `eliminado-${user.id}@anonimo.invalid`, // .invalid no existe: nunca recibe emails
        emailVerified: null,
        passwordHash: null,
        image: null,
        phone: null,
        insuranceId: null,
        insuranceNumber: null,
        notes: null,
        deletedAt: new Date(),
        sessionVersion: { increment: 1 },
      },
    });
    await audit(tx, {
      actorId: user.id,
      action: "ACCOUNT_DELETED",
      entity: "User",
      entityId: user.id,
      data: { cancelled: upcoming.length },
    });
    return upcoming;
  });
}
