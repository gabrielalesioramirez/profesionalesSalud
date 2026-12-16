# Template de sitio para consultorios

Molde reutilizable para consultorios de kinesiología, psicología, estética y terapias: sitio público, reserva de turnos con cupos, área de pacientes y panel de gestión.

## Stack

| Capa | Elección | Por qué |
|---|---|---|
| Framework | **Next.js 16** (App Router, Server Actions) + React 19 | Un solo proyecto para el sitio, la API y el panel; se despliega fácil (Vercel, Railway, VPS) |
| Lenguaje | **TypeScript** estricto + **zod** | Tipado de punta a punta y validación en el servidor |
| Base de datos | **Prisma 7** + **PostgreSQL 16**, con migraciones | El mismo motor en desarrollo (Docker) y en producción |
| Auth | **Auth.js v5** (Google OAuth + email/contraseña, sesión JWT) | Dos roles: `PATIENT` y `ADMIN`; verificación de email y recuperación de contraseña |
| Estilos | **Tailwind CSS 4** con paleta en variables CSS | Se cambia la marca desde un solo archivo |
| Emails y WhatsApp | **nodemailer** (cualquier SMTP) y WhatsApp Cloud API | Confirmaciones, recordatorios y lista de espera, sin atarse a un proveedor |
| Fotos | Disco o **S3 / Cloudflare R2** | Se elige con variables de entorno |
| Seguridad | **Cloudflare Turnstile** (captcha) y **Sentry** (errores), opcionales | Se activan al cargar sus claves |
| Calidad | **ESLint** + **Prettier**, **Vitest** y **Playwright**, con CI en GitHub Actions | Los tests usan bases propias en el mismo Postgres |

## Estructura

```
src/
  config/clinic.ts        ← ÚNICO archivo a editar por consultorio (nombre, contacto, paleta, políticas, textos legales, FAQ)
  auth.ts                 ← Auth.js: Google + credenciales, rol en la sesión
  lib/
    availability.ts       ← motor de disponibilidad y cupos
    booking.ts            ← creación transaccional de turnos (con reintentos) y política de cancelación
    env.ts                ← variables de entorno validadas; único lugar que lee process.env
    time.ts               ← fechas en la zona horaria del consultorio
    ics.ts                ← .ics y enlace a Google Calendar
    notifications.ts      ← emails de turnos y recordatorios 24 h antes
    messaging.ts          ← canales de envío: SMTP y WhatsApp Cloud API
    email-template.ts     ← diseño común de los emails (colores de clinicConfig)
    uploads.ts            ← subida y borrado de imágenes (S3/R2 o /public/uploads)
    log.ts                ← logError: consola y, si está configurado, Sentry
    audit.ts              ← registro de auditoría
    consent.ts            ← consentimiento: versión vigente y cómo se registra
    privacy.ts            ← descarga y anonimización de los datos de un paciente
    password.ts           ← hasheo de contraseñas (bcrypt, costo 12)
    tokens.ts             ← tokens de un solo uso (verificar email, restablecer contraseña)
    account-emails.ts     ← emails de verificación y de recuperación
    session.ts            ← usuario actual y versión de sesión
    rate-limit.ts         ← límites de intentos (contadores en la base)
    captcha.ts            ← validación de Cloudflare Turnstile
  instrumentation.ts      ← valida el entorno al arrancar el servidor e inicia Sentry
  generated/prisma/       ← cliente de Prisma: se genera al instalar, no se edita ni se sube
  actions/                ← Server Actions (reserva, perfil, auth, ABM del panel)
  app/
    (site)/               ← sitio público: /, /reservar, /ingresar, /registro, /mis-turnos, /mi-cuenta,
                            /verificar, /olvide-mi-contrasena, /restablecer, /privacidad, /terminos
    admin/                ← panel: agenda, turnos, servicios, profesionales, horarios, coberturas, galería, lista de espera, auditoría
    api/                  ← Auth.js, descarga de .ics y de los datos del paciente, crons (recordatorios y limpieza) y health check
  components/             ← ui/, site/, booking/, admin/, auth/
prisma/
  schema.prisma           ← esquema de datos
  migrations/             ← migraciones SQL (se suben al repositorio)
  seed.ts                 ← consultorio de ejemplo
prisma.config.ts          ← configuración de Prisma: conexión, migraciones y seed
scripts/                  ← tareas de mantenimiento (fotos sin usar)
tests/                    ← tests de Vitest
e2e/                      ← pruebas de punta a punta con Playwright
.github/workflows/ci.yml  ← CI: chequeos, tests, build y Playwright
docker-compose.yml        ← Postgres 16 para desarrollo
vercel.json               ← crons de recordatorios y limpieza en Vercel
```

## Roles

- **Paciente (`PATIENT`)**: reserva, reprograma y cancela sus turnos; edita su perfil, descarga sus datos y puede eliminar su cuenta.
- **Administración (`ADMIN`)**: una única cuenta de gestión del consultorio. Hace ABM de servicios, profesionales, horarios, coberturas y galería; ve la agenda separada por calendario de cada profesional y configura el límite de pacientes del local. **No puede reservar turnos.**
- Desde *Profesionales y horarios* se carga el listado de profesionales. A cada uno se le puede dar acceso a la cuenta de administración con un email y una contraseña propios; todos los accesos tienen los mismos permisos. Al quitar el email, la cuenta vuelve a ser de paciente. Siempre queda al menos una cuenta admin.

