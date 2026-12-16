import { z } from "zod";
import { clinicConfig } from "@/config/clinic";

const { version } = clinicConfig.legal;

/**
 * Casilla de consentimiento. Su valor es la versión del texto que la persona tenía en
 * pantalla: si cambió mientras completaba el formulario, tiene que volver a aceptarlo.
 */
export const consentField = z.literal(version, {
  error: "Tenés que aceptar la política de privacidad y los términos para continuar.",
});

/** Fragmento de `data` para Prisma que registra la aceptación. */
export const consentData = () => ({ consentAt: new Date(), consentVersion: version });

/** ¿Aceptó la versión vigente? Quien entró con Google, o aceptó una anterior, todavía no. */
export const hasConsent = (user: { consentVersion: string | null }) => user.consentVersion === version;
