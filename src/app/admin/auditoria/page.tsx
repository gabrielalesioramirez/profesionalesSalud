import Link from "next/link";
import type { AuditLog } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import {
  AUDIT_ACTION_LABEL,
  AUDIT_ENTITY_LABEL,
  STATUS_LABEL,
  WAITLIST_STATUS_LABEL,
  WEEKDAYS,
  type AuditAction,
  type AuditEntity,
} from "@/lib/constants";
import { formatDateTime } from "@/lib/time";
import { PageHeader } from "@/components/admin/page-header";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const PAGE_SIZE = 50;

/** Detalle legible de `data`, según la acción. */
function describe(log: AuditLog) {
  const d = log.data as Record<string, string | number | boolean | undefined>;
  const date = (v: unknown) => formatDateTime(new Date(String(v)));
  switch (log.action as AuditAction) {
    case "APPOINTMENT_STATUS":
    case "WAITLIST_STATUS": {
      const labels: Record<string, string> = log.action === "WAITLIST_STATUS" ? WAITLIST_STATUS_LABEL : STATUS_LABEL;
      return `${labels[String(d.from)]} → ${labels[String(d.to)]}`;
    }
    case "APPOINTMENT_RESCHEDULED":
      return `${date(d.from)} → ${date(d.to)}`;
    case "ACCESS_GRANTED":
      return d.newAccount
        ? "Cuenta nueva"
        : d.newPassword
          ? "Cuenta existente, con contraseña nueva"
          : "Cuenta existente";
    case "ACCOUNT_DELETED":
      return d.cancelled ? `Turnos próximos cancelados: ${d.cancelled}` : "";
    case "DELETED":
      if (log.entity === "AvailabilityRule") return `${WEEKDAYS[Number(d.weekday)]}, ${d.startTime} a ${d.endTime}`;
      if (log.entity === "TimeOff") return `${date(d.start)} → ${date(d.end)}`;
      if (log.entity === "WaitlistEntry")
        return `Estaba: ${WAITLIST_STATUS_LABEL[d.status as keyof typeof WAITLIST_STATUS_LABEL]}`;
      return `${d.name}${d.kept ? " (se conserva su historial de turnos)" : ""}`;
    default:
      return "";
  }
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ pagina?: string }> }) {
  await requireAdmin("/admin/auditoria");
  const page = Math.min(Math.max(Math.trunc(Number((await searchParams).pagina)) || 1, 1), 10_000);

  // Se pide una fila de más para saber si hay otra página.
  const rows = await prisma.auditLog.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
  });
  const logs = rows.slice(0, PAGE_SIZE);
  const userIds = logs.flatMap((l) => (l.entity === "User" ? [l.actorId, l.entityId] : [l.actorId]));
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true, role: true },
  });
  const byId = new Map(users.map((u) => [u.id, u]));

  return (
    <>
      <PageHeader
        title="Auditoría"
        description="Quién cambió estados, reprogramó turnos, modificó accesos al panel o eliminó datos. Es de solo lectura."
      />
      {logs.length === 0 ? (
        <Card className="p-10 text-center text-muted">
          {page > 1 ? "No hay más registros." : "Todavía no hay registros."}
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-line text-muted">
              <tr>
                {["Fecha", "Quién", "Acción", "Sobre", "Detalle"].map((h) => (
                  <th key={h} scope="col" className="px-4 py-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {logs.map((log) => {
                const actor = byId.get(log.actorId);
                return (
                  <tr key={log.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDateTime(log.createdAt)}</td>
                    <td className="px-4 py-3">
                      {actor?.name ?? "Cuenta eliminada"}
                      {actor?.role === "PATIENT" && <span className="block text-xs text-muted">Paciente</span>}
                    </td>
                    <td className="px-4 py-3 font-medium">
                      {AUDIT_ACTION_LABEL[log.action as AuditAction] ?? log.action}
                    </td>
                    <td className="px-4 py-3">
                      {log.entity === "Appointment" ? (
                        <Link href={`/admin/turnos/${log.entityId}`} className="text-primary hover:underline">
                          Ver turno
                        </Link>
                      ) : log.entity === "User" ? (
                        (byId.get(log.entityId)?.name ?? "Cuenta eliminada")
                      ) : (
                        (AUDIT_ENTITY_LABEL[log.entity as AuditEntity] ?? log.entity)
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted">{describe(log)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      {(page > 1 || rows.length > PAGE_SIZE) && (
        <nav aria-label="Páginas" className="mt-6 flex justify-between">
          {page > 1 ? (
            <Link href={`/admin/auditoria?pagina=${page - 1}`} className={buttonClass("secondary", "sm")}>
              Más nuevos
            </Link>
          ) : (
            <span />
          )}
          {rows.length > PAGE_SIZE && (
            <Link href={`/admin/auditoria?pagina=${page + 1}`} className={buttonClass("secondary", "sm")}>
              Más antiguos
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
