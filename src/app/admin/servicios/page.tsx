import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { MODALITY_LABEL, groupFormatLabel } from "@/lib/constants";
import { formatDuration, formatPrice } from "@/lib/format";
import { deleteService, toggleService } from "@/actions/admin/services";
import { Notice, PageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/ui/badge";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";

export default async function ServicesAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const services = await prisma.service.findMany({
    orderBy: [{ category: "asc" }, { sortOrder: "asc" }],
    include: { _count: { select: { professionals: true, appointments: true } } },
  });

  return (
    <>
      <PageHeader
        title="Servicios y terapias"
        description="Duración, modalidad y cupo de pacientes por turno de cada tratamiento."
        actions={<ButtonLink href="/admin/servicios/nuevo">Nuevo servicio</ButtonLink>}
      />
      <Notice
        ok={sp.ok}
        error={sp.error}
        messages={{
          guardado: "Servicio guardado.",
          eliminado: "Servicio eliminado.",
          "con-turnos": "No se puede eliminar: tiene turnos registrados. Desactivalo para ocultarlo.",
        }}
      />
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-[15px]">
          <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-5 py-3 font-medium">Servicio</th>
              <th className="px-3 py-3 font-medium">Duración</th>
              <th className="px-3 py-3 font-medium">Cupo</th>
              <th className="px-3 py-3 font-medium">Modalidad</th>
              <th className="px-3 py-3 font-medium">Precio</th>
              <th className="px-3 py-3 font-medium">Estado</th>
              <th className="px-5 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {services.map((s) => (
              <tr key={s.id} className={s.active ? "" : "text-muted"}>
                <td className="px-5 py-3.5">
                  <Link href={`/admin/servicios/${s.id}`} className="font-medium hover:text-primary">
                    {s.name}
                  </Link>
                  <p className="text-xs text-muted">
                    {s.category} · {s._count.professionals} profesional(es)
                  </p>
                </td>
                <td className="px-3 py-3.5">{formatDuration(s.durationMin)}</td>
                <td className="px-3 py-3.5">{groupFormatLabel(s.capacity)}</td>
                <td className="px-3 py-3.5">{MODALITY_LABEL[s.modality]}</td>
                <td className="px-3 py-3.5">{formatPrice(s.price) ?? "—"}</td>
                <td className="px-3 py-3.5">
                  <Badge tone={s.active ? "primary" : "muted"}>{s.active ? "Activo" : "Inactivo"}</Badge>
                </td>
                <td className="px-5 py-3.5">
                  <div className="flex justify-end gap-1.5">
                    <Link href={`/admin/servicios/${s.id}`} className={buttonClass("ghost", "sm")}>
                      Editar
                    </Link>
                    <form action={toggleService}>
                      <input type="hidden" name="id" value={s.id} />
                      <button className={buttonClass("secondary", "sm")}>{s.active ? "Desactivar" : "Activar"}</button>
                    </form>
                    <form action={deleteService}>
                      <input type="hidden" name="id" value={s.id} />
                      <ConfirmSubmit
                        message={`¿Eliminar "${s.name}"?`}
                        variant="danger"
                        size="sm"
                        disabled={s._count.appointments > 0}
                        title={s._count.appointments > 0 ? "Tiene turnos: desactivalo" : undefined}
                      >
                        Eliminar
                      </ConfirmSubmit>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