## Cuentas y seguridad

- **Verificación de email**: al registrarse con email y contraseña se envía un enlace (`/verificar?token=…`) que vence a las 24 h y sirve una sola vez. Sin confirmar, el paciente puede entrar pero no reservar ni reprogramar: ve un aviso con el botón *Reenviar email* (como máximo uno por minuto). Las cuentas de Google y las creadas desde el panel quedan verificadas.
- **Recuperar contraseña**: `/olvide-mi-contrasena` envía un enlace a `/restablecer?token=…` que vence en 1 hora y sirve una sola vez. La respuesta es siempre la misma, exista o no la cuenta. Restablecerla también confirma el email.
- **Tokens**: en la base se guarda solo el hash SHA-256 (tabla `VerificationToken`); pedir uno nuevo anula los anteriores del mismo tipo.
- **Sesiones**: cada usuario tiene `sessionVersion`, que viaja en el JWT. Al cambiar la contraseña o el rol se incrementa y todas las sesiones abiertas de esa cuenta quedan cerradas.
- **Acceso al panel con un email existente**: si la cuenta tiene turnos activos como paciente, no se promueve. Si su email no está verificado (cualquiera pudo registrarla antes que el profesional), hay que cargar una contraseña nueva: la anterior se descarta y se cierran sus sesiones.
- **Google con un email registrado sin verificar**: al entrar con Google se descarta la contraseña que tenía esa cuenta (nadie había probado ser dueño del email) y se cierran sus sesiones.
- **Rate limit** (`src/lib/rate-limit.ts`): ventana fija con contadores en la tabla `RateLimit`, así que cuenta bien aunque haya varias instancias. La clave (IP y, a veces, email o id) se guarda como HMAC-SHA256 con `RATE_LIMIT_SECRET` o, si está vacía, con un secreto derivado de `AUTH_SECRET`: en la base no quedan IPs ni emails. Cambiar ese secreto reinicia los contadores. Límites: login 5 cada 15 min por IP + email, registro 3/h por IP, recuperar contraseña 5/h por IP, reenviar verificación 5/h, lista de espera 5/h por IP, reservas 20/h por paciente y eliminar la cuenta 5 cada 15 min. La IP sale de `x-forwarded-for`: solo es confiable detrás de un proxy que lo reescriba (Vercel, Nginx, Cloudflare).
- **Captcha** (Cloudflare Turnstile): en registro, recuperar contraseña y lista de espera sin cuenta. Se activa al cargar `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY` y se valida en el servidor; si Cloudflare no responde, se rechaza.
- Las contraseñas se guardan con bcrypt (costo 12). Los emails salen por el SMTP configurado (ver *Avisos automáticos*); sin SMTP, el enlace se imprime en la consola.

## Legal y privacidad

Pensado para la Ley 25.326 de Protección de Datos Personales. El código resuelve la parte técnica; los textos son una base que **tiene que revisar un abogado**.

- **Textos**: `/privacidad` y `/terminos` salen de `clinicConfig.legal`. Lo que requiere una decisión legal está marcado con `TODO legal`: los que van entre corchetes se ven en el sitio hasta completarlos, y los comentarios explican el resto. Para encontrarlos: `git grep "TODO legal" src`.
- **Consentimiento**: la casilla es obligatoria al registrarse y al anotarse en la lista de espera, nunca viene marcada y se valida en el servidor. Se guardan `consentAt` y `consentVersion`.
- **Google y cuentas anteriores**: no pasan por el formulario de registro, así que se les pide el consentimiento en *Mis turnos* y antes de confirmar una reserva. Sin aceptarlo pueden ver y cancelar sus turnos, pero no reservar ni reprogramar.
- **Cambiar los textos**: actualizá también `clinicConfig.legal.version`. Todos los pacientes van a tener que aceptar la versión nueva antes de su próxima reserva. Git conserva las versiones anteriores.
- **Descargar mis datos** (*Mi cuenta*): un JSON con la cuenta, los turnos, los pedidos de lista de espera y la actividad registrada. No incluye contraseñas ni datos de otras personas.
- **Eliminar mi cuenta** (*Mi cuenta*): pide la contraseña, o el email si entra con Google, y no se puede deshacer.
  - Borra nombre, email, teléfono, foto, cobertura, número de afiliado, notas, comentarios y cobertura de cada turno, pedidos de lista de espera y enlaces pendientes, y cierra las sesiones.
  - Cancela los turnos próximos y ofrece esos lugares a la lista de espera.
  - Conserva los turnos con fecha, servicio, profesional y estado, a nombre de “Cuenta eliminada”.
  - No alcanza a las copias de seguridad, a los emails y WhatsApp ya enviados ni a la historia clínica que el consultorio lleve aparte.
- **Cuentas de administración**: no tienen esa opción; se gestionan desde el panel.

### Retención de datos

Un cron llama una vez por día a `GET /api/cron/limpieza`, con el mismo `CRON_SECRET` que los recordatorios, y borra:

