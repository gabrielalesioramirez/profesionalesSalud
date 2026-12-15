import { describe, expect, it } from "vitest";
import { BCRYPT_COST, hashPassword, verifyPassword } from "@/lib/password";

describe("password", () => {
  it("hashea con costo 12", async () => {
    expect(BCRYPT_COST).toBe(12);
    expect(await hashPassword("secreta123")).toMatch(/^\$2[aby]\$12\$/);
  });

  it("verifica la contraseña correcta y rechaza las demás", async () => {
    const hash = await hashPassword("secreta123");
    expect(await verifyPassword("secreta123", hash)).toBe(true);
    expect(await verifyPassword("otra", hash)).toBe(false);
  });

  it("rechaza cuando la cuenta no tiene contraseña", async () => {
    expect(await verifyPassword("lo-que-sea", null)).toBe(false);
    expect(await verifyPassword("x", undefined)).toBe(false);
  });
});
