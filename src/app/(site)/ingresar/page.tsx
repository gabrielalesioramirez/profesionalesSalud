import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm } from "@/components/auth/login-form";

export const metadata = { title: "Ingresar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string }> }) {
  const { callbackUrl = "/mis-turnos" } = await searchParams;
  const safe = callbackUrl.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : "/mis-turnos";
  // Se valida contra la base: una cookie de un usuario borrado no debe redirigir.
  if (await getCurrentUser()) redirect(safe);

  return (
    <AuthCard
      title="Ingresar"
      subtitle="Accedé para reservar y gestionar tus turnos."
      callbackUrl={safe}
      footer={
        <>
          ¿No tenés cuenta?{" "}
          <Link className="font-medium text-primary hover:underline" href={`/registro?callbackUrl=${encodeURIComponent(safe)}`}>
            Registrate
          </Link>
        </>
      }
    >
      <LoginForm callbackUrl={safe} />
    </AuthCard>
  );
}