| Dato | Se borra |
|---|---|
| Contadores del rate limit (`RateLimit`) | Al vencer su ventana (1 hora como máximo). Además, si la misma clave vuelve antes de la limpieza, se borra en ese momento |
| Auditoría (`AuditLog`) | A los `AUDIT_RETENTION_DAYS` días: 730 por defecto, y `0` la conserva siempre |
| Enlaces de verificación y de contraseña (`VerificationToken`) | 7 días después de vencer o de usarse |
| Pedidos de lista de espera sin confirmar | A los 7 días de anotarse |

- Los turnos y las cuentas no se borran solos. Los pedidos de lista de espera confirmados, tampoco.
- Borra en lotes de 1000, durante 45 segundos como máximo. Responde `{ rateLimits, tokens, waitlist, auditLogs, finished }`: con `finished: false` quedó algo pendiente, que sigue en la corrida siguiente.
- Si cambiás un plazo, actualizá también `/privacidad` (`clinicConfig.legal`) y su versión.
- **Vercel**: ya está en `vercel.json`, todos los días a las 6:30 UTC (3:30 de Argentina).
- **Railway**: otro servicio igual al de los recordatorios (ver *Recordatorio 24 h antes*), con *Cron Schedule* `30 6 * * *` y la ruta `/api/cron/limpieza`.
- **VPS**: otra línea en `crontab -e`, con el mismo archivo del encabezado. La hora es la del servidor:
  ```bash
  30 3 * * * curl -fsS -H @$HOME/.cron-recordatorios https://tudominio.com/api/cron/limpieza
  ```
- **Lista de espera sin cuenta**: quien la usó tiene que pedir el acceso o la baja por email. El pedido se elimina desde *Panel → Lista de espera*.

Si agregás un campo con datos personales, sumalo a `exportUserData` y `anonymizeUser` (`src/lib/privacy.ts`).

## Esquema de datos

- **User**: pacientes, profesionales y admins (rol, teléfono, cobertura, nº de afiliado, notas, `emailVerified`, `sessionVersion`, `consentAt`, `consentVersion`). `deletedAt` marca una cuenta eliminada por su titular, ya anonimizada.
- **VerificationToken**: tokens de un solo uso (`VERIFY_EMAIL`, `RESET_PASSWORD`), guardados como hash, con vencimiento y fecha de uso.
- **Professional**: perfil público (título, matrícula, especialidad, bio, foto) y cuenta de acceso opcional (`userId`). `deletedAt` marca el borrado lógico.
- **Service**: nombre, categoría, duración, **capacity** (pacientes por turno), modalidad, precio orientativo, activo.
- **ProfessionalService**: qué servicios atiende cada profesional.
- **AvailabilityRule**: franja semanal (día, desde, hasta, intervalo entre inicios de turno).
- **TimeOff**: bloqueos puntuales (vacaciones, licencias, feriados, pausas).
- **Appointment**: paciente + profesional + servicio + inicio/fin; estado `PENDING | CONFIRMED | COMPLETED | CANCELLED | NO_SHOW`; `reminderSentAt` guarda cuándo se envió el recordatorio.
- **Insurance**: obras sociales, prepagas y particular, con condiciones.
- **GalleryImage**: fotos del espacio y del equipo.
- **WaitlistEntry**: pedidos de aviso cuando se libera un lugar (`PENDING_CONFIRMATION | OPEN | NOTIFIED | CLOSED`), con el consentimiento de quien se anotó.
- **RateLimit**: contadores del rate limit (HMAC de la clave, cantidad, fin de la ventana).
- **AuditLog**: registro de auditoría (`actorId`, `action`, `entity`, `entityId`, `data`, `createdAt`). Sin claves foráneas, para que sobreviva a lo que se borra.
- **ClinicSettings**: configuración editable desde el panel; `maxConcurrentPatients` es la cantidad de pacientes que puede haber en el local al mismo tiempo (0 = sin límite).

Los roles, estados, modalidades y categorías son `enum` de Prisma: la base rechaza cualquier otro valor. Las etiquetas en español están en `src/lib/constants.ts`.

### Borrado e historial

- Los turnos son historia clínica: la base impide (`onDelete: Restrict`) borrar un paciente, un profesional o un servicio que tenga turnos.
- **Profesionales**: *Eliminar* borra del todo a quien nunca tuvo turnos. Si tiene historial, es un borrado lógico: sale del sitio y del panel, pierde el acceso y sus horarios, y sus turnos pasados se conservan con su nombre. Con turnos próximos no se puede eliminar.
- **Servicios**: con turnos no se eliminan, se desactivan.
- **Pacientes**: el panel no tiene opción para borrarlos. Cada uno puede eliminar su cuenta: se anonimiza y sus turnos quedan (ver *Legal y privacidad*).

### Auditoría

`/admin/auditoria` muestra, en solo lectura, quién y cuándo:

- cambió el estado de un turno (también si lo canceló el paciente) o de un pedido de lista de espera;
- reprogramó un turno;
- dio o quitó acceso al panel, o cambió la contraseña de un acceso desde ahí;
- eliminó su propia cuenta de paciente;
- eliminó un profesional, servicio, cobertura, imagen, franja horaria, bloqueo o pedido de lista de espera.

