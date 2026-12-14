"use client";

import { useEffect, useId, useRef, useState } from "react";

/** Botón "i" que despliega la descripción del servicio sobre la tarjeta. */
export function ServiceInfo({ name, description }: { name: string; description: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="absolute right-3 top-3 z-10">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`Más información sobre ${name}`}
        onClick={() => setOpen((v) => !v)}
        className={`grid size-7 place-items-center rounded-full border font-serif text-sm italic transition-colors ${
          open
            ? "border-primary bg-primary text-white"
            : "border-primary/30 bg-primary-soft text-primary hover:border-primary hover:bg-primary hover:text-white"
        }`}
      >
        i
      </button>
      {open && (
        <div
          id={id}
          role="dialog"
          aria-label={name}
          className="absolute right-0 top-9 w-72 max-w-[calc(100vw-3rem)] rounded-xl border border-primary/25 bg-surface p-4 text-sm leading-relaxed text-ink shadow-[0_12px_32px_-12px_rgba(30,45,28,0.35)]"
        >
          <p className="mb-1 font-medium text-primary">{name}</p>
          <p className="text-muted">{description}</p>
        </div>
      )}
    </div>
  );
}
