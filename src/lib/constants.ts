/** PATIENT reserva turnos. ADMIN gestiona el consultorio (incluye a los profesionales con acceso al panel) y no puede reservar. */
export const ROLES = ["PATIENT", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

export const APPOINTMENT_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** Estados que ocupan cupo en la agenda. */
export const ACTIVE_STATUSES: AppointmentStatus[] = ["PENDING", "CONFIRMED", "COMPLETED"];

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  PENDING: "Pendiente",
  CONFIRMED: "Confirmado",
  COMPLETED: "Asistió",
  CANCELLED: "Cancelado",
  NO_SHOW: "Ausente",
};

export const MODALITIES = ["IN_PERSON", "ONLINE", "BOTH"] as const;
export type Modality = (typeof MODALITIES)[number];
export const MODALITY_LABEL: Record<Modality, string> = {
  IN_PERSON: "Presencial",
  ONLINE: "Online",
  BOTH: "Presencial u online",
};

export const INSURANCE_KINDS = ["OBRA_SOCIAL", "PREPAGA", "PARTICULAR"] as const;
export type InsuranceKind = (typeof INSURANCE_KINDS)[number];
export const INSURANCE_KIND_LABEL: Record<InsuranceKind, string> = {
  OBRA_SOCIAL: "Obra social",
  PREPAGA: "Prepaga",
  PARTICULAR: "Particular",
};

export const GALLERY_CATEGORIES = ["SPACE", "TEAM"] as const;
export type GalleryCategory = (typeof GALLERY_CATEGORIES)[number];
export const GALLERY_CATEGORY_LABEL: Record<GalleryCategory, string> = {
  SPACE: "Espacio",
  TEAM: "Equipo",
};

export const WAITLIST_STATUSES = ["PENDING_CONFIRMATION", "OPEN", "NOTIFIED", "CLOSED"] as const;
export type WaitlistStatus = (typeof WAITLIST_STATUSES)[number];
export const WAITLIST_STATUS_LABEL: Record<WaitlistStatus, string> = {
  PENDING_CONFIRMATION: "Sin confirmar",
  OPEN: "En espera",
  NOTIFIED: "Avisado",
  CLOSED: "Cerrada",
};

export const WEEKDAYS = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
] as const;

export function groupFormatLabel(capacity: number) {
  return capacity > 1 ? `Grupal · hasta ${capacity} personas` : "Individual";
}
