import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { PageHeader } from "@/components/admin/page-header";
import { ProfessionalForm } from "@/components/admin/professional-form";
import { Card } from "@/components/ui/card";

export default async function ProfessionalEditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const isNew = id === "nuevo";
  const [professional, services] = await Promise.all([
    isNew
      ? null
      : prisma.professional.findFirst({
          where: { id, deletedAt: null },
          include: { services: { select: { serviceId: true } }, user: { select: { email: true } } },
        }),
    prisma.service.findMany({ orderBy: [{ category: "asc" }, { sortOrder: "asc" }] }),
  ]);
  if (!isNew && !professional) notFound();

  return (
    <div className="max-w-3xl">
      <Link href="/admin/profesionales" className="mb-4 inline-block text-sm text-muted hover:text-ink">
        ← Profesionales
      </Link>
      <PageHeader
        title={professional ? professional.name : "Nuevo profesional"}
        actions={
          professional && (
            <Link
              href={`/admin/profesionales/${professional.id}/horarios`}
              className="text-sm text-primary hover:underline"
            >
              Horarios y bloqueos →
            </Link>
          )
        }
      />
      <Card className="p-6 sm:p-8">
        <ProfessionalForm professional={professional ?? undefined} services={services} />
      </Card>
    </div>
  );
}
