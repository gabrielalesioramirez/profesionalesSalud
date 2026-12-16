import Link from "next/link";
import { clinicConfig } from "@/config/clinic";
import { dateKeyToDate, formatLongDate } from "@/lib/time";

type Section = { title: string; body: readonly string[] };

/** Página de texto legal. El contenido sale de `clinicConfig.legal`. */
export function LegalPage({
  title,
  sections,
  other,
}: {
  title: string;
  sections: readonly Section[];
  other: { href: string; label: string };
}) {
  const { version } = clinicConfig.legal;
  const c = clinicConfig.contact;
  return (
    <div className="container-page max-w-3xl py-12 sm:py-16">
      <p className="eyebrow">{clinicConfig.name}</p>
      <h1 className="text-4xl">{title}</h1>
      <p className="mt-2 text-sm text-muted">
        Vigente desde el {formatLongDate(dateKeyToDate(version))} de {version.slice(0, 4)}
      </p>
      <div className="mt-10 space-y-9">
        {sections.map((s) => (
          <section key={s.title} className="space-y-3">
            <h2 className="text-2xl">{s.title}</h2>
            {s.body.map((p) => (
              <p key={p} className="leading-relaxed">
                {p}
              </p>
            ))}
          </section>
        ))}
        <section className="space-y-3">
          <h2 className="text-2xl">Contacto</h2>
          <p className="leading-relaxed">
            <a href={`mailto:${c.email}`} className="text-primary hover:underline">
              {c.email}
            </a>{" "}
            · {c.phone} · {c.address}, {c.city}
          </p>
        </section>
      </div>
      <p className="mt-12 border-t border-line pt-6 text-sm">
        <Link href={other.href} className="text-primary hover:underline">
          {other.label} →
        </Link>
      </p>
    </div>
  );
}
