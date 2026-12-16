import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { GALLERY_CATEGORIES, GALLERY_CATEGORY_LABEL } from "@/lib/constants";
import { deleteGalleryImage, updateGalleryImage } from "@/actions/admin/catalog";
import { PageHeader } from "@/components/admin/page-header";
import { GalleryForm } from "@/components/admin/gallery-form";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";

export default async function GalleryAdminPage() {
  await requireAdmin();
  const images = await prisma.galleryImage.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });

  return (
    <>
      <PageHeader
        title="Galería del consultorio"
        description="Fotos del espacio y del equipo que se muestran en la sección “El espacio”. La primera imagen se destaca más grande."
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {images.length === 0 && <Card className="p-8 text-muted">Todavía no hay imágenes.</Card>}
          {images.map((img) => (
            <Card key={img.id} className="overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={img.caption} className="aspect-[4/3] w-full object-cover" />
              <form action={updateGalleryImage} className="space-y-2 p-4">
                <input type="hidden" name="id" value={img.id} />
                <input
                  name="caption"
                  defaultValue={img.caption}
                  className="input py-1.5 text-sm"
                  aria-label="Descripción"
                />
                <div className="flex gap-2">
                  <select
                    name="category"
                    defaultValue={img.category}
                    className="input py-1.5 text-sm"
                    aria-label="Categoría"
                  >
                    {GALLERY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {GALLERY_CATEGORY_LABEL[c]}
                      </option>
                    ))}
                  </select>
                  <input
                    name="sortOrder"
                    type="number"
                    defaultValue={img.sortOrder}
                    className="input w-20 py-1.5 text-sm"
                    aria-label="Orden"
                  />
                </div>
                <div className="flex justify-between pt-1">
                  <button className={buttonClass("secondary", "sm")}>Guardar</button>
                  <ConfirmSubmit
                    formAction={deleteGalleryImage}
                    message="¿Eliminar esta imagen?"
                    variant="danger"
                    size="sm"
                  >
                    Eliminar
                  </ConfirmSubmit>
                </div>
              </form>
            </Card>
          ))}
        </div>
        <Card className="h-fit p-6 xl:sticky xl:top-8">
          <h2 className="mb-4 text-xl">Agregar imagen</h2>
          <GalleryForm />
        </Card>
      </div>
    </>
  );
}
