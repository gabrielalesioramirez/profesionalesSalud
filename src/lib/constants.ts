import type {
  AppointmentStatus,
  GalleryCategory,
  InsuranceKind,
  Modality,
  Role,
  WaitlistStatus,
} from "@/generated/prisma/client";

// Los tipos salen de los enums de prisma/schema.prisma. Acá van las listas (para zod y
// los formularios) y las etiquetas. Solo se importan tipos: este archivo también se usa en el cliente.
export type { AppointmentStatus, GalleryCategory, InsuranceKind, Modality, Role, WaitlistStatus };

/** PATIENT reserva turnos. ADMIN gestiona el consultorio (incluye a los profesionales con acceso al panel) y no puede reservar. */
export const ROLES = ["PATIENT", "ADMIN"] as const satisfies readonly Role[];

export const APPOINTMENT_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
] as const satisfies readonly AppointmentStatus[];

/** Estados que ocupan cupo en la agenda. */
export const ACTIVE_STATUSES: AppointmentStatus[] = ["PENDING", "CONFIRMED", "COMPLETED"];

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  PENDING: "Pendiente",
  CONFIRMED: "Confirmado",
  COMPLETED: "Asistió",
  CANCELLED: "Cancelado",
  NO_SHOW: "Ausente",
};

export const MODALITIES = ["IN_PERSON", "ONLINE", "BOTH"] as const satisfies readonly Modality[];
export const MODALITY_LABEL: Record<Modality, string> = {
  IN_PERSON: "Presencial",
  ONLINE: "Online",
  BOTH: "Presencial u online",
};

export const INSURANCE_KINDS = ["OBRA_SOCIAL", "PREPAGA", "PARTICULAR"] as const satisfies readonly InsuranceKind[];
export const INSURANCE_KIND_LABEL: Record<InsuranceKind, string> = {
  OBRA_SOCIAL: "Obra social",
  PREPAGA: "Prepaga",
  PARTICULAR: "Particular",
};

export const GALLERY_CATEGORIES = ["SPACE", "TEAM"] as const satisfies readonly GalleryCategory[];
export const GALLERY_CATEGORY_LABEL: Record<GalleryCategory, string> = {
  SPACE: "Espacio",
  TEAM: "Equipo",
};

export const WAITLIST_STATUSES = [
  "PENDING_CONFIRMATION",
  "OPEN",
  "NOTIFIED",
  "CLOSED",
] as const satisfies readonly WaitlistStatus[];
export const WAITLIST_STATUS_LABEL: Record<WaitlistStatus, string> = {
  PENDING_CONFIRMATION: "Sin confirmar",
  OPEN: "En espera",
  NOTIFIED: "Avisado",
  CLOSED: "Cerrada",
};

export const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"] as const;

export function groupFormatLabel(capacity: number) {
  return capacity > 1 ? `Grupal · hasta ${capacity} personas` : "Individual";
}

/** Acciones del registro de auditoría (`AuditLog.action`). */
export const AUDIT_ACTION_LABEL = {
  APPOINTMENT_STATUS: "Cambió el estado",
  APPOINTMENT_RESCHEDULED: "Reprogramó",
  ACCESS_GRANTED: "Dio acceso al panel",
  ACCESS_REVOKED: "Quitó el acceso al panel",
  ACCESS_PASSWORD: "Cambió la contraseña de acceso",
  WAITLIST_STATUS: "Cambió el estado",
  ACCOUNT_DELETED: "Eliminó su cuenta",
  DELETED: "Eliminó",
} as const;
export type AuditAction = keyof typeof AUDIT_ACTION_LABEL;

export const AUDIT_ENTITY_LABEL = {
  Appointment: "Turno",
  User: "Cuenta",
  Professional: "Profesional",
  Service: "Servicio",
  Insurance: "Cobertura",
  GalleryImage: "Imagen",
  WaitlistEntry: "Pedido de lista de espera",
  AvailabilityRule: "Franja horaria",
  TimeOff: "Bloqueo de agenda",
} as const;
export type AuditEntity = keyof typeof AUDIT_ENTITY_LABEL;
