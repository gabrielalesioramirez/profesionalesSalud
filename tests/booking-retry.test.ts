import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { BookingError, withConflictRetry } from "@/lib/booking";

const conflict = () => new Prisma.PrismaClientKnownRequestError("conflicto", { code: "P2034", clientVersion: "test" });

describe("reintentos ante conflictos de escritura", () => {
  it("reintenta y devuelve el resultado cuando el conflicto se resuelve", async () => {
    const run = vi.fn().mockRejectedValueOnce(conflict()).mockRejectedValueOnce(conflict()).mockResolvedValue("turno");
    expect(await withConflictRetry(run)).toBe("turno");
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("después de 3 reintentos avisa con un mensaje claro", async () => {
    const run = vi.fn().mockRejectedValue(conflict());
    await expect(withConflictRetry(run)).rejects.toThrow(/se está reservando en este momento, probá de nuevo/);
    expect(run).toHaveBeenCalledTimes(4);
  });

  it("no reintenta otros errores", async () => {
    const run = vi.fn().mockRejectedValue(new BookingError("Ya tenés otro turno en ese horario."));
    await expect(withConflictRetry(run)).rejects.toThrow(/otro turno/);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
