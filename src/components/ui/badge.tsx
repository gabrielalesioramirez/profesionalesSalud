import type { ReactNode } from "react";
import { STATUS_LABEL, type AppointmentStatus } from "@/lib/constants";

type Tone = "neutral" | "primary" | "accent" | "danger" | "muted";

const tones: Record<Tone, string> = {
  neutral: "bg-sunken text-ink",
  primary: "bg-primary-soft text-primary-hover",
  accent: "bg-accent/12 text-accent",
  danger: "bg-danger/10 text-danger",
  muted: "bg-sunken text-muted",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}

const statusTone: Record<AppointmentStatus, Tone> = {
  PENDING: "accent",
  CONFIRMED: "primary",
  COMPLETED: "neutral",
  CANCELLED: "muted",
  NO_SHOW: "danger",
};

export function StatusBadge({ status }: { status: string }) {
  const s = status as AppointmentStatus;
  return <Badge tone={statusTone[s] ?? "neutral"}>{STATUS_LABEL[s] ?? status}</Badge>;
}
