import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const ALLOWED = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/avif", "avif"],
]);
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Guarda una imagen subida desde el panel en /public/uploads y devuelve su URL.
 * En hostings sin disco persistente (Vercel, etc.) reemplazar por un
 * almacenamiento de objetos (S3, R2, Vercel Blob) manteniendo esta firma.
 */
export async function saveUpload(file: File | null): Promise<string | null> {
  if (!file || file.size === 0) return null;
  const ext = ALLOWED.get(file.type);
  if (!ext) throw new Error("Formato de imagen no admitido (usá JPG, PNG, WebP o AVIF).");
  if (file.size > MAX_BYTES) throw new Error("La imagen supera los 5 MB.");
  const dir = path.join(process.cwd(), "public", "uploads");
  await mkdir(dir, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));
  return `/uploads/${name}`;
}
