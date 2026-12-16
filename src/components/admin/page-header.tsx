import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Notice({ ok, error, messages }: { ok?: string; error?: string; messages: Record<string, string> }) {
  const key = error ?? ok;
  if (!key || !messages[key]) return null;
  return (
    <p
      role="status"
      className={`mb-6 rounded-xl px-4 py-3 text-sm ${error ? "bg-danger/8 text-danger" : "bg-primary-soft text-primary-hover"}`}
    >
      {messages[key]}
    </p>
  );
}
