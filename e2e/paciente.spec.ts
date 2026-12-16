import { expect, test } from "@playwright/test";
import { startMailbox } from "./mailbox";

let mailbox: Awaited<ReturnType<typeof startMailbox>>;
test.beforeAll(async () => {
  mailbox = await startMailbox();
});
test.afterAll(() => mailbox.close());

test("registro → verificación → reserva → cancelación → eliminar la cuenta", async ({ page }) => {
  const email = `e2e-${Date.now()}@ejemplo.test`;

  await page.goto("/registro");
  await page.getByLabel("Nombre y apellido").fill("Paciente de Prueba");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Teléfono / WhatsApp").fill("351 612-3344");
  await page.getByLabel("Contraseña").fill("clave-de-prueba");
  await page.getByRole("checkbox", { name: /política de privacidad/ }).check();
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  // Entra enseguida, pero con el aviso de que falta confirmar.
  await expect(page.getByRole("heading", { name: "Mis turnos" })).toBeVisible();
  await expect(page.getByText("Confirmá tu email para poder reservar")).toBeVisible();

  await expect.poll(() => mailbox.link(email, "/verificar?token=")).toBeTruthy();
  await page.goto(mailbox.link(email, "/verificar?token=")!);
  await expect(page.getByRole("heading", { name: "¡Email confirmado!" })).toBeVisible();

  await page.getByRole("main").getByRole("link", { name: "Reservar turno" }).click();
  await page.getByRole("link", { name: "Masaje descontracturante" }).click();
  await page.getByRole("link", { name: /Valentina Ruiz/ }).click();
  await expect(page.getByRole("heading", { name: "Elegí el día" })).toBeVisible();
  // El último día con lugar: siempre está a más de 24 h, así que se puede cancelar.
  const lastDay = page.locator('a[href*="fecha="]:not([href*="hora="])').filter({ hasText: "turnos" }).last();
  await lastDay.click();
  // Hasta que carga ese día se siguen viendo los horarios del primero, que puede estar a menos de 24 h.
  await expect(lastDay).toHaveAttribute("aria-current", "date");
  await page.locator('a[href*="hora="]').first().click();
  await page.getByRole("button", { name: "Confirmar turno" }).click();

  await expect(page.getByText("¡Turno reservado!")).toBeVisible();
  await expect(page.getByText("Masaje descontracturante")).toBeVisible();
  await expect.poll(() => mailbox.link(email, "/mis-turnos")).toBeTruthy();

  page.on("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByText("El turno fue cancelado.")).toBeVisible();
  await expect(page.getByText("No tenés turnos próximos.")).toBeVisible();
  await expect(page.getByText("Cancelado", { exact: true })).toBeVisible();
  // Verificación, reserva y cancelación.
  await expect.poll(() => mailbox.count(email)).toBe(3);

  await page.goto("/mi-cuenta");
  const downloading = page.waitForEvent("download");
  await page.getByRole("link", { name: "Descargar mis datos" }).click();
  expect((await downloading).suggestedFilename()).toMatch(/^mis-datos-.*\.json$/);

  await page.getByLabel("Para confirmar, ingresá tu contraseña").fill("clave-de-prueba");
  await page.getByRole("button", { name: "Eliminar mi cuenta" }).click();
  await expect(page.getByText("Eliminamos tu cuenta y tus datos personales.")).toBeVisible();
  await page.goto("/mis-turnos");
  await expect(page).toHaveURL(/\/ingresar/);
});
