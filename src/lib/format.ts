import { clinicConfig } from "@/config/clinic";

export function formatPrice(value: number | null | undefined) {
  if (value == null) return null;
  return new Intl.NumberFormat(clinicConfig.locale, {
    style: "currency",
    currency: clinicConfig.currency,
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDuration(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function initials(name: string) {
  return name
    .replace(/^(Lic\.|Dr\.|Dra\.|Klgo\.|Klga\.)\s*/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function slugify(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function whatsappLink(message?: string) {
  const base = `https://wa.me/${clinicConfig.contact.whatsapp}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

/** Enlace de WhatsApp a un teléfono de paciente (se quitan espacios y símbolos). */
export function whatsappTo(phone: string, message?: string) {
  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}
