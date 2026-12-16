import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { PageHeader } from "@/components/admin/page-header";
import { ServiceForm } from "@/components/admin/service-form";
import { Card } from "@/components/ui/card";

export default async function ServiceEditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const isNew = id === "nuevo";
  const [service, cats] = await Promise.all([
    isNew ? null : prisma.service.findUnique({ where: { id } }),
    prisma.service.findMany({ distinct: ["category"], select: { category: true } }),
  ]);
  if (!isNew && !service) notFound();

  return (
    <div className="max-w-3xl">
      <Link href="/admin/servicios" className="mb-4 inline-block text-sm text-muted hover:text-ink">
        ← Servicios
      </Link>
      <PageHeader title={service ? `Editar: ${service.name}` : "Nuevo servicio"} />
      <Card className="p-6 sm:p-8">
        <ServiceForm service={service ?? undefined} categories={cats.map((c) => c.category)} />
      </Card>
    </div>
  );
}
