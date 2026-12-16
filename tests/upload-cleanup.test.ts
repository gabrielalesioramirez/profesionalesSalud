import { access, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { saveUpload, UPLOAD_DIR } from "@/lib/uploads";
import { form, RedirectError, resetDb } from "./helpers";

const pending = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", () => ({ after: (fn: () => unknown) => pending.push(fn) }));
vi.mock("@/auth", () => ({ auth: async () => null }));
const me = vi.hoisted(() => ({ id: "" }));
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  requireAdmin: async () => ({ id: me.id, role: "ADMIN" }),
}));

const { addGalleryImage, deleteGalleryImage } = await import("@/actions/admin/catalog");
const { deleteProfessional, saveProfessional } = await import("@/actions/admin/professionals");

const png = () => new File([new Uint8Array(Buffer.from("89504e470d0a1a0a0000000d", "hex"))], "foto.png");
const onDisk = (url: string) => path.join(UPLOAD_DIR, path.basename(url));
const exists = (url: string) =>
  access(onDisk(url)).then(
    () => true,
    () => false,
  );
const created: string[] = [];
async function upload() {
  const url = (await saveUpload(png()))!;
  created.push(url);
  return url;
}
/** Lo que Next corre después de responder. */
async function runAfter() {
  for (const fn of pending.splice(0)) await fn();
}
const fields = {
  name: "Pro Uno",
  title: "Lic.",
  license: "MP 1",
  specialty: "Kinesiología",
  bio: "Una bio de prueba.",
};
const professional = (photoUrl: string | null) => prisma.professional.create({ data: { ...fields, photoUrl } });
async function redirected(run: Promise<unknown>) {
  await expect(run).rejects.toBeInstanceOf(RedirectError);
}
function withPhoto(data: Record<string, string>) {
  const fd = form(data);
  fd.set("photo", png());
  return fd;
}

beforeEach(async () => {
  await resetDb();
  await prisma.galleryImage.deleteMany();
  pending.length = 0;
  me.id = (await prisma.user.create({ data: { name: "Recepción", email: "admin@test.test", role: "ADMIN" } })).id;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await prisma.galleryImage.deleteMany();
  for (const url of created.splice(0)) await rm(onDisk(url), { force: true });
});

describe("galería", () => {
  it("al eliminar la imagen borra el archivo, recién después de responder", async () => {
    const url = await upload();
    const { id } = await prisma.galleryImage.create({ data: { url, caption: "Sala" } });
    await deleteGalleryImage(form({ id }));
    expect(await prisma.galleryImage.count()).toBe(0);
    expect(await exists(url)).toBe(true);
    await runAfter();
    expect(await exists(url)).toBe(false);
  });

  it("si la misma foto se usa en otro lado, el archivo queda", async () => {
    const url = await upload();
    const { id } = await prisma.galleryImage.create({ data: { url, caption: "Equipo" } });
    await professional(url);
    await deleteGalleryImage(form({ id }));
    await runAfter();
    expect(await exists(url)).toBe(true);
  });

  it("si la transacción falla no se borra nada", async () => {
    const url = await upload();
    const { id } = await prisma.galleryImage.create({ data: { url, caption: "Sala" } });
    me.id = null as unknown as string; // la auditoría falla y deshace el borrado
    await expect(deleteGalleryImage(form({ id }))).rejects.toThrow();
    await runAfter();
    expect(await prisma.galleryImage.count()).toBe(1);
    expect(await exists(url)).toBe(true);
  });

  it("si falla el borrado del archivo, se registra y la acción termina bien", async () => {
    const url = await upload();
    const { id } = await prisma.galleryImage.create({ data: { url, caption: "Sala" } });
    await deleteGalleryImage(form({ id }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(prisma.galleryImage, "count").mockRejectedValue(new Error("sin base"));
    await runAfter();
    expect(log).toHaveBeenCalledWith("[uploads]", expect.any(Error));
  });

  it("la imagen recién agregada no se borra", async () => {
    const fd = form({ caption: "Sala", category: "SPACE", sortOrder: "0" });
    fd.set("file", png());
    expect((await addGalleryImage(null, fd))?.ok).toBe(true);
    await runAfter();
    const { url } = await prisma.galleryImage.findFirstOrThrow();
    created.push(url);
    expect(await exists(url)).toBe(true);
  });
});

describe("profesionales", () => {
  it("al reemplazar la foto borra la anterior y conserva la nueva", async () => {
    const before = await upload();
    const { id } = await professional(before);
    await redirected(saveProfessional(null, withPhoto({ ...fields, id, photoUrl: before })));
    await runAfter();
    const after = (await prisma.professional.findUniqueOrThrow({ where: { id } })).photoUrl!;
    created.push(after);
    expect(after).not.toBe(before);
    expect([await exists(before), await exists(after)]).toEqual([false, true]);
  });

  it("al quitar la foto borra el archivo; al guardar sin cambiarla, no", async () => {
    const url = await upload();
    const { id } = await professional(url);
    await redirected(saveProfessional(null, form({ ...fields, id, photoUrl: url })));
    await runAfter();
    expect(await exists(url)).toBe(true);
    await redirected(saveProfessional(null, form({ ...fields, id, photoUrl: "" })));
    await runAfter();
    expect(await exists(url)).toBe(false);
  });

  it("si el formulario vuelve con un error, la foto recién subida no queda suelta", async () => {
    const before = await readdir(UPLOAD_DIR);
    const res = await saveProfessional(null, withPhoto({ ...fields, loginEmail: "nueva@test.test" }));
    expect(res?.errors?.loginPassword).toBe("Requerida.");
    expect(await readdir(UPLOAD_DIR)).toHaveLength(before.length + 1);
    await runAfter();
    expect(await readdir(UPLOAD_DIR)).toEqual(before);
  });

  it("al eliminarlo borra la foto, también si se conserva por su historial", async () => {
    const [urlA, urlB] = [await upload(), await upload()];
    const [a, b] = [await professional(urlA), await professional(urlB)];
    const service = await prisma.service.create({
      data: { name: "Kine", slug: "kine", category: "Kinesiología", description: "x", durationMin: 60 },
    });
    await prisma.appointment.create({
      data: {
        patientId: me.id,
        professionalId: b.id,
        serviceId: service.id,
        start: new Date("2026-01-01T12:00:00Z"),
        end: new Date("2026-01-01T13:00:00Z"),
        status: "COMPLETED",
      },
    });
    await redirected(deleteProfessional(form({ id: a.id })));
    await redirected(deleteProfessional(form({ id: b.id })));
    await runAfter();
    expect([await exists(urlA), await exists(urlB)]).toEqual([false, false]);
    expect((await prisma.professional.findMany()).map((p) => [p.id, p.photoUrl])).toEqual([[b.id, null]]);
  });
});
