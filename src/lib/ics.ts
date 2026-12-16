import { clinicConfig } from "@/config/clinic";

type CalendarEvent = {
  id: string;
  title: string;
  description: string;
  location: string;
  start: Date;
  end: Date;
};

function icsDate(d: Date) {
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

function escape(text: string) {
  return text.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

export function buildIcs(ev: CalendarEvent) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${clinicConfig.name}//Turnos//ES`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${ev.id}@turnos`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(ev.start)}`,
    `DTEND:${icsDate(ev.end)}`,
    `SUMMARY:${escape(ev.title)}`,
    `DESCRIPTION:${escape(ev.description)}`,
    `LOCATION:${escape(ev.location)}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT2H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escape(ev.title)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

export function googleCalendarUrl(ev: Omit<CalendarEvent, "id">) {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: ev.title,
    dates: `${icsDate(ev.start)}/${icsDate(ev.end)}`,
    details: ev.description,
    location: ev.location,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function appointmentEvent(a: {
  id: string;
  start: Date;
  end: Date;
  modality: string;
  service: { name: string };
  professional: { name: string };
}) {
  const online = a.modality === "ONLINE";
  return {
    id: a.id,
    title: `${a.service.name} · ${clinicConfig.name}`,
    description: `Turno con ${a.professional.name}.${online ? " Sesión online: el enlace llega por WhatsApp." : ""}\n${clinicConfig.booking.cancellationPolicy}`,
    location: online ? "Online" : `${clinicConfig.contact.address}, ${clinicConfig.contact.city}`,
    start: a.start,
    end: a.end,
  };
}
