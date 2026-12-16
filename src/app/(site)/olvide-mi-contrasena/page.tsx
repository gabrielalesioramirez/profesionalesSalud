import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ForgotPasswordForm } from "@/components/auth/password-forms";
import { captchaSiteKey } from "@/lib/captcha";

export const metadata = { title: "Recuperar contraseña" };

export default function ForgotPasswordPage() {
  return (
    <div className="container-page flex justify-center py-14 sm:py-20">
      <Card className="w-full max-w-md p-7 sm:p-9">
        <h1 className="text-3xl">Recuperar contraseña</h1>
        <p className="mb-7 mt-2 text-[15px] text-muted">
          Ingresá el email con el que te registraste y te mandamos un enlace para elegir una contraseña nueva.
        </p>
        <ForgotPasswordForm captchaSiteKey={captchaSiteKey} />
        <p className="mt-6 text-center text-sm text-muted">
          <Link href="/ingresar" className="font-medium text-primary hover:underline">
            ← Volver a ingresar
          </Link>
        </p>
      </Card>
    </div>
  );
}