Cada registro se guarda en la misma transacción que el cambio, y en `data` no van nombres, contacto ni notas de pacientes. Se borra a los `AUDIT_RETENTION_DAYS` días (ver *Retención de datos*).

## Reglas de disponibilidad y cupos

Para un profesional P, un servicio S y un día D (en hora local del consultorio):

1. Se generan inicios de turno cada `slotMinutes` dentro de cada franja de P para ese día; el turno dura `S.durationMin` y debe terminar dentro de la franja.
2. Se descartan horarios antes de *ahora + `minLeadHours`* o más allá de `windowDays`.
3. Se descartan los que se superponen con un bloqueo de P.
4. **Cupos:** los turnos activos de P con el mismo servicio y el mismo inicio comparten el bloque. Cupos libres = `S.capacity − ocupados`.
5. Cualquier otro turno activo de P que se superponga (otro servicio u otro horario) bloquea el horario.
6. **Límite del local:** se calcula el pico de pacientes presentes en el consultorio durante el turno, sumando todos los profesionales. Cupos libres = mín(cupo del servicio, límite − pico). Si llega a 0, el horario deja de ofrecerse y el paciente puede anotarse en la lista de espera. Se configura en *Panel → Configuración*.
7. Al confirmar se repite el cálculo dentro de una transacción serializable, así no se venden más cupos de los que hay. Si choca con otra reserva simultánea se reintenta hasta 3 veces; si no alcanza, se le pide al paciente que pruebe de nuevo. El paciente tampoco puede tener dos turnos superpuestos.
8. **Reabrir** desde el panel un turno que todavía no pasó repite esa misma revisión. El consultorio puede saltear `minLeadHours` y `windowDays`, pero no el cupo, los bloqueos, el límite del local ni la superposición. Si el horario ya no tiene lugar, el turno cancelado se puede reprogramar desde su ficha. En un turno que ya pasó solo se corrige el registro (*Asistió*, *Ausente*, *Confirmado*), y uno cancelado no se reabre.

Política: el paciente cancela o reprograma online hasta `cancellationHours` antes.

## Lista de espera

1. Si no encuentra horario, el paciente se anota (con o sin cuenta) desde el paso “Día y horario” de `/reservar`: servicio, profesional o cualquiera, fecha preferida y comentarios. Si el email no es el de una cuenta verificada, el pedido queda **Sin confirmar** (`PENDING_CONFIRMATION`) y le llega un email con un enlace a `/lista-espera/confirmar`; hasta que lo abre no recibe avisos. Hay un máximo de 3 pedidos abiertos por email.
2. Cuando se cancela o reprograma un turno (desde *Mis turnos* o desde el panel), el sistema verifica que el horario siga libre, tanto el cupo del servicio como el límite del local, y busca los pedidos activos del mismo servicio, de ese profesional o de “cualquiera”, sin fecha o con ese mismo día. Primero van los que pidieron ese día y después los más antiguos.
3. Avisa automáticamente por **email** y **WhatsApp** a hasta 3 personas por lugar libre, con un enlace directo a ese horario. El lugar es para quien confirme primero; si otro llegó antes, el paciente ve que sigue en la lista. Nunca se avisa dos veces el mismo horario a la misma persona.
4. Al reservar ese servicio, los pedidos del paciente se cierran solos y queda registrado qué aviso aprovechó.
5. En el panel: contador en el menú, alerta en la agenda cuando hay lugares liberados que nadie tomó, historial de avisos por horario con el estado de cada canal y botón **Ofrecer próximo turno** para enviar un aviso manual con el siguiente horario libre que no se le haya ofrecido.

Los avisos se envían después de responder al usuario (`after` de Next.js), así que una cancelación no se demora aunque el SMTP sea lento. La lógica está en `src/lib/waitlist.ts` y los canales en `src/lib/messaging.ts`.

## Avisos de turnos

El paciente recibe un email, con los colores de `clinicConfig`, en estos casos:

| Cuándo | Adjunta `.ics` |
|---|---|
| Reserva un turno (o queda pendiente, si `autoConfirm` es `false`) | Sí |
| Se reprograma, desde *Mis turnos* o desde el panel | Sí |
| Se cancela: el texto cambia si lo canceló el paciente o el consultorio | No |
| El consultorio lo marca *Confirmado* | No |
| El consultorio lo marca *Asistió*, solo si `notifications.attendance` es `"thanks"` | No |

**Asistencia**: por defecto, marcar *Asistió* o *Ausente* no le manda nada al paciente. Se cambia en `src/config/clinic.ts` con `notifications.attendance`:

- `"none"` (por defecto): ningún email.
- `"thanks"`: un agradecimiento la primera vez que se marca *Asistió*. Las ausencias y las correcciones (por ejemplo, de *Ausente* a *Asistió*) nunca se avisan.

Los turnos que ya pasaron no generan avisos de cancelación ni de confirmación. Los emails salen después de responder (`after`), y si uno falla se registra en la consola sin afectar el turno. Los textos están en `src/lib/notifications.ts`.

### Recordatorio 24 h antes

