import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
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

/** Formato real según los primeros bytes. `file.type` lo declara el navegador y se puede falsear. */
export function detectImage(bytes: Buffer): ImageExt | null {
  const ascii = (from: number, to: number) => bytes.toString("latin1", from, to);
  if (ascii(0, 3) === "\xff\xd8\xff") return "jpg";
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(8, 12))) return "avif";
  return null;
}

/** Guarda en S3 o R2. El SDK se importa solo si se usa. */
async function storeInS3(name: string, bytes: Buffer, contentType: string) {
  const { PutObjectCommand, S3Client } = await import("@aws-sdk/client-s3");
  const client = new S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
    forcePathStyle: !!env.S3_ENDPOINT, // R2 y MinIO: el bucket va en la ruta, no en el dominio
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID!, secretAccessKey: env.S3_SECRET_ACCESS_KEY! },
  });
  const Key = `uploads/${name}`;
  await client.send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key,
      Body: bytes,
      ContentType: contentType,
      CacheControl: UPLOAD_CACHE,
    }),
  );
  return `${env.S3_PUBLIC_URL!.replace(/\/$/, "")}/${Key}`;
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
