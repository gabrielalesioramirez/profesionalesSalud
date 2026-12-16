import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { logError } from "@/lib/log";

const MAX_BYTES = 5 * 1024 * 1024;
export const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");
/** Los nombres no se reutilizan (UUID), así que la imagen se puede cachear para siempre. */
export const UPLOAD_CACHE = "public, max-age=31536000, immutable";

export const IMAGE_TYPES = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
} as const;
type ImageExt = keyof typeof IMAGE_TYPES;
/** Los nombres que genera saveUpload. */
export const UPLOAD_NAME = /^[0-9a-f-]{36}\.(jpg|png|webp|avif)$/;

/** Formato real según los primeros bytes. `file.type` lo declara el navegador y se puede falsear. */
export function detectImage(bytes: Buffer): ImageExt | null {
  const ascii = (from: number, to: number) => bytes.toString("latin1", from, to);
  if (ascii(0, 3) === "\xff\xd8\xff") return "jpg";
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(8, 12))) return "avif";
  return null;
}

/** Cliente de S3 o R2. El SDK se importa solo si se usa. */
async function s3() {
  const sdk = await import("@aws-sdk/client-s3");
  const client = new sdk.S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
    forcePathStyle: !!env.S3_ENDPOINT, // R2 y MinIO: el bucket va en la ruta, no en el dominio
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID!, secretAccessKey: env.S3_SECRET_ACCESS_KEY! },
  });
  return { sdk, client };
}

const s3Url = (key: string) => `${env.S3_PUBLIC_URL!.replace(/\/$/, "")}/${key}`;

async function storeInS3(name: string, bytes: Buffer, contentType: string) {
  const { sdk, client } = await s3();
  const Key = `uploads/${name}`;
  await client.send(
    new sdk.PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key,
      Body: bytes,
      ContentType: contentType,
      CacheControl: UPLOAD_CACHE,
    }),
  );
  return s3Url(Key);
}

async function storeOnDisk(name: string, bytes: Buffer) {
  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, name), bytes);
  return `/uploads/${name}`;
}

/**
 * Guarda una imagen subida desde el panel y devuelve su URL. Va a S3/R2 si están
 * las variables S3_*; si no, a /public/uploads (necesita un disco persistente).
 * Los errores que lanza se le pueden mostrar al usuario.
 */
export async function saveUpload(file: File | null): Promise<string | null> {
  if (!file || file.size === 0) return null;
  if (file.size > MAX_BYTES) throw new Error("La imagen supera los 5 MB.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const ext = detectImage(bytes);
  if (!ext) throw new Error("Formato de imagen no admitido (usá JPG, PNG, WebP o AVIF).");
  const name = `${randomUUID()}.${ext}`;
  try {
    return env.S3_BUCKET ? await storeInS3(name, bytes, IMAGE_TYPES[ext]) : await storeOnDisk(name, bytes);
  } catch (e) {
    await logError("uploads", e);
    throw new Error("No pudimos guardar la imagen. Probá de nuevo.");
  }
}

/** Dónde está una imagen que subió la app. Las URLs externas y cualquier otra ruta dan null. */
function locate(url: string) {
  const prefixes = { disk: "/uploads/", s3: env.S3_BUCKET ? s3Url("uploads/") : null };
  for (const place of ["disk", "s3"] as const) {
    const prefix = prefixes[place];
    if (!prefix || !url.startsWith(prefix)) continue;
    const name = url.slice(prefix.length);
    if (UPLOAD_NAME.test(name)) return { place, name };
  }
  return null;
}

/** Borra una imagen subida por la app, del disco o de S3/R2. Ignora las URLs externas; si ya no existe, no falla. */
export async function deleteUpload(url: string) {
  const found = locate(url);
  if (!found) return;
  if (found.place === "s3") {
    const { sdk, client } = await s3();
    await client.send(new sdk.DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: `uploads/${found.name}` }));
    return;
  }
  const file = path.resolve(UPLOAD_DIR, found.name);
  if (path.dirname(file) !== UPLOAD_DIR) return;
  await rm(file, { force: true });
}

/** Como deleteUpload, pero solo si ninguna fila la usa: la misma foto puede estar en la galería y en un profesional. */
export async function deleteUnusedUpload(url: string) {
  const found = locate(url);
  if (!found) return;
  const uses = await Promise.all([
    prisma.galleryImage.count({ where: { url: { endsWith: found.name } } }),
    prisma.professional.count({ where: { photoUrl: { endsWith: found.name } } }),
  ]);
  if (uses.every((n) => n === 0)) await deleteUpload(url);
}

/** Una foto recién subida puede no estar guardada en la base todavía. */
const ORPHAN_MIN_AGE_MS = 3_600_000;

/** URLs de las imágenes del disco y de S3/R2 que ninguna fila usa. Para `npm run uploads:huerfanos`. */
export async function findOrphanUploads() {
  const files: { url: string; modified: Date }[] = [];
  for (const name of await readdir(UPLOAD_DIR).catch(() => [])) {
    files.push({ url: `/uploads/${name}`, modified: (await stat(path.join(UPLOAD_DIR, name))).mtime });
  }
  if (env.S3_BUCKET) {
    const { sdk, client } = await s3();
    for await (const page of sdk.paginateListObjectsV2({ client }, { Bucket: env.S3_BUCKET, Prefix: "uploads/" })) {
      for (const o of page.Contents ?? []) files.push({ url: s3Url(o.Key!), modified: o.LastModified! });
    }
  }
  // Se comparan los nombres y no las URLs: si cambió el dominio del bucket, la foto sigue en uso.
  const used = new Set(
    [
      ...(await prisma.galleryImage.findMany({ select: { url: true } })).map((g) => g.url),
      ...(await prisma.professional.findMany({ select: { photoUrl: true } })).map((p) => p.photoUrl ?? ""),
    ].map((url) => path.posix.basename(url)),
  );
  const limit = Date.now() - ORPHAN_MIN_AGE_MS;
  return files
    .filter((f) => f.modified.getTime() < limit)
    .map((f) => f.url)
    .filter((url) => {
      const found = locate(url);
      return found && !used.has(found.name);
    });
}
