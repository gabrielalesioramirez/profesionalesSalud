import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePatient } from "@/lib/session";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DeleteAccountForm } from "@/components/site/delete-account-form";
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

      <h2 className="mt-12 mb-4 text-2xl">Tu privacidad</h2>
      <div className="grid gap-4">
        <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
          <div className="max-w-md">
            <h3 className="text-xl">Descargar mis datos</h3>
            <p className="mt-1 text-sm text-muted">
              Un archivo JSON con tu cuenta, tus turnos y tus pedidos de lista de espera. Más información en la{" "}
              <Link href="/privacidad" className="text-primary hover:underline">
                política de privacidad
              </Link>
              .
            </p>
          </div>
          <a href="/api/mi-cuenta/datos" download className={buttonClass("secondary")}>
            Descargar mis datos
          </a>
        </Card>
        <Card className="space-y-4 p-6">
          <div>
            <h3 className="text-xl">Eliminar mi cuenta</h3>
            <p className="mt-1 text-sm text-muted">
              Borramos tus datos personales y cancelamos tus turnos próximos. Los turnos anteriores quedan registrados
              sin nada que te identifique. No se puede deshacer: si querés una copia, descargá tus datos antes.
            </p>
          </div>
          <DeleteAccountForm hasPassword={!!user.passwordHash} />
        </Card>
      </div>
    </div>
  );
}
