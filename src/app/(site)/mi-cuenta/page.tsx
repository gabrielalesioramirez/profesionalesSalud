import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePatient } from "@/lib/session";
import { Card } from "@/components/ui/card";
import { ProfileForm } from "@/components/site/profile-form";

export const metadata = { title: "Mi cuenta" };

export default async function AccountPage() {
  const user = await requirePatient("/mi-cuenta");
  const insurances = await prisma.insurance.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  return (
    <div className="container-page max-w-3xl py-12 sm:py-16">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Mi cuenta</p>
          <h1 className="text-4xl">Datos personales</h1>
        </div>
        <Link href="/mis-turnos" className="text-sm text-primary hover:underline">
          Ver mis turnos →
        </Link>
      </div>
      <Card className="p-6 sm:p-8">
        <ProfileForm user={user} insurances={insurances} />
      </Card>
    </div>
  );
}
