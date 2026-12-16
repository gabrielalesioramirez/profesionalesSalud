# Template de sitio para consultorios

Molde reutilizable para consultorios de kinesiología, psicología, estética y terapias: sitio público, reserva de turnos con cupos, área de pacientes y panel de gestión.

## Stack

| Capa | Elección | Por qué |
|---|---|---|
| Framework | **Next.js 15** (App Router, Server Actions) + React 19 | Un solo proyecto para el sitio, la API y el panel; se despliega fácil (Vercel, Railway, VPS) |
| Lenguaje | **TypeScript** estricto + **zod** | Tipado de punta a punta y validación en el servidor |
| Base de datos | **Prisma 6** + **PostgreSQL 16**, con migraciones | El mismo motor en desarrollo (Docker) y en producción |
| Auth | **Auth.js v5** (Google OAuth + email/contraseña, sesión JWT) | Dos roles: `PATIENT` y `ADMIN`; verificación de email y recuperación de contraseña |
| Estilos | **Tailwind CSS 4** con paleta en variables CSS | Se cambia la marca desde un solo archivo |
| Calidad | **ESLint** + **Prettier**, **Vitest** y **Playwright**, con CI en GitHub Actions | Los tests usan bases propias en el mismo Postgres |

## Estructura

```
src/
  config/clinic.ts        ← ÚNICO archivo a editar por consultorio (nombre, contacto, paleta, políticas, FAQ)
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
    uploads.ts            ← subida de imágenes (S3/R2 o /public/uploads)
    log.ts                ← logError: consola y, si está configurado, Sentry
    audit.ts              ← registro de auditoría
    password.ts           ← hasheo de contraseñas (bcrypt, costo 12)
    tokens.ts             ← tokens de un solo uso (verificar email, restablecer contraseña)
    account-emails.ts     ← emails de verificación y de recuperación
    session.ts            ← usuario actual y versión de sesión
    rate-limit.ts         ← límites de intentos (contadores en la base)
    captcha.ts            ← validación de Cloudflare Turnstile
  instrumentation.ts      ← valida el entorno al arrancar el servidor e inicia Sentry
  actions/                ← Server Actions (reserva, perfil, auth, ABM del panel)
  app/
    (site)/               ← sitio público: /, /reservar, /ingresar, /registro, /mis-turnos, /mi-cuenta,
                            /verificar, /olvide-mi-contrasena, /restablecer
    admin/                ← panel: agenda, turnos, servicios, profesionales, horarios, coberturas, galería, lista de espera, auditoría
    api/                  ← Auth.js, descarga de .ics, cron de recordatorios y health check
  components/             ← ui/, site/, booking/, admin/, auth/
prisma/
  schema.prisma           ← esquema de datos
  migrations/             ← migraciones SQL (se suben al repositorio)
  seed.ts                 ← consultorio de ejemplo
tests/                    ← tests de Vitest
e2e/                      ← pruebas de punta a punta con Playwright
.github/workflows/ci.yml  ← CI: chequeos, tests, build y Playwright
docker-compose.yml        ← Postgres 16 para desarrollo
vercel.json               ← cron de recordatorios en Vercel
```

## Roles

- **Paciente (`PATIENT`)**: reserva, reprograma y cancela sus turnos; edita su perfil.
- **Administración (`ADMIN`)**: una única cuenta de gestión del consultorio. Hace ABM de servicios, profesionales, horarios, coberturas y galería; ve la agenda separada por calendario de cada profesional y configura el límite de pacientes del local. **No puede reservar turnos.**
- Desde *Profesionales y horarios* se carga el listado de profesionales. A cada uno se le puede dar acceso a la cuenta de administración con un email y una contraseña propios; todos los accesos tienen los mismos permisos. Al quitar el email, la cuenta vuelve a ser de paciente. Siempre queda al menos una cuenta admin.

## Cuentas y seguridad

