import Link from "next/link";
import { clinicConfig } from "@/config/clinic";
import { prisma } from "@/lib/db";
import { formatDuration, formatPrice, initials, whatsappLink } from "@/lib/format";
import { MODALITY_LABEL, groupFormatLabel } from "@/lib/constants";
import { ButtonLink } from "@/components/ui/button";
import { CoverageSearch } from "@/components/site/coverage-search";
import { ServiceCarousel } from "@/components/site/service-carousel";
import { ExpandableText } from "@/components/site/expandable-text";

export const dynamic = "force-dynamic";

function SectionHeading({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: string }) {
  return (
    <div className="reveal mb-10 max-w-2xl space-y-3">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="text-3xl leading-tight sm:text-4xl">{title}</h2>
      {intro && <p className="text-[17px] leading-relaxed text-muted">{intro}</p>}
    </div>
  );
}

const firstName = (name: string) => name.replace(/^(Lic\.|Dr\.|Dra\.)\s*/, "").split(" ")[0];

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
  const carouselItems = services.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    category: s.category,
    duration: formatDuration(s.durationMin),
    modality: MODALITY_LABEL[s.modality],
    format: groupFormatLabel(s.capacity),
    price: s.price != null ? formatPrice(s.price) : null,
  }));
  const stats = [
    { value: professionals.length, label: "profesionales" },
    { value: services.length, label: "tratamientos" },
    { value: insurances.length, label: "coberturas" },
  ];

  return (
    <>
      {/* Hero */}
      <section className="container-page pt-6 sm:pt-8">
        <div className="relative overflow-hidden rounded-[32px] bg-primary-hover text-white">
          <div
            aria-hidden
            className="pointer-events-none absolute -left-24 -top-24 size-80 rounded-full bg-white/[0.04]"
          />
          <div className="grid items-stretch lg:grid-cols-[1.15fr_1fr]">
            <div className="relative space-y-7 px-7 py-12 sm:px-12 sm:py-16">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/60">{hero.eyebrow}</p>
              <h1 className="text-[2.5rem] leading-[1.08] sm:text-[3.4rem]">{hero.title}</h1>
              <p className="max-w-xl text-lg leading-relaxed text-white/75">{hero.subtitle}</p>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/reservar"
                  className="inline-flex h-12 items-center rounded-full bg-surface px-7 font-medium text-primary-hover transition-colors hover:bg-white"
                >
                  Reservar turno
                </Link>
                <Link
                  href="#servicios"
                  className="inline-flex h-12 items-center rounded-full border border-white/30 px-7 font-medium text-white transition-colors hover:border-white hover:bg-white/10"
                >
                  Ver tratamientos
                </Link>
              </div>
              <div className="space-y-2.5 pt-2">
                <p className="text-sm text-white/60">¿Qué estás buscando?</p>
                <div className="flex flex-wrap gap-2">
                  {categories.map((c, i) => (
                    <a
                      key={c}
                      href={`#tratamientos-${i + 1}`}
                      className="rounded-full bg-white/10 px-4 py-1.5 text-sm text-white transition-colors hover:bg-white hover:text-primary-hover"
                    >
                      {c}
                    </a>
                  ))}
                </div>
              </div>
            </div>
            <div className="relative min-h-80 lg:min-h-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={hero.image}
                alt={`Interior de ${clinicConfig.name}`}
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div
                className="absolute inset-0 bg-gradient-to-r from-primary-hover/40 to-transparent lg:from-primary-hover/60"
                aria-hidden
              />
              <div className="absolute bottom-5 left-5 right-5 rounded-2xl bg-surface/95 px-5 py-4 text-ink shadow-lg backdrop-blur sm:right-auto">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">Atención</p>
                {contact.hours.map((h) => (
                  <p key={h.days} className="mt-1 text-sm">
                    <span className="font-medium">{h.days}</span> · {h.time}
                  </p>
                ))}
              </div>
            </div>
          </div>
          <dl className="grid grid-cols-3 border-t border-white/10">
            {stats.map((s) => (
              <div
                key={s.label}
                className="px-5 py-5 text-center sm:px-12 sm:text-left [&+&]:border-l [&+&]:border-white/10"
              >
                <dt className="sr-only">{s.label}</dt>
                <dd>
                  <span className="font-serif text-3xl">{s.value}</span>{" "}
                  <span className="block text-sm text-white/60 sm:inline">{s.label}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 py-6 text-sm text-primary">
          {hero.highlights.map((h) => (
            <li key={h} className="flex items-center gap-2">
              <span className="grid size-5 place-items-center rounded-full bg-primary-soft text-[11px]" aria-hidden>
                ✓
              </span>
              {h}
            </li>
          ))}
        </ul>
      </section>

      {/* Servicios */}
      <section id="servicios" className="scroll-mt-20 py-16 sm:py-20">
        <div className="container-page">
          <SectionHeading
            eyebrow="Tratamientos"
            title="Servicios y terapias"
            intro="Deslizá para ver cada tratamiento o filtrá por área. Los precios son orientativos para atención particular."
          />
          <div className="reveal">
            <ServiceCarousel services={carouselItems} categories={categories} />
          </div>
        </div>
      </section>

      {/* Equipo */}
      <section id="equipo" className="scroll-mt-20 bg-sunken py-20">
        <div className="container-page">
          <SectionHeading
            eyebrow="Equipo"
            title="Profesionales que te acompañan"
            intro="Trabajamos en equipo: si tu tratamiento lo necesita, kinesiología, psicología y terapias corporales se coordinan entre sí."
          />
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {professionals.map((p) => (
              <article
                key={p.id}
                className="reveal group flex flex-col overflow-hidden rounded-3xl bg-surface shadow-[0_1px_2px_rgba(30,45,28,0.06)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_22px_44px_-24px_rgba(30,45,28,0.5)]"
              >
                <div className="relative min-h-44 bg-primary px-6 pb-14 pt-6 text-white">
                  <span
                    aria-hidden
                    className="pointer-events-none absolute -right-3 -top-6 font-serif text-[7.5rem] leading-none text-white/[0.07] transition-transform duration-500 group-hover:scale-110"
                  >
                    {initials(p.name)}
                  </span>
                  <p className="relative text-xs font-semibold uppercase tracking-[0.14em] text-white/65">
                    {p.specialty}
                  </p>
                  <h3 className="relative mt-2 text-2xl">{p.name}</h3>
                  <p className="relative mt-1 text-sm text-white/70">
                    {p.title} · <span className="whitespace-nowrap">{p.license}</span>
                  </p>
                </div>
                <div className="relative -mt-10 px-6">
                  {p.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.photoUrl}
                      alt={p.name}
                      className="size-20 rounded-2xl object-cover ring-4 ring-surface"
                    />
                  ) : (
                    <span
                      aria-hidden
                      className="grid size-20 place-items-center rounded-2xl bg-primary-soft font-serif text-2xl text-primary-hover ring-4 ring-surface"
                    >
                      {initials(p.name)}
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col px-6 pb-6 pt-4">
                  <ExpandableText text={p.bio} />
                  <div className="mb-auto mt-4 flex flex-wrap gap-1.5">
                    {p.services
                      .filter((ps) => ps.service.active)
                      .map((ps) => (
                        <span
                          key={ps.serviceId}
                          className="rounded-full bg-primary-soft px-2.5 py-1 text-xs text-primary-hover"
                        >
                          {ps.service.name}
                        </span>
                      ))}
                  </div>
                  <Link
                    href={`/reservar?profesional=${p.id}`}
                    className="mt-6 flex items-center justify-between rounded-2xl border border-primary/20 px-4 py-3 text-sm font-medium text-primary transition-colors hover:border-primary hover:bg-primary hover:text-white"
                  >
                    Reservar con {firstName(p.name)}
                    <span aria-hidden>→</span>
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
                <figure
                  key={g.id}
                  className={`reveal group relative overflow-hidden rounded-2xl ${i === 0 ? "md:col-span-2 md:row-span-2" : ""}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={g.url}
                    alt={g.caption}
                    loading="lazy"
                    className="h-full min-h-48 w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-primary-hover/80 to-transparent px-4 pb-3 pt-10 text-sm text-white">
                    {g.caption}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Coberturas */}
      <section id="coberturas" className="scroll-mt-20 bg-sunken py-20">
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
      <section id="preguntas" className="scroll-mt-20 py-20">
        <div className="container-page grid gap-12 lg:grid-cols-[1fr_1.4fr]">
          <div className="space-y-6">
            <SectionHeading eyebrow="Antes de tu turno" title="Preguntas frecuentes" />
            <div className="reveal rounded-2xl bg-primary p-6 text-white [&_.text-muted]:text-white/75">
              <p className="font-medium">Política de cancelación</p>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">{booking.cancellationPolicy}</p>
            </div>
          </div>
          <div className="reveal divide-y divide-line rounded-2xl border border-line bg-surface">
            {clinicConfig.faqs.map((f) => (
              <details key={f.q} className="group px-6 py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {f.q}
                  <span
                    className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-lg leading-none text-primary transition-transform group-open:rotate-45 group-open:bg-primary group-open:text-white"
                    aria-hidden
                  >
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
      <section id="contacto" className="scroll-mt-20 bg-sunken py-20">
        <div className="container-page grid gap-10 lg:grid-cols-[1fr_1.3fr]">
          <div className="space-y-6">
            <SectionHeading eyebrow="Ubicación" title="Cómo llegar" />
            <dl className="space-y-4 text-[15px]">
              <div>
                <dt className="text-sm text-muted">Dirección</dt>
                <dd>
                  {contact.address}, {contact.city}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Horarios</dt>
                {contact.hours.map((h) => (
                  <dd key={h.days}>
                    {h.days}: {h.time}
                  </dd>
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
            <Link
              href="/reservar"
              className="inline-flex h-12 shrink-0 items-center whitespace-nowrap rounded-full bg-surface px-7 font-medium text-ink hover:bg-white"
            >
              Reservar turno
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
