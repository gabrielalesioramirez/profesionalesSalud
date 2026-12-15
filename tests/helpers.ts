import { vi } from "vitest";
import { prisma } from "@/lib/db";

/** Borra todo entre tests, en orden de dependencias. */
export async function resetDb() {
  await prisma.waitlistOffer.deleteMany();
  await prisma.waitlistEntry.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.professionalService.deleteMany();
  await prisma.professional.deleteMany();
  await prisma.service.deleteMany();
  await prisma.verificationToken.deleteMany();
  await prisma.user.deleteMany();
}

/** `redirect` de Next corta la ejecución con una excepción: la imitamos para poder verla. */
export class RedirectError extends Error {
  constructor(public url: string) {
    super(`REDIRECT ${url}`);
  }
}

export function mockNext() {
  vi.mock("next/navigation", () => ({
    redirect: (url: string) => {
      throw new RedirectError(url);
    },
  }));
  vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
}

export function form(data: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(data)) fd.set(k, v);
  return fd;
}
