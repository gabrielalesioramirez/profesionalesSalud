import Link from "next/link";
import { clinicConfig } from "@/config/clinic";
import { prisma } from "@/lib/db";
import { formatDuration, formatPrice, whatsappLink } from "@/lib/format";
import { MODALITY_LABEL, groupFormatLabel, type Modality } from "@/lib/constants";
import { ButtonLink } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { CoverageSearch } from "@/components/site/coverage-search";

export const dynamic = "force-dynamic";

function SectionHeading({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: string }) {
  return (
    <div className="mb-10 max-w-2xl space-y-3">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="text-3xl leading-tight sm:text-4xl">{title}</h2>
      {intro && <p className="text-[17px] leading-relaxed text-muted">{intro}</p>}
    </div>
  );
}

export default async function HomePage() {
  const [services, professionals, insurances, gallery] = await Promise.all([
    prisma.service.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.professional.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { services: { include: { service: true } } },
    }),
    prisma.insurance.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    prisma.galleryImage.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
  ]);

  const categories = [...new Set(services.map((s) => s.category))];
  const { hero, contact, map, booking } = clinicConfig;

  return (
    <>
      {/* Hero */}
      <section className="container-page grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-7">
          <p className="eyebrow">{hero.eyebrow}</p>
          <h1 className="text-[2.6rem] leading-[1.08] sm:text-6xl">{hero.title}</h1>
          <p className="max-w-xl text-lg leading-relaxed text-muted">{hero.subtitle}</p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/reservar" size="lg">
              Reservar turno
            </ButtonLink>
            <ButtonLink href="#servicios" variant="secondary" size="lg">
              Ver tratamientos
            </ButtonLink>
          </div>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-sm text-muted">
            {hero.highlights.map((h) => (
              <li key={h} className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                {h}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={hero.image}
            alt={`Interior de ${clinicConfig.name}`}
            className="aspect-[4/5] w-full rounded-[28px] object-cover sm:aspect-[5/5]"
          />
          <div className="absolute -bottom-5 left-5 rounded-2xl border border-line bg-surface px-5 py-4 shadow-[0_8px_30px_-12px_rgba(36,34,31,0.25)]">
            <p className="text-xs text-muted">Atención</p>
            {contact.hours.map((h) => (
              <p key={h.days} className="text-sm">
                <span className="font-medium">{h.days}</span> · {h.time}
              </p>
            ))}
          </div>
        </div>
      </section>

      {/* Servicios */}
      <section id="servicios" className="scroll-mt-20 border-t border-line/70 py-20">
        <div className="container-page">
          <SectionHeading
            eyebrow="Tratamientos"
            title="Servicios y terapias"
            intro="Cada tratamiento indica su duración, modalidad y si es individual o en grupo reducido. Los precios son orientativos para atención particular."
          />
          <div className="space-y-12">
            {categories.map((cat) => (
              <div key={cat}>
                <h3 className="mb-4 text-xl text-muted">{cat}</h3>
                <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
                  {services
                    .filter((s) => s.category === cat)
                    .map((s) => (
                      <li key={s.id} className="grid gap-3 p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-8 sm:p-6">
                        <div className="space-y-1.5">
                          <p className="text-lg font-medium">{s.name}</p>
                          <p className="max-w-2xl text-[15px] leading-relaxed text-muted">{s.description}</p>
                          <p className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm text-muted">
                            <span>{formatDuration(s.durationMin)}</span>
                            <span>{MODALITY_LABEL[s.modality as Modality]}</span>
                            <span>{groupFormatLabel(s.capacity)}</span>
                            {s.price != null && <span className="text-ink">{formatPrice(s.price)}</span>}
                          </p>
                        </div>
                        <ButtonLink href={`/reservar?servicio=${s.id}`} variant="secondary" size="sm">
                          Reservar
                        </ButtonLink>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Equipo */}
      <section id="equipo" className="scroll-mt-20 bg-sunken/60 py-20">
        <div className="container-page">
          <SectionHeading
            eyebrow="Equipo"
            title="Profesionales que te acompañan"
            intro="Trabajamos en equipo: si tu tratamiento lo necesita, kinesiología, psicología y terapias corporales se coordinan entre sí."
          />
          <div className="grid gap-5 md:grid-cols-2">
            {professionals.map((p) => (
              <article key={p.id} className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-6 sm:flex-row">
                <Avatar name={p.name} src={p.photoUrl} size={88} />
                <div className="space-y-3">
                  <div>
                    <h3 className="text-xl">{p.name}</h3>
                    <p className="text-sm text-muted">
                      {p.title} · <span className="whitespace-nowrap">{p.license}</span>
                    </p>
                  </div>
                  <p className="text-sm font-medium text-primary">{p.specialty}</p>
                  <p className="text-[15px] leading-relaxed text-muted">{p.bio}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {p.services
                      .filter((ps) => ps.service.active)
                      .map((ps) => (
                        <span key={ps.serviceId} className="rounded-full bg-sunken px-2.5 py-1 text-xs text-muted">
                          {ps.service.name}
                        </span>
                      ))}
                  </div>
                  <Link href={`/reservar?profesional=${p.id}`} className="inline-block text-sm font-medium text-primary hover:underline">
                    Reservar con {p.name.replace(/^(Lic\.|Dr\.|Dra\.)\s*/, "").split(" ")[0]} →
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Galería */}
      {gallery.length > 0 && (
        <section id="espacio" className="scroll-mt-20 py-20">
          <div className="container-page">
            <SectionHeading
              eyebrow="El espacio"
              title="Un consultorio pensado para la calma"
              intro="Luz natural, salas silenciosas y equipamiento para cada tratamiento."
            />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {gallery.map((g, i) => (
                <figure key={g.id} className={`group relative overflow-hidden rounded-2xl ${i === 0 ? "md:col-span-2 md:row-span-2" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.url} alt={g.caption} loading="lazy" className="h-full min-h-48 w-full object-cover" />
                  <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/60 to-transparent px-4 pb-3 pt-10 text-sm text-white">
                    {g.caption}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Coberturas */}
      <section id="coberturas" className="scroll-mt-20 border-t border-line/70 py-20">
        <div className="container-page">
          <SectionHeading
            eyebrow="Coberturas"
            title="Obras sociales y prepagas"
            intro="Verificá si trabajamos con tu cobertura y sus condiciones. Las autorizaciones y coseguros dependen de cada plan."
          />
          <CoverageSearch items={insurances} />
        </div>
      </section>

      {/* FAQ + política */}
      <section id="preguntas" className="scroll-mt-20 bg-sunken/60 py-20">
        <div className="container-page grid gap-12 lg:grid-cols-[1fr_1.4fr]">
          <div className="space-y-6">
            <SectionHeading eyebrow="Antes de tu turno" title="Preguntas frecuentes" />
            <div className="rounded-2xl border border-line bg-surface p-6">
              <p className="font-medium">Política de cancelación</p>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">{booking.cancellationPolicy}</p>
            </div>
          </div>
          <div className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {clinicConfig.faqs.map((f) => (
              <details key={f.q} className="group px-6 py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {f.q}
                  <span className="text-xl leading-none text-muted transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="mt-3 text-[15px] leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Contacto / ubicación */}
      <section id="contacto" className="scroll-mt-20 py-20">
        <div className="container-page grid gap-10 lg:grid-cols-[1fr_1.3fr]">
          <div className="space-y-6">
            <SectionHeading eyebrow="Ubicación" title="Cómo llegar" />
            <dl className="space-y-4 text-[15px]">
              <div>
                <dt className="text-sm text-muted">Dirección</dt>
                <dd>{contact.address}, {contact.city}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Horarios</dt>
                {contact.hours.map((h) => (
                  <dd key={h.days}>{h.days}: {h.time}</dd>
                ))}
              </div>
              <div>
                <dt className="text-sm text-muted">Teléfono y WhatsApp</dt>
                <dd>{contact.phone}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Referencias</dt>
                <dd className="text-muted">{map.howToArrive}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href={whatsappLink("Hola, quería hacer una consulta.")} target="_blank" variant="secondary">
                Escribir por WhatsApp
              </ButtonLink>
              <ButtonLink href={map.link} target="_blank" variant="ghost">
                Abrir en Google Maps
              </ButtonLink>
            </div>
          </div>
          <iframe
            title={`Mapa de ${clinicConfig.name}`}
            src={map.embedUrl}
            className="h-[380px] w-full rounded-2xl border border-line grayscale-[35%]"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
      </section>

      {/* CTA final */}
      <section className="pb-20">
        <div className="container-page">
          <div className="flex flex-col items-start justify-between gap-6 rounded-[28px] bg-primary px-8 py-12 text-white sm:flex-row sm:items-center sm:px-12">
            <div className="space-y-2">
              <h2 className="text-3xl">¿Empezamos?</h2>
              <p className="text-white/80">Elegí tratamiento, profesional y horario. Te confirmamos al instante.</p>
            </div>
            <Link href="/reservar" className="inline-flex h-12 shrink-0 items-center whitespace-nowrap rounded-full bg-surface px-7 font-medium text-ink hover:bg-white">
              Reservar turno
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
