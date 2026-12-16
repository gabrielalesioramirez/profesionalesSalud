import "server-only";
import { clinicConfig } from "@/config/clinic";
import { brand, escapeHtml } from "@/lib/messaging";

export const firstName = (name: string) => name.split(" ")[0] || name;

type EmailContent = {
  name: string;
  body: string;
  /** Datos destacados, uno por línea (p. ej. fecha, servicio y lugar del turno). */
  details?: string[];
  cta: string;
  link: string;
  note: string;
};

/** Arma la versión en texto y en HTML de un email con la identidad del consultorio. */
export function composeEmail(o: EmailContent) {
  const t = clinicConfig.theme;
  const greeting = `Hola ${firstName(o.name)}:`;
  const text = [greeting, "", o.body, ...(o.details ? ["", ...o.details, ""] : []), o.link, "", o.note].join("\n");
  const details = o.details?.length
    ? `
    <div style="margin:0 0 20px;padding:14px 16px;background:${t.canvas};border-radius:12px">${o.details
      .map(
        (d, i) =>
          `<p style="margin:${i ? "6px" : "0"} 0 0${i ? "" : ";font-size:18px;font-weight:bold"}">${escapeHtml(d)}</p>`,
      )
      .join("")}</div>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;background:${t.canvas};font-family:Arial,sans-serif;color:${t.ink}">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
  <p style="font-size:20px;margin:0 0 20px">${escapeHtml(brand.name)}</p>
  <div style="background:${t.surface};border:1px solid ${t.line};border-radius:16px;padding:24px">
    <p style="margin:0 0 12px">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 20px">${escapeHtml(o.body)}</p>${details}
    <a href="${escapeHtml(o.link)}" style="display:inline-block;background:${brand.color};color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px">${escapeHtml(o.cta)}</a>
    <p style="margin:20px 0 0;font-size:13px;color:${t.muted}">${escapeHtml(o.note)}</p>
  </div>
</div></body></html>`;
  return { text, html };
}
