import { readFile } from "node:fs/promises";
import path from "node:path";
import { IMAGE_TYPES, UPLOAD_CACHE, UPLOAD_DIR } from "@/lib/uploads";

/**
 * `next start` solo sirve los archivos de /public que existían al arrancar:
 * sin esta ruta, una foto recién subida daría 404 hasta el próximo reinicio.
 */
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  // Solo los nombres que genera saveUpload: no se puede salir de la carpeta.
  const ext = /^[0-9a-f-]{36}\.(jpg|png|webp|avif)$/.exec(name)?.[1] as keyof typeof IMAGE_TYPES | undefined;
  const bytes = ext && (await readFile(path.join(UPLOAD_DIR, name)).catch(() => null));
  if (!ext || !bytes) return new Response("No encontrado", { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": IMAGE_TYPES[ext], "Cache-Control": UPLOAD_CACHE },
  });
}
