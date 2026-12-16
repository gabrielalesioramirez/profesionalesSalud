/**
 * ──────────────────────────────────────────────────────────────
 *  CONFIGURACIÓN DEL CONSULTORIO
 *  Este es el único archivo que hay que editar para adaptar el
 *  template a otro consultorio: identidad, contacto, marca,
 *  políticas de reserva, textos legales y preguntas frecuentes.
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
    embedUrl: "https://www.google.com/maps?q=Av.+Hip%C3%B3lito+Yrigoyen+482,+C%C3%B3rdoba&output=embed",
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

  notifications: {
    /**
     * Email al marcar "Asistió" o "Ausente" en un turno.
     * - "none": no se manda nada.
     * - "thanks": un agradecimiento la primera vez que se marca "Asistió". Las ausencias
     *   y las correcciones (por ejemplo, de "Ausente" a "Asistió") nunca se avisan.
     */
    attendance: "none" as "none" | "thanks",
  },

  /**
   * Textos legales de /privacidad y /terminos.
   *
   * TODO legal: son textos base, no asesoramiento jurídico. Un abogado tiene que revisarlos
   * completos antes de publicar. Los puntos que seguro requieren una decisión están marcados
   * con "TODO legal"; los que van entre corchetes se ven en el sitio hasta completarlos.
   */
  legal: {
    /** Cambiala cada vez que modifiques los textos: los pacientes van a tener que volver a aceptarlos. */
    version: "2026-12-16",
    privacy: [
      {
        title: "Quién es responsable de tus datos",
        body: [
          "El responsable de la base de datos es [TODO legal: nombre o razón social], CUIT [TODO legal: CUIT], con domicilio en [TODO legal: domicilio legal]. Los datos de contacto del consultorio están al final de esta página.",
          // TODO legal: completar después de inscribir la base (ver el checklist del README).
          "Inscripción en el Registro Nacional de Bases de Datos Personales: [TODO legal: número de registro].",
        ],
      },
      {
        title: "Qué datos guardamos",
        body: [
          "De tu cuenta: nombre, email, teléfono, cobertura médica y número de afiliado. Si entrás con Google, también la foto de tu perfil.",
          "De tu atención: los turnos que reservás, su estado y los comentarios que escribas. Son datos relacionados con tu salud, que la Ley 25.326 considera sensibles.",
          "No estás obligado a dar datos de salud por este sitio: los comentarios son opcionales. Sin nombre, email y teléfono no podemos registrar un turno.",
        ],
      },
      {
        title: "Para qué los usamos",
        body: [
          "Para gestionar tus turnos, enviarte confirmaciones y recordatorios, avisarte si se libera un lugar en la lista de espera y que el profesional pueda preparar tu atención.",
          "No vendemos tus datos ni los usamos para publicidad.",
        ],
      },
      {
        title: "Quién accede a ellos",
        body: [
          "El personal del consultorio y los profesionales con acceso al panel, que están obligados a guardar secreto profesional.",
          // TODO legal: dejar solo los proveedores que se usen, con el país donde guardan los datos, y
          // evaluar la transferencia internacional (art. 12 de la Ley 25.326) y los contratos con cada uno.
          "También los proveedores técnicos que hacen funcionar el sitio, solo en la medida necesaria: alojamiento y base de datos, envío de emails, WhatsApp (Meta) y, si entrás con su cuenta, Google. [TODO legal: lista de proveedores y países]. Algunos pueden estar fuera de la Argentina.",
        ],
      },
      {
        title: "Cuánto tiempo los conservamos",
        body: [
          "Mientras tengas tu cuenta. Si la eliminás, borramos tus datos personales y conservamos los turnos sin nada que te identifique.",
          // TODO legal: la Ley 26.529 (art. 18) obliga a guardar la historia clínica al menos 10 años desde la
          // última actuación. Definir si los turnos del sitio forman parte de ella: en ese caso no alcanza con anonimizar.
          "La historia clínica que lleva cada profesional se conserva aparte, durante el plazo que fija la Ley 26.529, aunque elimines tu cuenta de este sitio.",
          "Si te anotás en la lista de espera y no confirmás tu email, borramos el pedido a los 7 días. Los enlaces para confirmar tu email o cambiar tu contraseña los borramos 7 días después de que vencen o los usás.",
          // Si cambiás AUDIT_RETENTION_DAYS, cambiá también este plazo.
          // TODO legal: confirmar que 2 años alcanza para el registro de cambios.
          "El registro de quién cambió qué en el sitio lo borramos a los 2 años. No incluye tu nombre, tu contacto ni tus comentarios.",
          "Para frenar abusos, cada intento de ingreso, registro o reserva guarda un código cifrado que se calcula con tu dirección IP y, a veces, tu email. No permite leerlos y lo borramos en uno o dos días.",
          "Las copias de seguridad pueden conservar datos eliminados hasta que se renuevan: [TODO legal: plazo de las copias].",
        ],
      },
      {
        title: "Tus derechos",
        body: [
          "Podés acceder a tus datos, corregirlos, actualizarlos y pedir que los eliminemos. Desde “Mi cuenta” podés hacerlo directamente: editarlos, descargarlos o eliminar tu cuenta. También podés escribirnos al email que figura al final.",
          "Si no tenés cuenta y te anotaste en la lista de espera, escribinos desde ese mismo email para acceder a tus datos o eliminarlos.",
          "Podés retirar tu consentimiento en cualquier momento eliminando tu cuenta. No afecta lo que ya hicimos con tu autorización.",
          // TODO legal: confirmar que las dos leyendas siguen vigentes (art. 14 de la Ley 25.326 y Resolución AAIP 14/2018).
          "El titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los mismos en forma gratuita a intervalos no inferiores a seis meses, salvo que se acredite un interés legítimo al efecto, conforme lo establecido en el artículo 14, inciso 3 de la Ley N° 25.326.",
          "LA AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA, en su carácter de Órgano de Control de la Ley N° 25.326, tiene la atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos personales.",
        ],
      },
      {
        title: "Cómo los protegemos",
        body: [
          "El sitio usa conexión cifrada, las contraseñas se guardan de forma que nadie puede leerlas y el acceso al panel está restringido al personal autorizado.",
        ],
      },
      {
        title: "Cookies",
        body: [
          "Usamos solo las cookies necesarias para mantener tu sesión iniciada. El mapa de Google y la verificación antirrobots de Cloudflare pueden usar las suyas.",
        ],
      },
      {
        title: "Menores de edad",
        body: [
          // TODO legal: definir desde qué edad puede registrarse y consentir un adolescente (art. 26 del Código Civil y Comercial).
          "Si el paciente es menor de 18 años, la cuenta la tiene que crear su madre, padre o representante legal.",
        ],
      },
    ],
    terms: [
      {
        title: "Qué es este sitio",
        body: [
          "Este sitio permite conocer el consultorio y reservar, reprogramar y cancelar turnos. No reemplaza la consulta con un profesional ni sirve para urgencias: si tenés una, llamá al 107 o andá a la guardia más cercana.",
        ],
      },
      {
        title: "Tu cuenta",
        body: [
          "Los datos que cargues tienen que ser verdaderos y estar actualizados. Cuidá tu contraseña: lo que se haga desde tu cuenta se considera hecho por vos.",
          "La cuenta es personal. Si reservás para un menor o una persona a tu cargo, lo hacés como su representante.",
        ],
      },
      {
        title: "Turnos, cancelaciones e inasistencias",
        body: [
          // TODO legal: revisar el cobro de la sesión por cancelación tardía o inasistencia (Ley 24.240 de Defensa del Consumidor).
          "Se aplica la política de cancelación que ves al reservar y que está al final de esta página.",
          "El consultorio puede reprogramar o cancelar un turno por razones de fuerza mayor o ausencia del profesional, y te va a avisar por email.",
        ],
      },
      {
        title: "Precios y coberturas",
        body: [
          "Los precios publicados son orientativos. La cobertura de tu obra social o prepaga depende de tu plan y de su autorización: confirmala antes de la sesión.",
        ],
      },
      {
        title: "Responsabilidad",
        body: [
          // TODO legal: redactar el alcance de la responsabilidad del consultorio y de cada profesional.
          "Hacemos lo posible para que el sitio funcione siempre, pero puede tener interrupciones. Si no podés reservar, comunicate por teléfono o WhatsApp.",
        ],
      },
      {
        title: "Cambios y ley aplicable",
        body: [
          "Si cambiamos estos términos o la política de privacidad, te vamos a pedir que los aceptes otra vez antes de tu próxima reserva.",
          // TODO legal: confirmar la jurisdicción.
          "Se aplican las leyes de la República Argentina. [TODO legal: jurisdicción].",
        ],
      },
    ],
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
    image: "https://images.unsplash.com/photo-1519824145371-296894a0daa9?auto=format&fit=crop&w=1400&q=80",
    highlights: ["Profesionales matriculados", "Obras sociales y prepagas", "Turnos presenciales y online"],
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
