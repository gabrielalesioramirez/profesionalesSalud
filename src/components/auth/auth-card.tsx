import Link from "next/link";
import { googleEnabled } from "@/auth";
import { loginWithGoogle } from "@/actions/auth";
import { Card } from "@/components/ui/card";

export function AuthCard({
  title,
  subtitle,
  callbackUrl,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  callbackUrl: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="container-page flex justify-center py-14 sm:py-20">
      <Card className="w-full max-w-md p-7 sm:p-9">
        <h1 className="text-3xl">{title}</h1>
        <p className="mt-2 text-[15px] text-muted">{subtitle}</p>

        {googleEnabled && (
          <>
            <form action={loginWithGoogle} className="mt-7">
              <input type="hidden" name="callbackUrl" value={callbackUrl} />
              <button className="flex h-11 w-full items-center justify-center gap-3 rounded-full border border-line bg-surface text-[15px] font-medium hover:border-ink/30">
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
                  <path
                    fill="#FFC107"
                    d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
                  />
                  <path
                    fill="#FF3D00"
                    d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
                  />
                  <path
                    fill="#4CAF50"
                    d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
                  />
                  <path
                    fill="#1976D2"
                    d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
                  />
                </svg>
                Continuar con Google
              </button>
            </form>
            <p className="mt-2 text-center text-xs text-muted">
              Google nos comparte tu nombre, email y foto.{" "}
              <a href="/privacidad" target="_blank" className="text-primary hover:underline">
                Cómo los usamos
              </a>
            </p>
            <div className="my-6 flex items-center gap-3 text-xs text-muted">
              <span className="h-px flex-1 bg-line" /> o con tu email <span className="h-px flex-1 bg-line" />
            </div>
          </>
        )}
        <div className={googleEnabled ? "" : "mt-7"}>{children}</div>
        <p className="mt-6 text-center text-sm text-muted">{footer}</p>
        <p className="mt-2 text-center text-xs text-muted">
          <Link href="/" className="hover:text-ink">
            ← Volver al inicio
          </Link>
        </p>
      </Card>
    </div>
  );
}
