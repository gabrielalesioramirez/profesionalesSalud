"use client";

import { useActionState } from "react";
import { saveProfessional } from "@/actions/admin/professionals";
import { Checkbox, Field, FormMessage, Input, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Avatar } from "@/components/ui/avatar";

type Pro = {
  id: string;
  name: string;
  title: string;
  license: string;
  specialty: string;
  bio: string;
  photoUrl: string | null;
  active: boolean;
  sortOrder: number;
  user: { email: string } | null;
  services: { serviceId: string }[];
};

export function ProfessionalForm({
  professional,
  services,
}: {
  professional?: Pro;
  services: { id: string; name: string; category: string; active: boolean }[];
}) {
  const [state, action] = useActionState(saveProfessional, null);
  const e = state?.errors ?? {};
  const selected = new Set(professional?.services.map((s) => s.serviceId));
  const categories = [...new Set(services.map((s) => s.category))];

  return (
    <form action={action} className="grid gap-5 sm:grid-cols-2">
      {professional && <input type="hidden" name="id" value={professional.id} />}
      <Field label="Nombre completo (con título abreviado)" error={e.name} className="sm:col-span-2">
        <Input name="name" defaultValue={professional?.name} placeholder="Lic. Ana Pérez" required />
      </Field>
      <Field label="Título" error={e.title}>
        <Input name="title" defaultValue={professional?.title} placeholder="Licenciada en Psicología" required />
      </Field>
      <Field label="Matrícula / credencial" error={e.license}>
        <Input name="license" defaultValue={professional?.license} placeholder="MP 1234" required />
      </Field>
      <Field label="Especialidad" error={e.specialty} className="sm:col-span-2">
        <Input name="specialty" defaultValue={professional?.specialty} required />
      </Field>
      <Field label="Bio / descripción" error={e.bio} className="sm:col-span-2">
        <Textarea name="bio" rows={4} defaultValue={professional?.bio} required />
      </Field>

      <div className="space-y-3 sm:col-span-2">
        <p className="text-sm font-medium">Foto</p>
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={professional?.name ?? "?"} src={professional?.photoUrl} size={64} />
          <div className="grid flex-1 gap-3 sm:grid-cols-2">
            <Input
              name="photo"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              aria-label="Subir foto"
            />
            <Input
              name="photoUrl"
              defaultValue={professional?.photoUrl ?? ""}
              placeholder="…o pegá una URL de imagen"
              aria-label="URL de la foto"
            />
          </div>
        </div>
      </div>

      <fieldset className="space-y-3 sm:col-span-2">
        <legend className="text-sm font-medium">Servicios que atiende</legend>
        {categories.map((cat) => (
          <div key={cat}>
            <p className="mb-1.5 text-xs uppercase tracking-wide text-muted">{cat}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {services
                .filter((s) => s.category === cat)
                .map((s) => (
                  <Checkbox
                    key={s.id}
                    name="serviceIds"
                    value={s.id}
                    defaultChecked={selected.has(s.id)}
                    label={
                      <>
                        {s.name}
                        {!s.active && <span className="text-muted"> (inactivo)</span>}
                      </>
                    }
                  />
                ))}
            </div>
          </div>
        ))}
      </fieldset>

      <fieldset className="grid gap-4 rounded-xl bg-sunken/70 p-4 sm:col-span-2 sm:grid-cols-2">
        <legend className="sr-only">Acceso al panel</legend>
        <p className="text-sm sm:col-span-2">
          <span className="font-medium">Acceso a la cuenta de administración (opcional).</span>{" "}
          <span className="text-muted">
            Con un email de acceso, el profesional entra al panel con los mismos permisos que la administración (agenda
            de todos, servicios y horarios). Las cuentas con acceso no pueden reservar turnos como pacientes. Dejá el
            email vacío para quitarle el acceso.
          </span>
        </p>
        <Field label="Email de acceso" error={e.loginEmail}>
          <Input name="loginEmail" type="email" defaultValue={professional?.user?.email ?? ""} autoComplete="off" />
        </Field>
        <Field
          label="Contraseña"
          error={e.loginPassword}
          hint={
            professional?.user
              ? "Dejar vacío para no cambiarla. Al cambiarla se cierran sus sesiones."
              : "Obligatoria si la cuenta es nueva o si el email existe sin verificar."
          }
        >
          <Input name="loginPassword" type="password" autoComplete="new-password" />
        </Field>
      </fieldset>

      <Field label="Orden en el sitio">
        <Input name="sortOrder" type="number" defaultValue={professional?.sortOrder ?? 0} />
      </Field>
      <div className="flex items-end pb-2">
        <Checkbox name="active" label="Activo (visible y con turnos)" defaultChecked={professional?.active ?? true} />
      </div>
      <div className="flex items-center gap-4 sm:col-span-2">
        <SubmitButton>{professional ? "Guardar cambios" : "Crear profesional"}</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