- **Verificación de email**: al registrarse con email y contraseña se envía un enlace (`/verificar?token=…`) que vence a las 24 h y sirve una sola vez. Sin confirmar, el paciente puede entrar pero no reservar ni reprogramar: ve un aviso con el botón *Reenviar email* (como máximo uno por minuto). Las cuentas de Google y las creadas desde el panel quedan verificadas.
- **Recuperar contraseña**: `/olvide-mi-contrasena` envía un enlace a `/restablecer?token=…` que vence en 1 hora y sirve una sola vez. La respuesta es siempre la misma, exista o no la cuenta. Restablecerla también confirma el email.
- **Tokens**: en la base se guarda solo el hash SHA-256 (tabla `VerificationToken`); pedir uno nuevo anula los anteriores del mismo tipo.
- **Sesiones**: cada usuario tiene `sessionVersion`, que viaja en el JWT. Al cambiar la contraseña o el rol se incrementa y todas las sesiones abiertas de esa cuenta quedan cerradas.
- **Acceso al panel con un email existente**: si la cuenta tiene turnos activos como paciente, no se promueve. Si su email no está verificado (cualquiera pudo registrarla antes que el profesional), hay que cargar una contraseña nueva: la anterior se descarta y se cierran sus sesiones.
- **Google con un email registrado sin verificar**: al entrar con Google se descarta la contraseña que tenía esa cuenta (nadie había probado ser dueño del email) y se cierran sus sesiones.
- **Rate limit** (`src/lib/rate-limit.ts`): ventana fija con contadores en la tabla `RateLimit`, así que cuenta bien aunque haya varias instancias. Límites: login 5 cada 15 min por IP + email, registro 3/h por IP, recuperar contraseña 5/h por IP, reenviar verificación 5/h, lista de espera 5/h por IP y reservas 20/h por paciente. La IP sale de `x-forwarded-for`: solo es confiable detrás de un proxy que lo reescriba (Vercel, Nginx, Cloudflare).
- **Captcha** (Cloudflare Turnstile): en registro, recuperar contraseña y lista de espera sin cuenta. Se activa al cargar `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY` y se valida en el servidor; si Cloudflare no responde, se rechaza.
- Las contraseñas se guardan con bcrypt (costo 12). Los emails salen por el SMTP configurado (ver *Avisos automáticos*); sin SMTP, el enlace se imprime en la consola.

## Esquema de datos

- **User**: pacientes, profesionales y admins (rol, teléfono, cobertura, nº de afiliado, notas, `emailVerified`, `sessionVersion`).
- **VerificationToken**: tokens de un solo uso (`VERIFY_EMAIL`, `RESET_PASSWORD`), guardados como hash, con vencimiento y fecha de uso.
- **Professional**: perfil público (título, matrícula, especialidad, bio, foto) y cuenta de acceso opcional (`userId`). `deletedAt` marca el borrado lógico.
- **Service**: nombre, categoría, duración, **capacity** (pacientes por turno), modalidad, precio orientativo, activo.
- **ProfessionalService**: qué servicios atiende cada profesional.
- **AvailabilityRule**: franja semanal (día, desde, hasta, intervalo entre inicios de turno).
- **TimeOff**: bloqueos puntuales (vacaciones, licencias, feriados, pausas).
- **Appointment**: paciente + profesional + servicio + inicio/fin; estado `PENDING | CONFIRMED | COMPLETED | CANCELLED | NO_SHOW`; `reminderSentAt` guarda cuándo se envió el recordatorio.
- **Insurance**: obras sociales, prepagas y particular, con condiciones.
- **GalleryImage**: fotos del espacio y del equipo.
- **WaitlistEntry**: pedidos de aviso cuando se libera un lugar (`PENDING_CONFIRMATION | OPEN | NOTIFIED | CLOSED`).
- **RateLimit**: contadores del rate limit (clave, cantidad, fin de la ventana).
- **AuditLog**: registro de auditoría (`actorId`, `action`, `entity`, `entityId`, `data`, `createdAt`). Sin claves foráneas, para que sobreviva a lo que se borra.
- **ClinicSettings**: configuración editable desde el panel; `maxConcurrentPatients` es la cantidad de pacientes que puede haber en el local al mismo tiempo (0 = sin límite).

Los roles, estados, modalidades y categorías son `enum` de Prisma: la base rechaza cualquier otro valor. Las etiquetas en español están en `src/lib/constants.ts`.

### Borrado e historial

- Los turnos son historia clínica: la base impide (`onDelete: Restrict`) borrar un paciente, un profesional o un servicio que tenga turnos.
- **Profesionales**: *Eliminar* borra del todo a quien nunca tuvo turnos. Si tiene historial, es un borrado lógico: sale del sitio y del panel, pierde el acceso y sus horarios, y sus turnos pasados se conservan con su nombre. Con turnos próximos no se puede eliminar.
- **Servicios**: con turnos no se eliminan, se desactivan.
- **Pacientes**: el panel no tiene opción para borrarlos.

### Auditoría

`/admin/auditoria` muestra, en solo lectura, quién y cuándo:

- cambió el estado de un turno (también si lo canceló el paciente) o de un pedido de lista de espera;
- reprogramó un turno;
- dio o quitó acceso al panel, o cambió la contraseña de un acceso desde ahí;
- eliminó un profesional, servicio, cobertura, imagen, franja horaria, bloqueo o pedido de lista de espera.

