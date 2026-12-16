/**
 * Datos de ejemplo: consultorio multidisciplinario con kinesiología,
 * psicología y terapias corporales. Ejecutar con `npm run db:seed`
 * (o `npm run db:reset` para borrar todo y volver a sembrar).
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type AppointmentModality, type AppointmentStatus } from "../src/generated/prisma/client";
import { consentData } from "../src/lib/consent";
import { hashPassword } from "../src/lib/password";
import { addDays, addMinutes, todayKey, weekdayOf, zonedDate } from "../src/lib/time";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const img = (id: string, w = 1200) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=75`;

/** Próximo día (a partir de mañana + offset semanas) con ese día de la semana. */
function nextWeekday(weekday: number, weeksAhead = 0) {
  let key = addDays(todayKey(), 1);
  while (weekdayOf(key) !== weekday) key = addDays(key, 1);
  return addDays(key, weeksAhead * 7);
}
function prevWeekday(weekday: number) {
  let key = addDays(todayKey(), -1);
  while (weekdayOf(key) !== weekday) key = addDays(key, -1);
  return key;
}

async function main() {
  console.log("Limpiando base…");
  await prisma.waitlistEntry.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.timeOff.deleteMany();
  await prisma.availabilityRule.deleteMany();
  await prisma.professionalService.deleteMany();
  await prisma.professional.deleteMany();
  await prisma.service.deleteMany();
  await prisma.rateLimit.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.verificationToken.deleteMany();
  await prisma.user.deleteMany();
  await prisma.insurance.deleteMany();
  await prisma.galleryImage.deleteMany();

  // Hasta 8 pacientes a la vez en el consultorio (sumando todos los profesionales).
  await prisma.clinicSettings.upsert({
    where: { id: 1 },
    update: { maxConcurrentPatients: 8 },
    create: { id: 1, maxConcurrentPatients: 8 },
  });

  // ── Coberturas ────────────────────────────────────────────────
  const insuranceData = [
    {
      name: "APROSS",
      kind: "OBRA_SOCIAL",
      conditions: "Kinesiología con orden médica y autorización previa. Coseguro según plan.",
    },
    { name: "OSDE", kind: "PREPAGA", conditions: "Planes 210 en adelante. Psicología: hasta 30 sesiones anuales." },
    { name: "Swiss Medical", kind: "PREPAGA", conditions: "Todos los planes. Requiere credencial digital vigente." },
    { name: "Sancor Salud", kind: "PREPAGA", conditions: "Planes 1000 en adelante, con orden para kinesiología." },
    { name: "Galeno", kind: "PREPAGA", conditions: "Planes Oro y Plata. Reintegro para terapias corporales." },
    { name: "Medifé", kind: "PREPAGA", conditions: "Plan Bronce con coseguro; Plata y Oro sin coseguro." },
    { name: "OSECAC", kind: "OBRA_SOCIAL", conditions: "Solo kinesiología, con autorización previa en delegación." },
    { name: "PAMI", kind: "OBRA_SOCIAL", conditions: "Kinesiología con orden del médico de cabecera (OME)." },
    {
      name: "Particular",
      kind: "PARTICULAR",
      conditions: "Abonás la sesión en el consultorio. Emitimos factura para reintegro.",
    },
  ] as const;
  const insurances = Object.fromEntries(
    await Promise.all(
      insuranceData.map(async (i) => [i.name, await prisma.insurance.create({ data: { ...i } })] as const),
    ),
  );

  // ── Servicios ─────────────────────────────────────────────────
  const serviceData = [
    {
      slug: "kinesiologia-traumatologica",
      name: "Kinesiología traumatológica",
      category: "Kinesiología",
      durationMin: 45,
      capacity: 1,
      modality: "IN_PERSON",
      price: 18000,
      description:
        "Tratamiento de lesiones musculares, articulares y de columna con terapia manual, ejercicio terapéutico y agentes físicos.",
    },
    {
      slug: "rehabilitacion-postquirurgica",
      name: "Rehabilitación postquirúrgica",
      category: "Kinesiología",
      durationMin: 60,
      capacity: 1,
      modality: "IN_PERSON",
      price: 21000,
      description:
        "Plan progresivo para recuperar movilidad y fuerza después de cirugías de rodilla, hombro, cadera o columna.",
    },
    {
      slug: "rpg",
      name: "Reeducación Postural Global (RPG)",
      category: "Kinesiología",
      durationMin: 60,
      capacity: 1,
      modality: "IN_PERSON",
      price: 22000,
      description: "Método postural para dolores crónicos de espalda y cuello, escoliosis y desequilibrios musculares.",
    },
    {
      slug: "circuito-rehabilitacion",
      name: "Circuito de rehabilitación",
      category: "Kinesiología",
      durationMin: 60,
      capacity: 4,
      modality: "IN_PERSON",
      price: 12000,
      description:
        "Sesión grupal reducida y supervisada: fortalecimiento, estabilidad y readaptación a la actividad diaria.",
    },
    {
      slug: "psicoterapia-individual",
      name: "Psicoterapia individual",
      category: "Psicología",
      durationMin: 50,
      capacity: 1,
      modality: "BOTH",
      price: 25000,
      description:
        "Espacio terapéutico para adolescentes y adultos: ansiedad, duelos, estrés, vínculos y cambios vitales.",
    },
    {
      slug: "terapia-de-pareja",
      name: "Terapia de pareja",
      category: "Psicología",
      durationMin: 60,
      capacity: 1,
      modality: "BOTH",
      price: 32000,
      description: "Acompañamiento para mejorar la comunicación, atravesar crisis y tomar decisiones en conjunto.",
    },
    {
      slug: "grupo-ansiedad",
      name: "Grupo de manejo de la ansiedad",
      category: "Psicología",
      durationMin: 90,
      capacity: 8,
      modality: "IN_PERSON",
      price: 15000,
      description: "Encuentros semanales con herramientas cognitivo-conductuales, respiración y psicoeducación.",
    },
    {
      slug: "drenaje-linfatico",
      name: "Drenaje linfático manual",
      category: "Terapias corporales",
      durationMin: 60,
      capacity: 1,
      modality: "IN_PERSON",
      price: 20000,
      description:
        "Técnica suave que estimula la circulación linfática. Indicado en edemas, posoperatorios y retención de líquidos.",
    },
    {
      slug: "masaje-descontracturante",
      name: "Masaje descontracturante",
      category: "Terapias corporales",
      durationMin: 50,
      capacity: 1,
      modality: "IN_PERSON",
      price: 19000,
      description: "Trabajo profundo sobre contracturas de espalda, cuello y hombros para aliviar tensión y dolor.",
    },
    {
      slug: "yoga-terapeutico",
      name: "Yoga terapéutico",
      category: "Terapias corporales",
      durationMin: 60,
      capacity: 6,
      modality: "IN_PERSON",
      price: 9000,
      description:
        "Clases en grupos pequeños, adaptadas a lesiones, embarazo o dolor crónico. No hace falta experiencia previa.",
    },
  ] as const;
  const services = Object.fromEntries(
    await Promise.all(
      serviceData.map(async (s, i) => [s.slug, await prisma.service.create({ data: { ...s, sortOrder: i } })] as const),
    ),
  );

  // ── Usuarios ──────────────────────────────────────────────────
  // Cada contraseña se hashea una sola vez (bcrypt con costo 12 tarda). Todas las cuentas de ejemplo quedan verificadas.
  const [adminHash, profeHash, pacienteHash] = await Promise.all(
    ["admin1234", "profe1234", "paciente1234"].map((p) => hashPassword(p)),
  );
  const verified = new Date();
  const admin = await prisma.user.create({
    data: {
      name: "Recepción Espacio Raíz",
      email: "admin@consultorio.test",
      role: "ADMIN",
      passwordHash: adminHash,
      emailVerified: verified,
      phone: "+54 351 555-0142",
    },
  });
  const martinaUser = await prisma.user.create({
    data: {
      name: "Martina Ferreyra",
      email: "martina@consultorio.test",
      role: "ADMIN",
      passwordHash: profeHash,
      emailVerified: verified,
    },
  });
  const carolinaUser = await prisma.user.create({
    data: {
      name: "Carolina Ibáñez",
      email: "carolina@consultorio.test",
      role: "ADMIN",
      passwordHash: profeHash,
      emailVerified: verified,
    },
  });

  const patientsData = [
    {
      name: "Lucía Benítez",
      email: "paciente@consultorio.test",
      phone: "+54 351 612-3344",
      insurance: "OSDE",
      number: "61 234567 8 01",
    },
    {
      name: "Federico Almada",
      email: "federico@ejemplo.test",
      phone: "+54 351 698-1122",
      insurance: "APROSS",
      number: "20-30111222-5",
    },
    {
      name: "Rocío Quinteros",
      email: "rocio@ejemplo.test",
      phone: "+54 351 655-8899",
      insurance: "Swiss Medical",
      number: "800006-12345",
    },
    {
      name: "Gustavo Molina",
      email: "gustavo@ejemplo.test",
      phone: "+54 351 677-4455",
      insurance: "Particular",
      number: null,
    },
    {
      name: "Ana Paula Ríos",
      email: "anapaula@ejemplo.test",
      phone: "+54 351 633-2211",
      insurance: "Sancor Salud",
      number: "1500-778899",
    },
    {
      name: "Marcos Villegas",
      email: "marcos@ejemplo.test",
      phone: "+54 351 644-9090",
      insurance: "Galeno",
      number: "GA-55120",
    },
  ];
  const patients = [] as { id: string; name: string }[];
  for (const p of patientsData) {
    patients.push(
      await prisma.user.create({
        data: {
          name: p.name,
          email: p.email,
          phone: p.phone,
          role: "PATIENT",
          passwordHash: pacienteHash,
          emailVerified: verified,
          insuranceId: insurances[p.insurance].id,
          insuranceNumber: p.number,
          ...consentData(),
        },
      }),
    );
  }
  const [lucia, federico, rocio, gustavo, anaPaula, marcos] = patients as unknown as [
    { id: string },
    { id: string },
    { id: string },
    { id: string },
    { id: string },
    { id: string },
  ];

  // ── Profesionales, servicios y horarios ───────────────────────
  const prosData = [
    {
      key: "martina",
      userId: martinaUser.id,
      name: "Lic. Martina Ferreyra",
      title: "Licenciada en Kinesiología y Fisiatría",
      license: "MP 4512",
      specialty: "Kinesiología traumatológica y deportiva",
      bio: "Doce años acompañando la recuperación de lesiones deportivas y posquirúrgicas. Trabaja con terapia manual y ejercicio progresivo, siempre explicando el porqué de cada paso.",
      services: ["kinesiologia-traumatologica", "rehabilitacion-postquirurgica", "circuito-rehabilitacion"],
      rules: [
        { weekday: 1, startTime: "08:00", endTime: "13:00", slotMinutes: 60 },
        { weekday: 3, startTime: "08:00", endTime: "13:00", slotMinutes: 60 },
        { weekday: 5, startTime: "14:00", endTime: "19:00", slotMinutes: 60 },
      ],
    },
    {
      key: "tomas",
      name: "Lic. Tomás Gauna",
      title: "Licenciado en Kinesiología",
      license: "MP 5120",
      specialty: "RPG y rehabilitación de columna",
      bio: "Especializado en Reeducación Postural Global y dolor lumbar crónico. Coordina el circuito de rehabilitación grupal de la tarde.",
      services: ["rpg", "circuito-rehabilitacion", "kinesiologia-traumatologica"],
      rules: [
        { weekday: 2, startTime: "14:00", endTime: "20:00", slotMinutes: 60 },
        { weekday: 4, startTime: "14:00", endTime: "20:00", slotMinutes: 60 },
        { weekday: 6, startTime: "09:00", endTime: "13:00", slotMinutes: 60 },
      ],
    },
    {
      key: "carolina",
      userId: carolinaUser.id,
      name: "Lic. Carolina Ibáñez",
      title: "Licenciada en Psicología",
      license: "MP 8831",
      specialty: "Psicoterapia cognitiva y terapia de pareja",
      bio: "Atiende adolescentes, adultos y parejas desde un enfoque cognitivo-integrativo. Ofrece sesiones presenciales y online.",
      services: ["psicoterapia-individual", "terapia-de-pareja"],
      rules: [1, 2, 3, 4].map((weekday) => ({ weekday, startTime: "15:00", endTime: "20:00", slotMinutes: 60 })),
    },
    {
      key: "julian",
      name: "Lic. Julián Paz",
      title: "Licenciado en Psicología",
      license: "MP 9012",
      specialty: "Ansiedad, estrés y abordajes grupales",
      bio: "Coordina el grupo de manejo de la ansiedad y atiende consultas individuales de adultos. Formación en terapia cognitivo-conductual y mindfulness.",
      services: ["psicoterapia-individual", "grupo-ansiedad"],
      rules: [
        { weekday: 2, startTime: "09:00", endTime: "13:00", slotMinutes: 60 },
        { weekday: 5, startTime: "09:00", endTime: "12:00", slotMinutes: 60 },
        { weekday: 3, startTime: "18:30", endTime: "20:00", slotMinutes: 90 },
      ],
    },
    {
      key: "valentina",
      name: "Valentina Ruiz",
      title: "Terapeuta corporal y profesora de yoga",
      license: "Mat. Técnica 1203",
      specialty: "Drenaje linfático, masoterapia y yoga terapéutico",
      bio: "Combina técnicas manuales suaves con movimiento consciente. Trabaja en conjunto con el equipo de kinesiología en posoperatorios.",
      services: ["drenaje-linfatico", "masaje-descontracturante", "yoga-terapeutico"],
      rules: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startTime: "10:00", endTime: "18:00", slotMinutes: 60 })),
    },
  ];

  const pros: Record<string, { id: string }> = {};
  for (const [i, p] of prosData.entries()) {
    pros[p.key] = await prisma.professional.create({
      data: {
        userId: p.userId,
        name: p.name,
        title: p.title,
        license: p.license,
        specialty: p.specialty,
        bio: p.bio,
        sortOrder: i,
        services: { create: p.services.map((slug) => ({ serviceId: services[slug].id })) },
        availability: { create: p.rules },
      },
    });
  }

  // Bloqueos: licencia de Tomás y un feriado para todos.
  const tomasOffDay = nextWeekday(4, 1);
  await prisma.timeOff.create({
    data: {
      professionalId: pros.tomas.id,
      start: zonedDate(tomasOffDay, "00:00"),
      end: zonedDate(addDays(tomasOffDay, 3), "00:00"),
      reason: "Congreso de RPG",
    },
  });
  const holiday = nextWeekday(3, 2);
  for (const p of Object.values(pros)) {
    await prisma.timeOff.create({
      data: {
        professionalId: p.id,
        start: zonedDate(holiday, "00:00"),
        end: zonedDate(addDays(holiday, 1), "00:00"),
        reason: "Feriado",
      },
    });
  }
  await prisma.timeOff.create({
    data: {
      professionalId: pros.valentina.id,
      start: zonedDate(nextWeekday(2), "13:00"),
      end: zonedDate(nextWeekday(2), "14:00"),
      reason: "Pausa de almuerzo",
    },
  });

  // ── Turnos ────────────────────────────────────────────────────
  const book = async (o: {
    patient: { id: string };
    pro: string;
    service: string;
    date: string;
    time: string;
    status?: AppointmentStatus;
    modality?: AppointmentModality;
    coverage?: string;
  }) => {
    const svc = services[o.service];
    const start = zonedDate(o.date, o.time);
    return prisma.appointment.create({
      data: {
        patientId: o.patient.id,
        professionalId: pros[o.pro].id,
        serviceId: svc.id,
        start,
        end: addMinutes(start, svc.durationMin),
        status: o.status ?? "CONFIRMED",
        modality: o.modality ?? "IN_PERSON",
        coverage: o.coverage ?? null,
        cancelledAt: o.status === "CANCELLED" ? new Date() : null,
      },
    });
  };

  // Paciente de prueba (Lucía): historial + próximos turnos.
  await book({
    patient: lucia,
    pro: "martina",
    service: "kinesiologia-traumatologica",
    date: prevWeekday(1),
    time: "09:00",
    status: "COMPLETED",
    coverage: "OSDE",
  });
  await book({
    patient: lucia,
    pro: "carolina",
    service: "psicoterapia-individual",
    date: prevWeekday(2),
    time: "16:00",
    status: "CANCELLED",
    modality: "ONLINE",
  });
  await book({
    patient: lucia,
    pro: "martina",
    service: "kinesiologia-traumatologica",
    date: nextWeekday(1),
    time: "09:00",
    coverage: "OSDE",
  });
  await book({
    patient: lucia,
    pro: "carolina",
    service: "psicoterapia-individual",
    date: nextWeekday(4),
    time: "17:00",
    modality: "ONLINE",
    status: "PENDING",
    coverage: "OSDE",
  });

  // Circuito grupal con cupos parcialmente ocupados (3 de 4).
  const circuitDay = nextWeekday(2);
  for (const p of [federico, gustavo, marcos]) {
    await book({ patient: p, pro: "tomas", service: "circuito-rehabilitacion", date: circuitDay, time: "18:00" });
  }
  // Yoga: un horario completo (6/6) para probar lista de espera.
  const yogaDay = nextWeekday(3);
  for (const p of [federico, rocio, gustavo, anaPaula, marcos, lucia]) {
    await book({ patient: p, pro: "valentina", service: "yoga-terapeutico", date: yogaDay, time: "17:00" });
  }
  // Grupo de ansiedad con 5 de 8.
  for (const p of [rocio, gustavo, anaPaula, marcos, federico]) {
    await book({ patient: p, pro: "julian", service: "grupo-ansiedad", date: nextWeekday(3), time: "18:30" });
  }
  // Agenda de la semana.
  await book({
    patient: federico,
    pro: "martina",
    service: "rehabilitacion-postquirurgica",
    date: nextWeekday(1),
    time: "10:00",
    coverage: "APROSS",
  });
  await book({ patient: rocio, pro: "carolina", service: "terapia-de-pareja", date: nextWeekday(1), time: "18:00" });
  await book({
    patient: anaPaula,
    pro: "valentina",
    service: "drenaje-linfatico",
    date: nextWeekday(2),
    time: "11:00",
    coverage: "Sancor Salud",
  });
  await book({
    patient: marcos,
    pro: "tomas",
    service: "rpg",
    date: nextWeekday(4),
    time: "15:00",
    status: "PENDING",
    coverage: "Galeno",
  });
  await book({
    patient: gustavo,
    pro: "julian",
    service: "psicoterapia-individual",
    date: nextWeekday(5),
    time: "10:00",
  });
  await book({
    patient: anaPaula,
    pro: "martina",
    service: "kinesiologia-traumatologica",
    date: nextWeekday(3),
    time: "11:00",
  });
  await book({
    patient: rocio,
    pro: "valentina",
    service: "masaje-descontracturante",
    date: nextWeekday(5),
    time: "15:00",
  });

  // ── Lista de espera ───────────────────────────────────────────
  await prisma.waitlistEntry.create({
    data: {
      name: "Rocío Quinteros",
      email: "rocio@ejemplo.test",
      phone: "+54 351 655-8899",
      userId: rocio.id,
      serviceId: services["rpg"].id,
      professionalId: pros.tomas.id,
      preferredDate: nextWeekday(6),
      notes: "Solo puedo los sábados por la mañana.",
    },
  });
  await prisma.waitlistEntry.create({
    data: {
      name: "Carla Medina",
      email: "carla@ejemplo.test",
      phone: "+54 351 611-0000",
      serviceId: services["yoga-terapeutico"].id,
      preferredDate: yogaDay,
      notes: "Embarazo de 20 semanas.",
    },
  });

  // ── Galería ───────────────────────────────────────────────────
  const gallery = [
    { id: "1524758631624-e2822e304c36", caption: "Sala de espera", category: "SPACE" },
    { id: "1540555700478-4be289fbecef", caption: "Box de terapias corporales", category: "SPACE" },
    { id: "1571019613454-1cb2f99b2d8b", caption: "Espacio de ejercicio terapéutico", category: "SPACE" },
    { id: "1600334089648-b0d9d3028eb2", caption: "Sala de masoterapia", category: "SPACE" },
    { id: "1519824145371-296894a0daa9", caption: "Terapia manual en kinesiología", category: "TEAM" },
    { id: "1544161515-4ab6ce6db874", caption: "Drenaje linfático manual", category: "TEAM" },
  ] as const;
  for (const [i, g] of gallery.entries()) {
    await prisma.galleryImage.create({
      data: { url: img(g.id), caption: g.caption, category: g.category, sortOrder: i },
    });
  }

  console.log("✔ Seed completo.");
  console.log("  Admin:        admin@consultorio.test / admin1234");
  console.log("  Profesionales con acceso admin: martina@ y carolina@consultorio.test / profe1234");
  console.log("  Paciente:     paciente@consultorio.test / paciente1234");
  void admin;
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
