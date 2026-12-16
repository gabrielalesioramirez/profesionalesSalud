import Link from "next/link";
import { clinicConfig } from "@/config/clinic";
import { whatsappLink } from "@/lib/format";

export function SiteFooter() {
  const c = clinicConfig.contact;
  return (
    <footer className="bg-primary-hover text-white/75 [&_a:hover]:text-white [&_.text-ink]:text-white [&_.text-muted]:text-white/75 [&_.border-line]:border-white/15">
      <div className="container-page grid gap-10 py-12 text-sm text-muted sm:grid-cols-3">
        <div className="space-y-2">
          <p className="font-serif text-lg text-ink">{clinicConfig.name}</p>
          <p className="max-w-xs">{clinicConfig.tagline}</p>
        </div>
        <div className="space-y-1">
          <p className="font-medium text-ink">Contacto</p>
          <p>
            {c.address}, {c.city}
          </p>
          <p>
            <a className="hover:text-ink" href={`tel:${c.phone.replace(/\s/g, "")}`}>
              {c.phone}
            </a>
          </p>
          <p>
            <a className="hover:text-ink" href={`mailto:${c.email}`}>
              {c.email}
            </a>
          </p>
        </div>
        <div className="space-y-1">
          <p className="font-medium text-ink">Accesos</p>
          <p>
            <Link className="hover:text-ink" href="/reservar">
              Reservar turno
            </Link>
          </p>
          <p>
            <Link className="hover:text-ink" href="/mis-turnos">
              Mis turnos
            </Link>
          </p>
          <p>
            <a className="hover:text-ink" href={whatsappLink()} target="_blank" rel="noreferrer">
              WhatsApp
            </a>{" "}
            ·{" "}
            <a className="hover:text-ink" href={c.instagram} target="_blank" rel="noreferrer">
              Instagram
            </a>
          </p>
        </div>
      </div>
      <div className="container-page border-t border-line py-5 text-xs text-muted">
        © {new Date().getFullYear()} {clinicConfig.name}. Todos los profesionales están matriculados.{" "}
        <Link href="/privacidad" className="underline underline-offset-2">
          Privacidad
        </Link>{" "}
        ·{" "}
        <Link href="/terminos" className="underline underline-offset-2">
          Términos
        </Link>
      </div>
    </footer>
  );
}
