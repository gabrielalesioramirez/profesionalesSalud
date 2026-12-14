/**
 * ──────────────────────────────────────────────────────────────
 *  CONFIGURACIÓN DEL CONSULTORIO
 *  Este es el único archivo que hay que editar para adaptar el
 *  template a otro consultorio: identidad, contacto, marca,
 *  políticas de reserva, textos y preguntas frecuentes.
 *  Los datos dinámicos (servicios, profesionales, horarios,
 *  coberturas, fotos) se gestionan desde el panel /admin.
 * ──────────────────────────────────────────────────────────────
 */

export const clinicConfig = {
  name: "Espacio Raíz",
  shortName: "Raíz",
  tagline: "Kinesiología, psicología y terapias corporales",
  description:
    "Un consultorio multidisciplinario donde el cuerpo y la mente se tratan con el mismo cuidado. Profesionales matriculados, turnos sin esperas y un espacio pensado para la calma.",

  contact: {
    address: "Av. Hipólito Yrigoyen 482, 1º A",
    city: "Nueva Córdoba, Córdoba",
    phone: "+54 351 555-0142",
    whatsapp: "5493515550142", // formato internacional sin "+" ni espacios
    email: "turnos@espacioraiz.com.ar",
    instagram: "https://instagram.com/espacioraiz",
    hours: [
      { days: "Lunes a viernes", time: "8 a 20 h" },
      { days: "Sábados", time: "9 a 13 h" },
    ],
  },

  map: {
    // Google Maps → Compartir → Insertar un mapa → copiar el src del iframe.
    embedUrl:
      "https://www.google.com/maps?q=Av.+Hip%C3%B3lito+Yrigoyen+482,+C%C3%B3rdoba&output=embed",
    link: "https://maps.google.com/?q=Av.+Hipólito+Yrigoyen+482,+Córdoba",
    howToArrive:
      "A dos cuadras de Plaza España. Líneas de colectivo 10, 19 y 50. Estacionamiento medido sobre la avenida.",
  },

  /** Zona horaria del consultorio: toda la agenda se calcula en esta hora local. */
  locale: "es-AR",
  timeZone: "America/Argentina/Buenos_Aires",
  /** Offset fijo de la zona (Argentina no usa horario de verano). */
  utcOffset: "-03:00",
  currency: "ARS",

  booking: {
    /** Horas mínimas de anticipación para cancelar o reprogramar sin penalidad. */
    cancellationHours: 24,
    /** Horas mínimas de anticipación para reservar un turno. */
    minLeadHours: 2,
    /** Cuántos días hacia adelante se pueden reservar turnos. */
    windowDays: 30,
    /** true: el turno queda CONFIRMADO al reservar. false: queda PENDIENTE hasta que el consultorio lo confirme. */
    autoConfirm: true,
    cancellationPolicy:
      "Podés cancelar o reprogramar tu turno sin cargo hasta 24 horas antes. Pasado ese plazo, comunicate por WhatsApp: el turno puede cobrarse como sesión realizada.",
  },

  /** Paleta de marca. Se inyecta como variables CSS en todo el sitio. */
  theme: {
    canvas: "#E8ECE3", // fondo general (salvia muy suave, no encandila)
    surface: "#F5F6F1", // tarjetas
    sunken: "#DAE2D3", // bloques secundarios (salvia)
    ink: "#1F2620", // texto principal
    muted: "#59614F", // texto secundario
    line: "#C7D0BE", // bordes
    primary: "#4C6246", // verde salvia profundo
    primaryHover: "#3D4F38",
    primarySoft: "#D3DECB",
    accent: "#A86F4C", // arcilla, para detalles puntuales
    danger: "#A14A3B",
  },

  hero: {
    eyebrow: "Consultorio multidisciplinario en Córdoba",
    title: "Un lugar para recuperar el movimiento y la calma",
    subtitle:
      "Kinesiología, psicología y terapias corporales con profesionales que te conocen por tu nombre. Reservá tu turno en línea en menos de un minuto.",
    image:
      "https://images.unsplash.com/photo-1519824145371-296894a0daa9?auto=format&fit=crop&w=1400&q=80",
    highlights: [
      "Profesionales matriculados",
      "Obras sociales y prepagas",
      "Turnos presenciales y online",
    ],
  },

  faqs: [
    {
      q: "¿Necesito orden médica?",
      a: "Para kinesiología con obra social sí: traé la orden con diagnóstico y cantidad de sesiones. Para psicología y terapias corporales no hace falta.",
    },
    {
      q: "¿Cómo me preparo para la primera sesión?",
      a: "Llegá 10 minutos antes, con ropa cómoda y tus estudios previos (radiografías, resonancias, informes). En sesiones online, buscá un lugar tranquilo y con buena conexión.",
    },
    {
      q: "¿Qué pasa si no puedo asistir?",
      a: "Podés cancelar o reprogramar desde “Mis turnos” hasta 24 h antes, sin cargo. Así liberás el cupo para otra persona de la lista de espera.",
    },
    {
      q: "¿Cómo funcionan las sesiones grupales?",
      a: "Algunas terapias, como el circuito de rehabilitación o el yoga terapéutico, son en grupos reducidos. Al reservar vas a ver cuántos cupos quedan en cada horario.",
    },
    {
      q: "¿Qué medios de pago aceptan?",
      a: "Efectivo, transferencia, tarjetas de débito y crédito. El coseguro de obra social se abona en el consultorio.",
    },
    {
      q: "¿Hay accesibilidad para personas con movilidad reducida?",
      a: "Sí. El edificio tiene ascensor y el consultorio está adaptado para sillas de ruedas.",
    },
  ],
} as const;

export type ClinicConfig = typeof clinicConfig;
