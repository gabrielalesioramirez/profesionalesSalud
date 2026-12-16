import { expect, test } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { addDays, todayKey, zonedDate } from "../src/lib/time";
import { E2E_DATABASE_URL } from "../playwright.config";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: E2E_DATABASE_URL }) });
test.afterAll(() => prisma.$disconnect());

/** Turno pendiente propio: los del seed cambian según el día en que se corre. */
async function pendingAppointment() {
  const service = await prisma.service.findFirstOrThrow({ where: { slug: "yoga-terapeutico" } });
  const professional = await prisma.professional.findFirstOrThrow({ where: { name: "Valentina Ruiz" } });
  const patient = await prisma.user.create({
    data: { name: "Turno Pendiente", email: `pendiente-${Date.now()}@ejemplo.test` },
  });
  // A las 3:07 no atiende nadie.
  const start = zonedDate(addDays(todayKey(), 10), "03:07");
  return prisma.appointment.create({
    data: {
      patientId: patient.id,
      professionalId: professional.id,
      serviceId: service.id,
      start,
      end: new Date(start.getTime() + 3_600_000),
      status: "PENDING",
    },
  });
}

test("login de admin → cambio de estado de un turno", async ({ page }) => {
  const { id } = await pendingAppointment();

  // Sin sesión, el panel manda a ingresar.
  await page.goto("/admin");
  await page.getByLabel("Email").fill("admin@consultorio.test");
  await page.getByLabel("Contraseña").fill("admin1234");
  await page.getByRole("main").getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page.getByRole("link", { name: "Agenda" })).toBeVisible();

  await page.goto(`/admin/turnos/${id}`);
  await expect(page.getByRole("heading", { name: "Turno Pendiente" })).toBeVisible();
  await expect(page.getByText("Pendiente", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByText("Confirmado", { exact: true })).toBeVisible();

  page.on("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByText("Cancelado", { exact: true })).toBeVisible();

  // No cae en ninguna franja del profesional: al reabrirlo se ve el motivo y sigue cancelado.
  await page.getByRole("button", { name: "Reabrir" }).click();
  await expect(page.getByText("Ese horario ya no tiene lugar.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Reprogramar" })).toBeVisible();

  // El cambio quedó guardado y registrado.
  expect((await prisma.appointment.findUniqueOrThrow({ where: { id } })).status).toBe("CANCELLED");
  await page.getByRole("link", { name: "Auditoría" }).click();
  await expect(page.getByText("Confirmado → Cancelado")).toBeVisible();
});
