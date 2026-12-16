/**
 * Lista las imágenes subidas que ninguna fila de la base usa. Con --borrar, además las elimina.
 * Ejecutar con `npm run uploads:huerfanos` (o `npm run uploads:huerfanos -- --borrar`).
 */
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { deleteUnusedUpload, findOrphanUploads } from "@/lib/uploads";

const args = process.argv.slice(2);

async function main() {
  // Un argumento mal escrito no puede terminar en otra cosa que lo pedido.
  if (args.some((a) => a !== "--borrar")) throw new Error("Uso: npm run uploads:huerfanos [-- --borrar]");

  // Con la base equivocada, todas las fotos parecerían huérfanas: conviene mirarlo antes de borrar.
  const db = new URL(env.DATABASE_URL);
  console.log(`Base:     ${db.host}${db.pathname}`);
  console.log(`Archivos: public/uploads${env.S3_BUCKET ? ` y el bucket ${env.S3_BUCKET}` : ""}\n`);

  const orphans = await findOrphanUploads();
  for (const url of orphans) console.log(`  ${url}`);
  if (orphans.length === 0) return console.log("No hay archivos huérfanos.");
  if (!args.includes("--borrar")) {
    return console.log(`\n${orphans.length} sin usar. Para eliminarlos: npm run uploads:huerfanos -- --borrar`);
  }
  for (const url of orphans) await deleteUnusedUpload(url);
  console.log(`\n${orphans.length} eliminados.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