Un cron llama cada hora a `GET /api/cron/recordatorios` con el encabezado `Authorization: Bearer CRON_SECRET`. La ruta manda email y WhatsApp a los turnos **confirmados** que empiezan en las próximas 24 h, y los marca en `reminderSentAt` para no repetir. Si fallan los dos canales, reintenta en la corrida siguiente. Quien reservó con menos de 24 h de anticipación no lo recibe, porque acaba de recibir la confirmación. Responde `{ sent, failed, skipped }`.

- **Vercel**: `vercel.json` ya tiene el cron. Cargá `CRON_SECRET` en las variables del proyecto y Vercel lo manda solo. **El plan Hobby solo permite crons diarios y con este el deploy falla**: hace falta el plan Pro, o sacar ese cron de `vercel.json` y llamar a la ruta desde uno externo.
- **Railway**: creá un servicio aparte con *Cron Schedule* `0 * * * *`, las variables `APP_URL` y `CRON_SECRET`, la imagen `curlimages/curl` y este comando:
  ```bash
  sh -c 'curl -fsS -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/cron/recordatorios"'
  ```
- **VPS**: con `crontab -e`. Guardá el encabezado en un archivo que solo lea tu usuario (`chmod 600`), así el secreto no queda a la vista en la lista de procesos:
  ```bash
  # ~/.cron-recordatorios contiene una línea: Authorization: Bearer EL_SECRETO
  0 * * * * curl -fsS -H @$HOME/.cron-recordatorios https://tudominio.com/api/cron/recordatorios
  ```

## Puesta en marcha local

