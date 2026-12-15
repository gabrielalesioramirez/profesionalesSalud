import Link from "next/link";
import { clinicConfig } from "@/config/clinic";
import { logout } from "@/actions/auth";
import { ButtonLink } from "@/components/ui/button";
import { getCurrentUser, isAdmin } from "@/lib/session";

const nav = [
  { href: "/#servicios", label: "Servicios" },
  { href: "/#equipo", label: "Equipo" },
  { href: "/#coberturas", label: "Coberturas" },
  { href: "/#espacio", label: "El espacio" },
  { href: "/#contacto", label: "Contacto" },
];

export async function SiteHeader() {
  const user = await getCurrentUser();

  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/90 backdrop-blur">
      <div className="container-page flex h-16 items-center justify-between gap-3 sm:gap-6">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="whitespace-nowrap font-serif text-xl font-medium tracking-tight">{clinicConfig.name}</span>
        </Link>
        <nav className="hidden items-center gap-6 text-sm text-muted lg:flex">
          {nav.map((item) => (
            <Link key={item.href} href={item.href} className="hover:text-ink">
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {user && isAdmin(user.role) ? (
            <>
              <form action={logout} className="hidden sm:block">
                <button className="px-2 text-sm text-muted hover:text-ink">Salir</button>
              </form>
              <ButtonLink href="/admin" size="sm">
                Ir al panel
              </ButtonLink>
            </>
          ) : (
            <>
              {user ? (
                <>
                  <Link href="/mis-turnos" className="whitespace-nowrap px-2 text-sm text-muted hover:text-ink">
                    Mis turnos
                  </Link>
                  <form action={logout} className="hidden sm:block">
                    <button className="px-2 text-sm text-muted hover:text-ink">Salir</button>
                  </form>
                </>
              ) : (
                <Link href="/ingresar" className="whitespace-nowrap px-2 text-sm text-muted hover:text-ink">
                  Ingresar
                </Link>
              )}
              <ButtonLink href="/reservar" size="sm">
                Reservar turno
              </ButtonLink>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
