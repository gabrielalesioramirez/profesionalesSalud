import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { WEEKDAYS } from "@/lib/constants";
import { deleteProfessional, toggleProfessional } from "@/actions/admin/professionals";
import { Notice, PageHeader } from "@/components/admin/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";

export default async function ProfessionalsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const admins = await prisma.user.findMany({
    where: { role: "ADMIN" },
    include: { professional: { select: { id: true, name: true } } },
    orderBy: { name: "asc" },
  });
  const pros = await prisma.professional.findMany({
    where: { deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      services: { include: { service: { select: { name: true } } } },
      availability: { select: { weekday: true } },
      user: { select: { email: true } },
    },
  });

  return (
    <>
      <PageHeader
        title="Profesionales"
        description="Perfiles, matrículas, servicios asignados y horarios de atención."
        actions={<ButtonLink href="/admin/profesionales/nuevo">Nuevo profesional</ButtonLink>}
      />
      <Notice
        ok={sp.ok}
        error={sp.error}
        messages={{
          guardado: "Profesional guardado.",
          eliminado: "Profesional eliminado.",
          "con-turnos": "No se puede eliminar: tiene turnos próximos. Cancelalos o reprogramalos primero.",
          acceso: "No se pudo quitar el acceso: debe quedar al menos una cuenta admin y no podés quitarte el tuyo.",
        }}
      />
      <div className="grid gap-4 xl:grid-cols-2">
        {pros.map((p) => {
          const days = [...new Set(p.availability.map((a) => a.weekday))].sort();
          return (
            <Card key={p.id} className={`p-5 ${p.active ? "" : "opacity-70"}`}>
              <div className="flex gap-4">
                <Avatar name={p.name} src={p.photoUrl} size={56} />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/profesionales/${p.id}`} className="font-medium hover:text-primary">
                      {p.name}
                    </Link>
                    <Badge tone={p.active ? "primary" : "muted"}>{p.active ? "Activo" : "Inactivo"}</Badge>
                  </div>
                  <p className="text-sm text-muted">
                    {p.license} · {p.specialty}
                  </p>
                  <p className="text-sm text-muted">
                    {days.length
                      ? `Atiende: ${days.map((d) => WEEKDAYS[d].slice(0, 3)).join(", ")}`
                      : "Sin horarios cargados"}
                    {p.user ? ` · Acceso: ${p.user.email}` : ""}
                  </p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {p.services.map((s) => (
                      <span key={s.serviceId} className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">
                        {s.service.name}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap justify-end gap-1.5 border-t border-line pt-4">
                <Link href={`/admin/profesionales/${p.id}/horarios`} className={buttonClass("secondary", "sm")}>
                  Horarios y bloqueos
                </Link>
                <Link href={`/admin/profesionales/${p.id}`} className={buttonClass("ghost", "sm")}>
                  Editar
                </Link>
                <form action={toggleProfessional}>
                  <input type="hidden" name="id" value={p.id} />
                  <button className={buttonClass("ghost", "sm")}>{p.active ? "Desactivar" : "Activar"}</button>
                </form>
                <form action={deleteProfessional}>
                  <input type="hidden" name="id" value={p.id} />
                  <ConfirmSubmit
                    message={`¿Eliminar a ${p.name}? Se borran sus horarios y su acceso al panel. Los turnos ya atendidos se conservan en el historial.`}
                    variant="danger"
                    size="sm"
                  >
                    Eliminar
                  </ConfirmSubmit>
                </form>
              </div>
            </Card>
          );
        })}
      </div>

      <section className="mt-10">
        <h2 className="mb-1 text-xl">Cuentas con acceso al panel</h2>
        <p className="mb-4 text-sm text-muted">
          Todas comparten los mismos permisos de administración. Para dar o quitar acceso a un profesional, editá su
          perfil.
        </p>
        <Card className="divide-y divide-line">
          {admins.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[15px]">
              <div>
                <p className="font-medium">{u.name}</p>
                <p className="text-sm text-muted">{u.email}</p>
              </div>
              {u.professional ? (
                <Link
                  href={`/admin/profesionales/${u.professional.id}`}
                  className="text-sm text-primary hover:underline"
                >
                  Profesional: {u.professional.name}
                </Link>
              ) : (
                <Badge tone="neutral">Administración</Badge>
              )}
            </div>
          ))}
        </Card>
      </section>
    </>
  );
}
