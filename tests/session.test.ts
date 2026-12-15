import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb } from "./helpers";

const session = vi.hoisted(() => ({ current: null as null | { user: { id: string; sessionVersion: number } } }));
vi.mock("@/auth", () => ({ auth: async () => session.current }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const { getCurrentUser, revokeSessions } = await import("@/lib/session");

beforeEach(resetDb);

describe("getCurrentUser y versión de sesión", () => {
  it("devuelve el usuario si la versión del JWT coincide", async () => {
    const u = await prisma.user.create({ data: { name: "Ana", email: "ana@test.test" } });
    session.current = { user: { id: u.id, sessionVersion: 0 } };
    expect((await getCurrentUser())?.id).toBe(u.id);
  });

  it("trata como deslogueado un JWT emitido antes de cambiar contraseña o rol", async () => {
    const u = await prisma.user.create({ data: { name: "Ana", email: "ana@test.test" } });
    session.current = { user: { id: u.id, sessionVersion: 0 } };
    await prisma.user.update({ where: { id: u.id }, data: revokeSessions });
    expect(await getCurrentUser()).toBeNull();
  });

  it("un JWT viejo sin versión no sirve", async () => {
    const u = await prisma.user.create({ data: { name: "Ana", email: "ana@test.test" } });
    session.current = { user: { id: u.id, sessionVersion: -1 } };
    expect(await getCurrentUser()).toBeNull();
  });
});
