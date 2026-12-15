"use client";

import { useState } from "react";

/** Texto recortado a 3 líneas con "Leer más" / "Leer menos". */
export function ExpandableText({ text, className = "" }: { text: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 140;
  return (
    <div className={className}>
      <p className={`text-[15px] leading-relaxed text-muted ${open || !long ? "" : "line-clamp-3"}`}>{text}</p>
      {long && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="mt-1 text-sm font-medium text-primary hover:underline"
        >
          {open ? "Leer menos" : "Leer más"}
        </button>
      )}
    </div>
  );
}
