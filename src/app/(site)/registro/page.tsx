import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { AuthCard } from "@/components/auth/auth-card";
import { RegisterForm } from "@/components/auth/register-form";
import { captchaSiteKey } from "@/lib/captcha";

export const metadata = { title: "Crear cuenta" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string }> }) {
  const { callbackUrl = "/mis-turnos" } = await searchParams;
  const safe = callbackUrl.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : "/mis-turnos";
  // Se valida contra la base: una cookie de un usuario borrado no debe redirigir.
  if (await getCurrentUser()) redirect(safe);

  return (
    <AuthCard
      title="Crear cuenta"
      subtitle="Un solo registro para reservar, reprogramar y ver tu historial de turnos."
      callbackUrl={safe}
      footer={
        <>
          ¿Ya tenés cuenta?{" "}
          <Link
            className="font-medium text-primary hover:underline"
            href={`/ingresar?callbackUrl=${encodeURIComponent(safe)}`}
          >
            Ingresá
          </Link>
        </>
      }
    >
      <RegisterForm callbackUrl={safe} captchaSiteKey={captchaSiteKey} />
    </AuthCard>
  );
}