Cada registro se guarda en la misma transacción que el cambio, y en `data` no van nombres, contacto ni notas de pacientes. La tabla no se depura sola.

## Reglas de disponibilidad y cupos

Para un profesional P, un servicio S y un día D (en hora local del consultorio):

1. Se generan inicios de turno cada `slotMinutes` dentro de cada franja de P para ese día; el turno dura `S.durationMin` y debe terminar dentro de la franja.
2. Se descartan horarios antes de *ahora + `minLeadHours`* o más allá de `windowDays`.
3. Se descartan los que se superponen con un bloqueo de P.
4. **Cupos:** los turnos activos de P con el mismo servicio y el mismo inicio comparten el bloque. Cupos libres = `S.capacity − ocupados`.
5. Cualquier otro turno activo de P que se superponga (otro servicio u otro horario) bloquea el horario.
6. **Límite del local:** se calcula el pico de pacientes presentes en el consultorio durante el turno, sumando todos los profesionales. Cupos libres = mín(cupo del servicio, límite − pico). Si llega a 0, el horario deja de ofrecerse y el paciente puede anotarse en la lista de espera. Se configura en *Panel → Configuración*.
7. Al confirmar se repite el cálculo dentro de una transacción serializable, así no se venden más cupos de los que hay. Si choca con otra reserva simultánea se reintenta hasta 3 veces; si no alcanza, se le pide al paciente que pruebe de nuevo. El paciente tampoco puede tener dos turnos superpuestos.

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
| El consultorio lo marca *Confirmado*, *Asistió* o *Ausente* | No |

Los turnos que ya pasaron no generan avisos de cancelación ni de confirmación. Los emails salen después de responder (`after`), y si uno falla se registra en la consola sin afectar el turno. Los textos están en `src/lib/notifications.ts`.

### Recordatorio 24 h antes

Un cron llama cada hora a `GET /api/cron/recordatorios` con el encabezado `Authorization: Bearer CRON_SECRET`. La ruta manda email y WhatsApp a los turnos **confirmados** que empiezan en las próximas 24 h, y los marca en `reminderSentAt` para no repetir. Si fallan los dos canales, reintenta en la corrida siguiente. Quien reservó con menos de 24 h de anticipación no lo recibe, porque acaba de recibir la confirmación. Responde `{ sent, failed, skipped }`.

- **Vercel**: `vercel.json` ya tiene el cron. Cargá `CRON_SECRET` en las variables del proyecto y Vercel lo manda solo. **El plan Hobby solo permite crons diarios y con este el deploy falla**: hace falta el plan Pro, o borrar `vercel.json` y llamar a la ruta desde un cron externo.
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

