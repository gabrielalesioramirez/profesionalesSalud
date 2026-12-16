"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

export type CarouselService = {
  id: string;
  name: string;
  description: string;
  category: string;
  duration: string;
  modality: string;
  format: string;
  price: string | null;
};

/**
 * Carrusel de fichas de tratamientos con filtro por categoría.
 * Desde otra parte de la página se puede abrir una categoría con el hash
 * `#tratamientos-<n>` (n = índice de la categoría, empezando en 1).
 */
export function ServiceCarousel({ services, categories }: { services: CarouselService[]; categories: string[] }) {
  const [filter, setFilter] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [edges, setEdges] = useState({ start: true, end: false });
  const track = useRef<HTMLUListElement>(null);
  const visible = filter ? services.filter((s) => s.category === filter) : services;

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setProgress(max > 0 ? el.scrollLeft / max : 1);
    setEdges({ start: el.scrollLeft < 4, end: el.scrollLeft > max - 4 });
  }, []);

  useEffect(() => {
    track.current?.scrollTo({ left: 0 });
    measure();
  }, [filter, measure]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  // Atajos desde el hero: #tratamientos-2 → abre la 2.ª categoría.
  useEffect(() => {
    const apply = () => {
      const m = window.location.hash.match(/^#tratamientos-(\d+)$/);
      if (!m) return;
      const cat = categories[Number(m[1]) - 1];
      if (cat) setFilter(cat);
      document.getElementById("servicios")?.scrollIntoView({ behavior: "smooth" });
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, [categories]);

  const page = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: "smooth" });
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div role="tablist" aria-label="Filtrar por área" className="flex flex-wrap gap-2">
          {[null, ...categories].map((c) => {
            const active = filter === c;
            return (
              <button
                key={c ?? "todos"}
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(c)}
                className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${
                  active
                    ? "border-primary bg-primary text-white"
                    : "border-primary/25 bg-surface/60 text-primary hover:border-primary hover:bg-primary-soft"
                }`}
              >
                {c ?? "Todos"}
                <span className={`ml-1.5 text-xs ${active ? "text-white/70" : "text-primary/60"}`}>
                  {c ? services.filter((s) => s.category === c).length : services.length}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex gap-2">
          <ArrowButton dir={-1} disabled={edges.start} onClick={() => page(-1)} />
          <ArrowButton dir={1} disabled={edges.end} onClick={() => page(1)} />
        </div>
      </div>

      <ul
        ref={track}
        onScroll={measure}
        className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-5 px-5 pb-4 pt-1 [scrollbar-width:none] sm:-mx-8 sm:scroll-px-8 sm:px-8 [&::-webkit-scrollbar]:hidden"
      >
        {visible.map((s) => (
          <li key={s.id} className="w-[82%] shrink-0 snap-start sm:w-[320px]">
            <article className="group flex h-full flex-col overflow-hidden rounded-3xl border border-primary/15 bg-surface shadow-[0_1px_0_rgba(30,45,28,0.04)] transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-[0_18px_40px_-20px_rgba(30,45,28,0.45)]">
              <div className="bg-primary-soft px-6 pb-5 pt-6 transition-colors duration-300 group-hover:bg-primary">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary transition-colors group-hover:text-white/70">
                  {s.category}
                </p>
                <h4 className="mt-2 min-h-[3.4rem] font-serif text-2xl leading-tight text-ink transition-colors group-hover:text-white">
                  {s.name}
                </h4>
              </div>
              <div className="flex flex-1 flex-col px-6 pb-6 pt-5">
                <p className="line-clamp-3 text-[15px] leading-relaxed text-muted">{s.description}</p>
                <ul className="mt-4 flex flex-wrap gap-1.5 text-xs">
                  {[s.duration, s.modality, s.format].map((t) => (
                    <li key={t} className="rounded-full border border-primary/20 px-2.5 py-1 text-primary">
                      {t}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto flex items-end justify-between gap-3 pt-6">
                  <p className="text-xl font-semibold">
                    {s.price ?? <span className="text-sm font-normal text-muted">Consultar valor</span>}
                  </p>
                  <Link
                    href={`/reservar?servicio=${s.id}`}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
                  >
                    Reservar
                    <span aria-hidden className="transition-transform group-hover:translate-x-0.5">
                      →
                    </span>
                  </Link>
                </div>
              </div>
            </article>
          </li>
        ))}
      </ul>

      <div className="mt-2 h-1 overflow-hidden rounded-full bg-primary/10" aria-hidden>
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-200"
          style={{ width: `${Math.max(12, progress * 100)}%` }}
        />
      </div>
    </div>
  );
}

function ArrowButton({ dir, disabled, onClick }: { dir: 1 | -1; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={dir === 1 ? "Ver más tratamientos" : "Ver tratamientos anteriores"}
      className="grid size-11 place-items-center rounded-full border border-primary/30 bg-surface text-lg text-primary transition-colors hover:bg-primary hover:text-white disabled:pointer-events-none disabled:opacity-35"
    >
      {dir === 1 ? "→" : "←"}
    </button>
  );
}
