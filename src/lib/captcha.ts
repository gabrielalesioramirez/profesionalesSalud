import "server-only";
import { env } from "@/lib/env";

/** Turnstile se activa solo si están las dos claves. */
export const captchaSiteKey =
  env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY ? env.TURNSTILE_SITE_KEY : null;

export const CAPTCHA_ERROR = "No pudimos verificar que no seas un robot. Probá de nuevo.";

/** Valida el token del widget con Cloudflare. Si Cloudflare no responde, rechaza. */
export async function verifyCaptcha(formData: FormData, ip: string) {
  if (!captchaSiteKey) return true;
  const token = formData.get("cf-turnstile-response");
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY!, response: token, remoteip: ip }),
    });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}