Requisitos: Node 22 o superior y [Docker Desktop](https://www.docker.com/products/docker-desktop/) (o un Postgres 16 propio: en ese caso, poné su URL en `DATABASE_URL` y salteá `docker compose`).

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

> Con npm 11 puede aparecer un aviso de *install scripts*. Este proyecto ya incluye la autorización para `prisma`, `@prisma/client`, `@prisma/engines` y `esbuild` en `package.json`.

### Usuarios de prueba (seed)

| Rol | Email | Contraseña |
|---|---|---|
| Admin (recepción) | admin@consultorio.test | admin1234 |
| Admin (profesional Martina Ferreyra) | martina@consultorio.test | profe1234 |
| Admin (profesional Carolina Ibáñez) | carolina@consultorio.test | profe1234 |
| Paciente (Lucía Benítez) | paciente@consultorio.test | paciente1234 |

Todas tienen el email verificado. `npm run db:reset` borra todo y vuelve a cargar los datos de ejemplo (los turnos se generan relativos a la fecha actual).

### Cambiar el esquema

Editá `prisma/schema.prisma` y ejecutá `npm run db:migrate -- --name descripcion_del_cambio`: genera la migración en `prisma/migrations/` y la aplica en tu base. Subila al repositorio junto con el cambio. No edites una migración que ya se aplicó en producción.

| Script | Qué hace |
|---|---|
| `npm run db:migrate` | Crea y aplica migraciones en desarrollo |
| `npm run db:deploy` | Aplica las migraciones pendientes (producción, o la primera vez en local) |
| `npm run db:reset` | **Borra toda la base**, la recrea y carga los datos de ejemplo. Solo para desarrollo |
| `npm run db:seed` | Reemplaza los datos por los de ejemplo. Solo para desarrollo |

### Chequeos

Los tests necesitan Postgres corriendo. Crean y usan la base `consultorio_test` (se puede cambiar con `TEST_DATABASE_URL`) y la vacían en cada corrida: nunca tocan la de `DATABASE_URL`.

```bash
npm run typecheck
npm run lint
npm run format        # aplica Prettier (format:check solo revisa)
npm test
```

#### Pruebas de punta a punta

Playwright recorre registro → verificación → reserva → cancelación, y el cambio de estado de un turno desde el panel. Levanta el build de producción en el puerto 3100 con la base `consultorio_e2e` (se cambia con `E2E_DATABASE_URL`), que **se vacía en cada corrida**, y recibe los emails en un servidor local. No usa los servicios externos de tu `.env`.

```bash
npx playwright install chromium   # solo la primera vez
npm run build                     # con `npm run dev` detenido
npm run test:e2e
```

Para usar el Edge o el Chrome ya instalado en vez de descargar Chromium, definí `PLAYWRIGHT_CHANNEL=msedge` o `chrome`.

#### CI

`.github/workflows/ci.yml` corre en cada push y pull request: migraciones, typecheck, lint, formato, Vitest y build, y Playwright en un job aparte. No necesita secretos.

## Variables de entorno

Se validan al arrancar (`src/lib/env.ts`): si falta una obligatoria o tiene un formato inválido, el servidor no arranca y el error dice cuál es. Una variable vacía cuenta como ausente.

| Variable | Descripción |
|---|---|
| `DATABASE_URL` | URL de Postgres (obligatoria). En local, la de `docker-compose.yml`, con `127.0.0.1`: en Windows, `localhost` demora cada conexión unos 2 s y puede hacer fallar reservas simultáneas |
| `AUTH_SECRET` | Secreto para firmar las sesiones (obligatorio, mínimo 32 caracteres) |
| `AUTH_TRUST_HOST` | `true` detrás de un proxy o en local |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Credenciales de Google OAuth. Si están vacías, el botón de Google no aparece |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Captcha de Cloudflare Turnstile (opcional). Se crean gratis en el panel de Cloudflare → Turnstile |
| `S3_*` | Fotos en S3 o R2 (opcional, ver *Fotos*) |
| `SENTRY_DSN` | Errores en Sentry (opcional, ver *Monitoreo*) |

### Fotos (disco, S3 o Cloudflare R2)

Sin las variables `S3_*`, las fotos se guardan en `public/uploads`: el hosting necesita un disco persistente. Con ellas van al bucket, y hacen falta las cuatro primeras (si falta alguna, el servidor no arranca).

| Variable | Descripción |
|---|---|
| `S3_BUCKET` | Nombre del bucket |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Clave con permiso para escribir solo en ese bucket |
| `S3_PUBLIC_URL` | Dominio público desde donde se ven las fotos. **Tiene que estar también al compilar** |
| `S3_ENDPOINT` | R2: `https://<cuenta>.r2.cloudflarestorage.com`. AWS S3: vacía |
| `S3_REGION` | R2: `auto` (valor por defecto). AWS S3: la región del bucket |

El bucket tiene que permitir la lectura pública de `uploads/`. Las fotos que ya estaban en `public/uploads` no se migran solas. Al eliminar una imagen del panel, el archivo queda guardado.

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
| `CRON_SECRET` | Secreto de la ruta de recordatorios (mínimo 16 caracteres). Sin él, no se envían |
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

1. Editá `src/config/clinic.ts`: nombre, contacto, mapa, paleta (`theme`), política de cancelación, FAQ y textos del inicio.
2. Cargá servicios, profesionales, horarios, coberturas y fotos desde `/admin`, o adaptá `prisma/seed.ts`.

## Producción

- Configurá `DATABASE_URL`, `AUTH_SECRET` y `APP_URL` (las tres son obligatorias). En cada publicación, en este orden:
  1. `npm ci`
  2. `npm run build` (no necesita los secretos)
  3. `npm run db:deploy` (aplica las migraciones pendientes con `prisma migrate deploy`)
  4. `npm start`

  En Vercel, el comando de build es `npm run db:deploy && npm run build`. Hacé una copia de la base antes de publicar una versión con migraciones.
- **No ejecutes `db:seed` ni `db:reset` en producción**: borran los datos.
- **Bases anteriores en SQLite**: los datos no se pasan solos. La migración inicial arranca con una base vacía.
- **Cuentas existentes**: `emailVerified` arranca vacío en las cuentas que ya existían, así que sus titulares tienen que confirmar el email antes de reservar (desde *Mis turnos* → *Reenviar email*). Configurá el SMTP y `APP_URL` antes de publicar: sin ellos, nadie que se registre puede confirmar su email.
- Las fotos se guardan en `public/uploads`. En hostings sin disco persistente (Vercel), configurá S3 o R2 (ver *Fotos*).
- Para los recordatorios, cargá `CRON_SECRET` y activá el cron (ver *Recordatorio 24 h antes*).
