import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ResetPasswordForm } from "@/components/auth/password-forms";
import { peekToken } from "@/lib/tokens";

export const metadata = { title: "Elegir contraseña nueva" };
export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  // Solo se revisa: el token se consume recién al guardar la contraseña.
  const valid = await peekToken(token, "RESET_PASSWORD");

  return (
    <div className="container-page flex justify-center py-14 sm:py-20">
      <Card className="w-full max-w-md p-7 sm:p-9">
        {valid && token ? (
          <>
            <h1 className="text-3xl">Elegí una contraseña nueva</h1>
            <p className="mb-7 mt-2 text-[15px] text-muted">
              Al guardarla se cierran las sesiones abiertas en otros dispositivos.
            </p>
            <ResetPasswordForm token={token} />
          </>
        ) : (
          <>
            <h1 className="text-3xl">El enlace no es válido</h1>
            <p className="mt-2 text-[15px] text-muted">
              Venció (dura 1 hora) o ya se usó. Pedí uno nuevo y usá el último que te llegue.
            </p>
            <Link
              href="/olvide-mi-contrasena"
              className="mt-6 inline-flex h-11 items-center rounded-full bg-primary px-6 font-medium text-white hover:bg-primary-hover"
            >
              Pedir otro enlace
            </Link>
          </>
        )}
      </Card>
    </div>
  );
}