Requisitos: Node 22.12 o superior y [Docker Desktop](https://www.docker.com/products/docker-desktop/) (o un Postgres 16 propio: en ese caso, poné su URL en `DATABASE_URL` y salteá `docker compose`).

```powershell
npm install
```

```powershell
Copy-Item .env.example .env
```

```powershell
npx auth secret
```

(si `npx auth secret` lo escribe en `.env.local`, también sirve; o pegá en `AUTH_SECRET` una cadena aleatoria de 32 caracteres o más)

```powershell
docker compose up -d --wait
```

```powershell
npm run db:deploy
```

```powershell
npm run db:seed
```

```powershell
npm run dev
```

Abrí http://localhost:3000.

> Con npm 11 puede aparecer un aviso de *install scripts*. Este proyecto ya incluye la autorización para `prisma`, `@prisma/engines` y `esbuild` en `package.json`.

### Usuarios de prueba (seed)

| Rol | Email | Contraseña |
|---|---|---|
| Admin (recepción) | admin@consultorio.test | admin1234 |
| Admin (profesional Martina Ferreyra) | martina@consultorio.test | profe1234 |
| Admin (profesional Carolina Ibáñez) | carolina@consultorio.test | profe1234 |
| Paciente (Lucía Benítez) | paciente@consultorio.test | paciente1234 |

Todas tienen el email verificado. `npm run db:reset` borra todo y vuelve a cargar los datos de ejemplo (los turnos se generan relativos a la fecha actual).

### Cambiar el esquema

Editá `prisma/schema.prisma` y ejecutá `npm run db:migrate -- --name descripcion_del_cambio`: genera la migración en `prisma/migrations/`, la aplica en tu base y actualiza el cliente. Frená antes `npm run dev` y volvé a iniciarlo al terminar. Subila al repositorio junto con el cambio. No edites una migración que ya se aplicó en producción.

| Script | Qué hace |
|---|---|
| `npm run db:migrate` | Crea y aplica migraciones en desarrollo |
| `npm run db:deploy` | Aplica las migraciones pendientes (producción, o la primera vez en local) |
| `npm run db:reset` | **Borra toda la base**, la recrea y carga los datos de ejemplo. Solo para desarrollo |
| `npm run db:seed` | Reemplaza los datos por los de ejemplo. Solo para desarrollo |
| `npm run db:studio` | Abre Prisma Studio para ver y editar la base |
| `npm run uploads:huerfanos` | Lista las fotos que ninguna fila usa; con `-- --borrar` las elimina (ver *Fotos*) |

### Chequeos

Los tests necesitan Postgres corriendo. Crean y usan la base `consultorio_test` (se puede cambiar con `TEST_DATABASE_URL`) y la vacían en cada corrida: nunca tocan la de `DATABASE_URL`.

```bash
npm run typecheck
npm run lint
npm run format        # aplica Prettier (format:check solo revisa)
npm test
```

#### Pruebas de punta a punta

Playwright recorre registro → verificación → reserva → cancelación → eliminación de la cuenta, y el cambio de estado de un turno desde el panel. Levanta el build de producción en el puerto 3100 con la base `consultorio_e2e` (se cambia con `E2E_DATABASE_URL`), que **se vacía en cada corrida**, y recibe los emails en un servidor local. No usa los servicios externos de tu `.env`.

```bash
npx playwright install chromium   # solo la primera vez
npm run build                     # con `npm run dev` detenido
npm run test:e2e
```

Para usar el Edge o el Chrome ya instalado en vez de descargar Chromium, definí `PLAYWRIGHT_CHANNEL=msedge` o `chrome`.

#### CI

`.github/workflows/ci.yml` corre en cada push y pull request: migraciones, typecheck, lint, formato, Vitest y build, y Playwright en un job aparte. No necesita secretos.

Dependabot (`.github/dependabot.yml`) propone actualizaciones una vez por semana: las menores y de parche juntas, y las mayores de a una.

`package.json` fuerza dos versiones con `overrides`, porque los paquetes que las usan todavía piden otras con vulnerabilidades. Sacalos cuando se actualicen:

- **`nodemailer`** en `next-auth` y `@auth/core`: admiten hasta la 8, solo para el login por email, que este sitio no usa.
- **`effect`** en `@prisma/config`: Prisma 7.10 pide la 3.20, vulnerable hasta la 3.22.0. Solo la usan los comandos de Prisma.

## Variables de entorno

Se validan al arrancar (`src/lib/env.ts`): si falta una obligatoria o tiene un formato inválido, el servidor no arranca y el error dice cuál es. Una variable vacía cuenta como ausente.

| Variable | Descripción |
|---|---|
| `DATABASE_URL` | URL de Postgres (obligatoria). En local, la de `docker-compose.yml`, con `127.0.0.1`: en Windows, `localhost` demora cada conexión unos 2 s y puede hacer fallar reservas simultáneas. Para la conexión de una base remota, ver *Conexión a Postgres* |
| `AUTH_SECRET` | Secreto para firmar las sesiones (obligatorio, mínimo 32 caracteres) |
| `AUTH_TRUST_HOST` | `true` detrás de un proxy o en local |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Credenciales de Google OAuth. Si están vacías, el botón de Google no aparece |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Captcha de Cloudflare Turnstile (opcional). Se crean gratis en el panel de Cloudflare → Turnstile |
| `RATE_LIMIT_SECRET` | Secreto para las claves del rate limit (opcional, mínimo 32 caracteres). Vacía, se deriva de `AUTH_SECRET` |
| `AUDIT_RETENTION_DAYS` | Días que se conserva la auditoría (por defecto 730; `0` = siempre) |
| `S3_*` | Fotos en S3 o R2 (opcional, ver *Fotos*) |
| `SENTRY_DSN` | Errores en Sentry (opcional, ver *Monitoreo*) |

### Conexión a Postgres

Prisma 7 se conecta con el driver `pg` (`src/lib/db.ts`), que lee la URL distinto que Prisma 6:

- **Certificado**: con `sslmode=require` ahora se verifica el certificado del servidor. Si el proveedor usa uno propio, descargá su certificado raíz y agregá `sslrootcert=/ruta/al/certificado.crt` a la URL. Como último recurso, `uselibpqcompat=true&sslmode=require` cifra sin verificar.
- **Cantidad de conexiones**: 10 por instancia. `connection_limit` y `pool_timeout` en la URL ya no tienen efecto: se cambia con `max` en `src/lib/db.ts`. En Vercel, usá la URL con *pooling* del proveedor.
- **Tiempo de espera**: si la base no responde en 5 segundos, el pedido falla.

### Fotos (disco, S3 o Cloudflare R2)

Sin las variables `S3_*`, las fotos se guardan en `public/uploads`: el hosting necesita un disco persistente. Con ellas van al bucket, y hacen falta las cuatro primeras (si falta alguna, el servidor no arranca).

| Variable | Descripción |
|---|---|
| `S3_BUCKET` | Nombre del bucket |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Clave limitada a ese bucket, con permiso para subir, borrar y listar objetos (en AWS: `s3:PutObject`, `s3:DeleteObject` y `s3:ListBucket`) |
| `S3_PUBLIC_URL` | Dominio público desde donde se ven las fotos. **Tiene que estar también al compilar** |
| `S3_ENDPOINT` | R2: `https://<cuenta>.r2.cloudflarestorage.com`. AWS S3: vacía |
| `S3_REGION` | R2: `auto` (valor por defecto). AWS S3: la región del bucket |

El bucket tiene que permitir la lectura pública de `uploads/`. Las fotos que ya estaban en `public/uploads` no se migran solas.

Al eliminar una imagen de la galería, cambiar o quitar la foto de un profesional, o eliminarlo, también se borra el archivo, después de responder. No se borra si otra fila usa la misma foto, y las URLs externas no se tocan. Si el borrado falla, queda registrado en los errores.

Para encontrar los archivos que ninguna fila usa:

```powershell
npm run uploads:huerfanos
```

Solo los lista. Para eliminarlos, agregá `-- --borrar`: **no se puede deshacer**. Antes, mirá que la base y el bucket que muestra sean los correctos: con otra base, todas las fotos parecerían sin usar. Revisa el disco y, si está configurado, el bucket. Omite lo subido en la última hora.

El formato se verifica por el contenido del archivo (JPG, PNG, WebP o AVIF), no por lo que declara el navegador.

### Monitoreo

- **`GET /api/health`**: 200 si el sitio responde y llega a la base; 503 si no. Sirve para el health check del hosting o un monitor de uptime.
- **Sentry**: con `SENTRY_DSN` se envían los errores del servidor (los no manejados y los de `logError`). Por ser datos de salud, no se mandan el pedido HTTP, el usuario, las variables ni los datos de las consultas, y se ocultan emails y teléfonos de los mensajes. Los errores del navegador no se registran.

### Headers de seguridad

Están en `next.config.ts`. La CSP permite Turnstile, el mapa de `clinicConfig` y el ingreso con Google. Si agregás un script, un iframe o una API externa (por ejemplo, analytics), sumá su dominio ahí o el navegador lo va a bloquear. HSTS se envía solo en producción: una vez publicado, el dominio queda obligado a usar HTTPS durante un año.

### Avisos automáticos (email y WhatsApp)

Cada canal se activa al completar sus variables. Sin configurar, los avisos igual se registran en el panel y el texto completo, con el enlace, se imprime en la consola de `npm run dev`. Sirve para probar.

| Variable | Descripción |
|---|---|
| `APP_URL` | Obligatoria en producción. URL pública del sitio, usada en los enlaces de los avisos y de los emails de verificación y recuperación |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Servidor SMTP. El puerto 465 usa TLS directo; el 587, STARTTLS |
| `EMAIL_FROM` | Remitente, por ejemplo `Espacio Raíz <turnos@tudominio.com>` |
| `WHATSAPP_TOKEN` | Token de acceso de la app de Meta (idealmente de un usuario del sistema) |
| `WHATSAPP_PHONE_NUMBER_ID` | ID del número emisor (WhatsApp Manager → API Setup) |
| `WHATSAPP_TEMPLATE` | Plantilla aprobada para la lista de espera |
| `WHATSAPP_REMINDER_TEMPLATE` | Plantilla aprobada para el recordatorio 24 h antes |
| `CRON_SECRET` | Secreto de los crons de recordatorios y limpieza (mínimo 16 caracteres). Sin él, no corre ninguno |
| `WHATSAPP_TEMPLATE_LANG` | Idioma de la plantilla (por defecto `es_AR`) |
| `WHATSAPP_API_VERSION` | Versión de Graph API (por defecto `v26.0`) |

**Email con Gmail:** `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, tu cuenta en `SMTP_USER` y una [contraseña de aplicación](https://myaccount.google.com/apppasswords) en `SMTP_PASS`. Para volúmenes mayores conviene un proveedor transaccional (Brevo, Mailgun, Resend, Amazon SES), que también funcionan por SMTP.

**WhatsApp:** WhatsApp solo permite escribirle primero a alguien con una *plantilla* aprobada por Meta.

1. Creá una app en [developers.facebook.com](https://developers.facebook.com/) con el producto WhatsApp y registrá el número del consultorio.
2. En WhatsApp Manager → Plantillas, creá una plantilla de categoría *Utilidad*, idioma Español (ARG), con este cuerpo (las 4 variables en ese orden):
   ```
   Hola {{1}}, se liberó un lugar para {{2}} el {{3}}. Si te sirve, reservalo acá: {{4}}. Es para quien confirme primero.
   ```
3. Creá otra para el recordatorio, también con 4 variables:
   ```
   Hola {{1}}, te recordamos tu turno de {{2}} el {{3}}. Podés ver el detalle acá: {{4}}. ¡Te esperamos!
   ```
4. Cuando estén aprobadas, completá `WHATSAPP_TEMPLATE` y `WHATSAPP_REMINDER_TEMPLATE` con sus nombres, y cargá el token y el ID del número.

Los teléfonos se normalizan al formato argentino de celular (`549` + área + número). Para otro país, ajustá `toWhatsAppNumber` en `src/lib/messaging.ts`.

### Configurar Google OAuth

1. En [Google Cloud Console](https://console.cloud.google.com/), creá un proyecto y abrí **APIs y servicios → Pantalla de consentimiento OAuth** (tipo *Externo*; completá nombre y email).
2. **Credenciales → Crear credenciales → ID de cliente de OAuth → Aplicación web**.
3. **Orígenes autorizados:** `http://localhost:3000` (y tu dominio en producción).
4. **URI de redirección autorizados:** `http://localhost:3000/api/auth/callback/google` (y `https://tudominio.com/api/auth/callback/google`).
5. Copiá el *Client ID* y el *Client secret* en `AUTH_GOOGLE_ID` y `AUTH_GOOGLE_SECRET`, y reiniciá `npm run dev`.

Quien entra con Google queda como paciente; si el email ya existía, se vincula a esa cuenta (un admin que entra con Google sigue siendo admin). Para dar acceso a un profesional, cargá su email en *Panel → Profesionales y horarios → editar → Acceso a la cuenta de administración*.

## Adaptar a otro consultorio

1. Editá `src/config/clinic.ts`: nombre, contacto, mapa, paleta (`theme`), política de cancelación, textos legales (`legal`), FAQ y textos del inicio.
2. Cargá servicios, profesionales, horarios, coberturas y fotos desde `/admin`, o adaptá `prisma/seed.ts`.

## Producción

### Publicar una versión

En cada publicación, en este orden:

1. Copia de la base, si la versión trae migraciones.
2. `npm ci`
3. `npm run build` (no necesita los secretos, pero sí `S3_PUBLIC_URL` si usás un bucket)
4. `npm run db:deploy` (aplica las migraciones pendientes con `prisma migrate deploy`)
5. `npm start`

Según el hosting:

- **Vercel**: el comando de build es `npm run db:deploy && npm run build`. Necesita un Postgres externo (Neon, Supabase, Railway), fotos en S3 o R2 y, por el cron de cada hora, el plan Pro (ver *Recordatorio 24 h antes*).
- **Railway**: un servicio para el sitio, uno de Postgres y uno para cada cron (recordatorios y limpieza). Poné `npm run db:deploy` como *Pre-deploy command* y `/api/health` como *Healthcheck path*. Sin S3 hace falta un volumen en `public/uploads`.
- **VPS**: Node 22.12 o superior, Postgres 16 y un proxy con HTTPS (Nginx o Caddy) que reescriba `x-forwarded-for`; definí `AUTH_TRUST_HOST=true`.

### Checklist de puesta en producción

**Legal**

- [ ] Un abogado revisó `/privacidad` y `/terminos`, y no queda ningún `TODO legal` (`git grep "TODO legal" src`).
- [ ] El responsable y la base de datos están inscriptos en el **Registro Nacional de Bases de Datos Personales de la AAIP**. Se hace en línea por Trámites a Distancia (TAD): primero el [responsable](https://www.argentina.gob.ar/servicio/inscribir-un-responsable-de-bases-de-datos-personales-privadas) y después la base. Más información en [trámites de la AAIP](https://www.argentina.gob.ar/aaip/datospersonales/tramites). El número va en la política de privacidad.
- [ ] Está definido si los turnos del sitio forman parte de la historia clínica, que la [Ley 26.529](https://www.argentina.gob.ar/normativa/nacional/160432/texto) (art. 18) obliga a guardar al menos 10 años. En ese caso, *Eliminar mi cuenta* no debería anonimizarlos antes.
- [ ] Hay una persona a cargo de responder los pedidos de acceso, corrección y baja que lleguen por email.

**Base de datos**

- [ ] **Backups automáticos de Postgres**, como mínimo diarios, cifrados y guardados fuera del servidor de la base. Los proveedores administrados suelen incluirlos según el plan; en un VPS, `pg_dump -Fc` con cron.
- [ ] Se probó restaurar una copia en otra base. Un backup que nunca se restauró no está comprobado.
- [ ] El plazo de retención de las copias coincide con el que dice la política de privacidad. Si restaurás una copia, volvé a eliminar las cuentas que se dieron de baja después de hacerla.
- [ ] La conexión funciona con el certificado del proveedor (ver *Conexión a Postgres*).
- [ ] La base no acepta conexiones públicas o exige TLS, y usa una contraseña propia (no la de `docker-compose.yml`).
- [ ] **No se ejecutaron `db:seed` ni `db:reset`**: borran los datos y crean cuentas con contraseñas públicas.

**Dominio y HTTPS**

- [ ] El dominio propio apunta al hosting y responde por **HTTPS** con certificado de renovación automática; HTTP redirige a HTTPS.
- [ ] `APP_URL` es `https://tudominio.com`, sin barra final.
- [ ] El dominio está cargado en Google OAuth (origen y URI de redirección) y en Turnstile.

**Variables de entorno** (detalle en *Variables de entorno*)

- [ ] Obligatorias: `DATABASE_URL`, `AUTH_SECRET` (nuevo, distinto del de desarrollo) y `APP_URL`.
- [ ] Email: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` y `EMAIL_FROM`. Sin esto nadie que se registre con contraseña puede confirmar su email ni reservar. Configurá SPF y DKIM en el dominio para no caer en spam.
- [ ] Recordatorios y limpieza: `CRON_SECRET` y los dos crons activos.
- [ ] Opcionales: `RATE_LIMIT_SECRET` y `AUDIT_RETENTION_DAYS` (ver *Retención de datos*).
- [ ] Recomendadas: `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY`, `SENTRY_DSN`.
- [ ] Según el caso: `S3_*` (obligatorias si el hosting no tiene disco persistente), `AUTH_GOOGLE_*` y `WHATSAPP_*` con las dos plantillas aprobadas por Meta.

**Primer arranque**

- [ ] Existe la primera cuenta admin. Registrate en el sitio, confirmá el email y promové esa cuenta en la base (por ejemplo con `npm run db:studio`, cambiando `role` a `ADMIN`); después volvé a ingresar. Las demás se crean desde el panel.
- [ ] Servicios, profesionales, horarios, coberturas y límite del local cargados.
- [ ] `/api/health` responde 200 y hay un monitor que lo consulta.
- [ ] Prueba completa con un email real: registro, confirmación, reserva, recordatorio, cancelación, descarga de datos y baja.

### Si venís de una versión anterior

- **Prisma 7**: hace falta Node 22.12 o superior. Corré `npm ci`, que genera el cliente, y revisá `DATABASE_URL` (ver *Conexión a Postgres*).
- **S3/R2**: la clave ahora también necesita permiso para borrar y listar.
- **Bases en SQLite**: los datos no se pasan solos. La migración inicial arranca con una base vacía.
- **Cuentas existentes**: `emailVerified` y el consentimiento arrancan vacíos, así que sus titulares tienen que confirmar el email (*Mis turnos* → *Reenviar email*) y aceptar la política antes de reservar.
