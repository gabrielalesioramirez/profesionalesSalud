"use client";

import { useActionState } from "react";
import { addGalleryImage } from "@/actions/admin/catalog";
import { GALLERY_CATEGORIES, GALLERY_CATEGORY_LABEL } from "@/lib/constants";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export function GalleryForm() {
  const [state, action] = useActionState(addGalleryImage, null);
  return (
    <form action={action} className="space-y-4">
      <Field label="Archivo" hint="JPG, PNG, WebP o AVIF, hasta 5 MB.">
        <Input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/avif" />
      </Field>
      <Field label="…o URL de la imagen">
        <Input name="url" type="url" placeholder="https://…" />
      </Field>
      <Field label="Descripción" error={state?.errors?.caption}>
        <Input name="caption" placeholder="Sala de espera" required />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Categoría">
          <Select name="category" defaultValue="SPACE">
            {GALLERY_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {GALLERY_CATEGORY_LABEL[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Orden">
          <Input name="sortOrder" type="number" defaultValue={0} />
        </Field>
      </div>
      <SubmitButton size="sm" pendingText="Subiendo…">
        Agregar imagen
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
