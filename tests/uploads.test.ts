import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { access, readFile, rm, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "@/lib/env";
import { prisma } from "@/lib/db";
import { deleteUpload, detectImage, findOrphanUploads, saveUpload, UPLOAD_DIR } from "@/lib/uploads";
import { GET } from "@/app/uploads/[name]/route";
import { resetDb } from "./helpers";

const PNG = Buffer.from("89504e470d0a1a0a0000000d", "hex");
const file = (bytes: Buffer, type = "image/png") => new File([new Uint8Array(bytes)], "foto.png", { type });
const serve = (name: string) => GET(new Request("http://x/"), { params: Promise.resolve({ name }) });
const original = { ...env };
const onDisk = (url: string) => path.join(UPLOAD_DIR, path.basename(url));
const exists = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );

/** S3 de mentira: guarda los pedidos y contesta lo que diga `reply`. */
async function fakeS3(reply: (req: IncomingMessage) => { status: number; body?: string }) {
  const requests: { method?: string; url?: string; type?: string; body: string }[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("latin1");
      requests.push({ method: req.method, url: req.url, type: req.headers["content-type"], body });
      const r = reply(req);
      res.writeHead(r.status, { "content-type": "application/xml" }).end(r.body);
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  Object.assign(env, {
    S3_BUCKET: "fotos",
    S3_ACCESS_KEY_ID: "clave",
    S3_SECRET_ACCESS_KEY: "secreto",
    S3_ENDPOINT: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    S3_PUBLIC_URL: "https://fotos.ejemplo.test/",
  });
  return { requests, close: () => server.close() };
}

afterEach(() => {
  Object.assign(env, original, { S3_BUCKET: undefined });
  vi.restoreAllMocks();
});

describe("detectImage", () => {
  it.each([
    ["jpg", Buffer.from("ffd8ffe0", "hex")],
    ["png", PNG],
    ["webp", Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1")],
    ["avif", Buffer.from("\0\0\0\x20ftypavif", "latin1")],
    [null, Buffer.from("RIFF\0\0\0\0WAVE", "latin1")],
    [null, Buffer.from("<svg onload=alert(1)>")],
    [null, Buffer.from("")],
  ])("%s", (ext, bytes) => expect(detectImage(bytes)).toBe(ext));
});

describe("saveUpload", () => {
  it("rechaza un archivo que dice ser PNG y no lo es", async () => {
    await expect(saveUpload(file(Buffer.from("<script>alert(1)</script>")))).rejects.toThrow(/no admitido/);
  });

  it("sin S3 guarda en disco, con la extensión real, y la ruta lo sirve", async () => {
    const url = await saveUpload(file(PNG, "image/jpeg"));
    expect(url).toMatch(/^\/uploads\/[0-9a-f-]{36}\.png$/);
    const name = path.basename(url!);
    try {
      expect(await readFile(path.join(UPLOAD_DIR, name))).toEqual(PNG);
      const res = await serve(name);
      expect(res.headers.get("content-type")).toBe("image/png");
      expect(Buffer.from(await res.arrayBuffer())).toEqual(PNG);
    } finally {
      await rm(path.join(UPLOAD_DIR, name), { force: true });
    }
  });

  it("la ruta no deja salir de la carpeta", async () => {
    expect((await serve("../../package.json")).status).toBe(404);
    expect((await serve(".gitkeep")).status).toBe(404);
  });

  it("con S3 sube el archivo y devuelve la URL pública; si falla, no muestra el detalle", async () => {
    let status = 200;
    const s3 = await fakeS3(() => ({ status }));
    try {
      const url = await saveUpload(file(PNG));
      expect(url).toMatch(/^https:\/\/fotos\.ejemplo\.test\/uploads\/[0-9a-f-]{36}\.png$/);
      expect(s3.requests[0]).toMatchObject({ method: "PUT", type: "image/png" });
      expect(s3.requests[0].url).toContain(`/fotos/uploads/${path.basename(url!)}`);
      expect(s3.requests[0].body).toContain(PNG.toString("latin1"));

      status = 403;
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      await expect(saveUpload(file(PNG))).rejects.toThrow("No pudimos guardar la imagen. Probá de nuevo.");
      expect(log).toHaveBeenCalledOnce();
    } finally {
      s3.close();
    }
  });
});

describe("deleteUpload", () => {
  it("borra el archivo del disco y no falla si ya no está", async () => {
    const url = (await saveUpload(file(PNG)))!;
    await deleteUpload(url);
    expect(await exists(onDisk(url))).toBe(false);
    await expect(deleteUpload(url)).resolves.toBeUndefined();
  });

  it("no sale de la carpeta ni toca archivos que no subió la app", async () => {
    const outside = path.join(UPLOAD_DIR, "..", "00000000-0000-4000-8000-000000000000.png");
    await writeFile(outside, PNG);
    try {
      const name = path.basename(outside);
      for (const url of [
        `/uploads/../${name}`,
        `/uploads/..\\${name}`,
        `/uploads/%2e%2e/${name}`,
        `/uploads/${outside}`,
        "/uploads/.gitkeep",
        "/uploads/",
        "",
      ]) {
        await deleteUpload(url);
      }
      expect(await exists(outside)).toBe(true);
      expect(await exists(path.join(UPLOAD_DIR, ".gitkeep"))).toBe(true);
    } finally {
      await rm(outside, { force: true });
    }
  });

  it("no borra nada por una URL externa, aunque termine igual que una propia", async () => {
    const url = (await saveUpload(file(PNG)))!;
    try {
      await deleteUpload(`https://otro-sitio.test${url}`);
      expect(await exists(onDisk(url))).toBe(true);
    } finally {
      await rm(onDisk(url), { force: true });
    }
  });

  it("con S3 borra solo lo del propio bucket, y las fotos viejas siguen saliendo del disco", async () => {
    const local = (await saveUpload(file(PNG)))!;
    const name = path.basename(local);
    const s3 = await fakeS3(() => ({ status: 204 }));
    try {
      await deleteUpload(`https://otro-sitio.test/uploads/${name}`);
      await deleteUpload(`https://fotos.ejemplo.test.otro-sitio.test/uploads/${name}`);
      await deleteUpload(`https://fotos.ejemplo.test/uploads/../${name}`);
      expect(s3.requests).toHaveLength(0);

      await deleteUpload(`https://fotos.ejemplo.test/uploads/${name}`);
      expect(s3.requests).toHaveLength(1);
      expect(s3.requests[0].method).toBe("DELETE");
      expect(s3.requests[0].url).toContain(`/fotos/uploads/${name}`);
      expect(await exists(onDisk(local))).toBe(true);

      await deleteUpload(local);
      expect(s3.requests).toHaveLength(1);
      expect(await exists(onDisk(local))).toBe(false);
    } finally {
      s3.close();
      await rm(onDisk(local), { force: true });
    }
  });
});

describe("findOrphanUploads", () => {
  const old = new Date(Date.now() - 2 * 3_600_000);

  it("en disco: deja afuera las usadas y las recién subidas", async () => {
    await resetDb();
    await prisma.galleryImage.deleteMany();
    const urls: string[] = [];
    for (let i = 0; i < 4; i++) urls.push((await saveUpload(file(PNG)))!);
    const [inGallery, inProfessional, orphan, recent] = urls;
    try {
      for (const url of [inGallery, inProfessional, orphan]) await utimes(onDisk(url), old, old);
      await prisma.galleryImage.create({ data: { url: inGallery, caption: "x" } });
      await prisma.professional.create({
        data: { name: "Pro", title: "t", license: "l", specialty: "s", bio: "b", photoUrl: inProfessional },
      });
      const found = await findOrphanUploads();
      expect(found).toContain(orphan);
      for (const url of [inGallery, inProfessional, recent]) expect(found).not.toContain(url);
      expect(found.join()).not.toContain(".gitkeep");
    } finally {
      await prisma.galleryImage.deleteMany();
      for (const url of urls) await rm(onDisk(url), { force: true });
    }
  });

  it("en S3: recorre todas las páginas", async () => {
    await resetDb();
    const name = (n: number) => `00000000-0000-4000-8000-00000000000${n}.png`;
    const page = (n: number, next = "") =>
      `<?xml version="1.0"?><ListBucketResult><IsTruncated>${!!next}</IsTruncated>${next && `<NextContinuationToken>${next}</NextContinuationToken>`}<Contents><Key>uploads/${name(n)}</Key><LastModified>${old.toISOString()}</LastModified></Contents></ListBucketResult>`;
    const s3 = await fakeS3((req) => ({
      status: 200,
      body: req.url!.includes("continuation-token") ? page(2) : page(1, "sigue"),
    }));
    await prisma.galleryImage.create({ data: { url: `https://fotos.ejemplo.test/uploads/${name(1)}`, caption: "x" } });
    try {
      const found = await findOrphanUploads();
      expect(found).toContain(`https://fotos.ejemplo.test/uploads/${name(2)}`);
      expect(found).not.toContain(`https://fotos.ejemplo.test/uploads/${name(1)}`);
      expect(s3.requests).toHaveLength(2);
    } finally {
      s3.close();
      await prisma.galleryImage.deleteMany();
    }
  });
});
