import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { INSURANCE_KIND_LABEL } from "@/lib/constants";
import { deleteInsurance } from "@/actions/admin/catalog";
import { PageHeader } from "@/components/admin/page-header";
import { InsuranceForm } from "@/components/admin/insurance-form";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";

export default async function InsurancesAdminPage({ searchParams }: { searchParams: Promise<{ editar?: string }> }) {
  await requireAdmin();
  const { editar } = await searchParams;
  const items = await prisma.insurance.findMany({ orderBy: { name: "asc" } });
  const editing = items.find((i) => i.id === editar);

  return (
    <>
      <PageHeader
        title="Obras sociales y coberturas"
        description="Las coberturas habilitadas se muestran en el sitio y en el formulario de reserva."
      />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card className="divide-y divide-line">
          {items.map((i) => (
            <div
              key={i.id}
              className={`flex flex-wrap items-start justify-between gap-3 px-5 py-4 ${i.active ? "" : "opacity-60"}`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{i.name}</p>
                  <Badge tone="neutral">{INSURANCE_KIND_LABEL[i.kind]}</Badge>
                  {!i.active && <Badge tone="muted">Deshabilitada</Badge>}
                </div>
                {i.conditions && <p className="mt-1 text-sm text-muted">{i.conditions}</p>}
              </div>
              <div className="flex gap-1.5">
                <Link href={`/admin/coberturas?editar=${i.id}`} className={buttonClass("ghost", "sm")}>
                  Editar
                </Link>
                <form action={deleteInsurance}>
                  <input type="hidden" name="id" value={i.id} />
                  <ConfirmSubmit message={`¿Eliminar ${i.name}?`} variant="danger" size="sm">
                    Eliminar
                  </ConfirmSubmit>
                </form>
              </div>
            </div>
          ))}
        </Card>
        <Card className="h-fit p-6 xl:sticky xl:top-8">
          <h2 className="mb-4 text-xl">{editing ? `Editar ${editing.name}` : "Nueva cobertura"}</h2>
          <InsuranceForm
            key={editing?.id ?? "new"}
            insurance={editing}
            onDoneHref={editing ? "/admin/coberturas" : undefined}
          />
          {editing && (
            <Link href="/admin/coberturas" className="mt-3 inline-block text-sm text-muted hover:text-ink">
              Cancelar edición
            </Link>
          )}
        </Card>
      </div>
    </>
  );
}
