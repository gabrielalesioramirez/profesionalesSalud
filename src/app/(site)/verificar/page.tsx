import Link from "next/link";
import { Card } from "@/components/ui/card";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { consumeToken } from "@/lib/tokens";
import { ResendVerificationButton } from "@/components/auth/password-forms";

export const metadata = { title: "Confirmar email" };
export const dynamic = "force-dynamic";

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const userId = await consumeToken(token, "VERIFY_EMAIL");
  if (userId) {
    await prisma.user.updateMany({ where: { id: userId, emailVerified: null }, data: { emailVerified: new Date() } });
  }
  const current = userId ? null : await getCurrentUser();

  return (
    <div className="container-page flex justify-center py-14 sm:py-20">
      <Card className="w-full max-w-md p-7 sm:p-9">
        {userId ? (
          <>
            <h1 className="text-3xl">¡Email confirmado!</h1>
            <p className="mt-2 text-[15px] text-muted">Ya podés reservar tus turnos online.</p>
            <Link
              href="/reservar"
              className="mt-6 inline-flex h-11 items-center rounded-full bg-primary px-6 font-medium text-white hover:bg-primary-hover"
            >
              Reservar turno
            </Link>
          </>
        ) : current?.emailVerified ? (
          <>
            <h1 className="text-3xl">Tu email ya está confirmado</h1>
            <Link href="/reservar" className="mt-6 inline-block font-medium text-primary hover:underline">
              Reservar turno →
            </Link>
          </>
        ) : (
          <>
            <h1 className="text-3xl">El enlace no es válido</h1>
            <p className="mt-2 text-[15px] text-muted">
              Venció (dura 24 horas) o ya se usó.{" "}
              {current ? "Pedí uno nuevo:" : "Ingresá a tu cuenta para pedir uno nuevo."}
            </p>
            <div className="mt-6">
              {current ? (
                <ResendVerificationButton />
              ) : (
                <Link href="/ingresar?callbackUrl=%2Freservar" className="font-medium text-primary hover:underline">
                  Ingresar →
                </Link>
              )}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
