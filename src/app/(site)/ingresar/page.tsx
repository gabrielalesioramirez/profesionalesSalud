import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm } from "@/components/auth/login-form";

export const metadata = { title: "Ingresar" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; restablecida?: string; eliminada?: string }>;
}) {
  const { callbackUrl = "/mis-turnos", restablecida, eliminada } = await searchParams;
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
          <Link
            className="font-medium text-primary hover:underline"
            href={`/registro?callbackUrl=${encodeURIComponent(safe)}`}
          >
            Registrate
          </Link>
        </>
      }
    >
      {restablecida && (
        <p role="status" className="mb-4 rounded-lg bg-primary-soft px-3 py-2 text-sm text-primary-hover">
          Listo, ya podés ingresar con tu contraseña nueva.
        </p>
      )}
      {eliminada && (
        <p role="status" className="mb-4 rounded-lg bg-primary-soft px-3 py-2 text-sm text-primary-hover">
          Eliminamos tu cuenta y tus datos personales.
        </p>
      )}
      <LoginForm callbackUrl={safe} />
      <p className="mt-4 text-center text-sm">
        <Link href="/olvide-mi-contrasena" className="text-primary hover:underline">
          ¿Olvidaste tu contraseña?
        </Link>
      </p>
    </AuthCard>
  );
}
