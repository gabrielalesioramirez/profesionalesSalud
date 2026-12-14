"use client";

import { useMemo, useState } from "react";
import { INSURANCE_KIND_LABEL, type InsuranceKind } from "@/lib/constants";

type Item = { id: string; name: string; kind: string; conditions: string | null };

const filters: { value: "ALL" | InsuranceKind; label: string }[] = [
  { value: "ALL", label: "Todas" },
  { value: "OBRA_SOCIAL", label: "Obras sociales" },
  { value: "PREPAGA", label: "Prepagas" },
  { value: "PARTICULAR", label: "Particular" },
];

function normalize(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function CoverageSearch({ items }: { items: Item[] }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"ALL" | InsuranceKind>("ALL");

  const visible = useMemo(
    () =>
      items.filter(
        (i) => (kind === "ALL" || i.kind === kind) && normalize(i.name).includes(normalize(query.trim())),
      ),
    [items, query, kind],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscá tu obra social o prepaga…"
          aria-label="Buscar cobertura"
          className="input sm:max-w-sm"
        />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por tipo">
          {filters.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setKind(f.value)}
              aria-pressed={kind === f.value}
              className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
                kind === f.value
                  ? "border-primary bg-primary text-white"
                  : "border-line bg-surface text-muted hover:text-ink"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-5 py-6 text-sm text-muted">
          No encontramos “{query}”. Escribinos por WhatsApp: muchas coberturas ofrecen reintegro
          y te ayudamos a gestionarlo.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((i) => (
            <li key={i.id} className="rounded-xl border border-line bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium">{i.name}</p>
                <span className="shrink-0 text-xs text-muted">
                  {INSURANCE_KIND_LABEL[i.kind as InsuranceKind] ?? i.kind}
                </span>
              </div>
              {i.conditions && <p className="mt-1.5 text-sm leading-relaxed text-muted">{i.conditions}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
