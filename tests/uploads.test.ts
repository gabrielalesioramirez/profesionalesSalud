import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "@/lib/env";
import { detectImage, saveUpload, UPLOAD_DIR } from "@/lib/uploads";
import { GET } from "@/app/uploads/[name]/route";

const PNG = Buffer.from("89504e470d0a1a0a0000000d", "hex");
const file = (bytes: Buffer, type = "image/png") => new File([new Uint8Array(bytes)], "foto.png", { type });
const serve = (name: string) => GET(new Request("http://x/"), { params: Promise.resolve({ name }) });
const original = { ...env };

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
    const got: { req?: IncomingMessage; body?: string } = {};
    const server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        Object.assign(got, { req, body: Buffer.concat(chunks).toString("latin1") });
        res.writeHead(status).end();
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
    try {
      const url = await saveUpload(file(PNG));
      expect(url).toMatch(/^https:\/\/fotos\.ejemplo\.test\/uploads\/[0-9a-f-]{36}\.png$/);
      expect(got.req).toMatchObject({ method: "PUT", headers: { "content-type": "image/png" } });
      expect(got.req!.url).toContain(`/fotos/uploads/${path.basename(url!)}`);
      expect(got.body).toContain(PNG.toString("latin1"));

      status = 403;
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      await expect(saveUpload(file(PNG))).rejects.toThrow("No pudimos guardar la imagen. Probá de nuevo.");
      expect(log).toHaveBeenCalledOnce();
    } finally {
      server.close();
    }
  });
});
