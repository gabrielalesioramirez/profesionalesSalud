import { describe, expect, it, vi } from "vitest";
import { form, mockNext } from "./helpers";

mockNext();
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/auth", () => ({ auth: async () => null }));
const current = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getCurrentUser: async () => current.user,
}));

const { bookAppointment } = await import("@/actions/booking");

describe("reserva con email sin verificar", () => {
  it("el paciente puede entrar pero no reservar", async () => {
    current.user = { id: "u1", role: "PATIENT", emailVerified: null, email: "ana@test.test" };
    const res = await bookAppointment(
      null,
      form({ serviceId: "s", professionalId: "p", date: "2026-12-20", time: "10:00" }),
    );
    expect(res?.ok).toBe(false);
    expect(res?.message).toMatch(/Confirmá tu email/);
  });

  it("sin aceptar la versión vigente de la política tampoco", async () => {
    for (const consentVersion of [null, "version-vieja"]) {
      current.user = { id: "u1", role: "PATIENT", emailVerified: new Date(), email: "ana@test.test", consentVersion };
      const res = await bookAppointment(
        null,
        form({ serviceId: "s", professionalId: "p", date: "2026-12-20", time: "10:00" }),
      );
      expect(res?.ok).toBe(false);
      expect(res?.message).toMatch(/política de privacidad/);
    }
  });
});
