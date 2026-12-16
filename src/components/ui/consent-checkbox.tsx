import { clinicConfig } from "@/config/clinic";

/** Casilla obligatoria de consentimiento. Nunca viene marcada. */
export function ConsentCheckbox({ error }: { error?: string }) {
  const link = "font-medium text-primary hover:underline";
  return (
    <div className="space-y-1.5">
      <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed">
        <input
          type="checkbox"
          name="consent"
          value={clinicConfig.legal.version}
          required
          className="mt-1 size-4 shrink-0 rounded border-line accent-primary"
        />
        <span>
          Leí y acepto la{" "}
          <a href="/privacidad" target="_blank" className={link}>
            política de privacidad
          </a>{" "}
          y los{" "}
          <a href="/terminos" target="_blank" className={link}>
            términos
          </a>
          , y doy mi consentimiento para que {clinicConfig.name} use mis datos personales, incluidos los de salud, para
          gestionar mi atención.
        </span>
      </label>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
