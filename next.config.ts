import type { NextConfig } from "next";
import { clinicConfig } from "./src/config/clinic";

const dev = process.env.NODE_ENV === "development";

/** Dominio público de S3/R2. Se lee al compilar: S3_PUBLIC_URL tiene que estar también en el build. */
const s3 = process.env.S3_PUBLIC_URL ? new URL(process.env.S3_PUBLIC_URL) : null;

const turnstile = "https://challenges.cloudflare.com";
const map = new URL(clinicConfig.map.embedUrl).origin;

const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  // El formulario "Continuar con Google" termina en una redirección a Google.
  "form-action 'self' https://accounts.google.com",
  // Next inserta scripts en línea: sin nonces (necesitan middleware) hace falta 'unsafe-inline'.
  `script-src 'self' 'unsafe-inline' ${turnstile}${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  // Desde el panel se pueden pegar URLs de imágenes de cualquier sitio.
  `img-src 'self' data: blob: https:${s3 ? ` ${s3.origin}` : ""}`,
  `connect-src 'self' ${turnstile}${dev ? " ws:" : ""}`,
  `frame-src ${turnstile} ${map}`,
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // Sin includeSubDomains: el consultorio puede tener otros subdominios sin HTTPS.
  ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // `next dev` crearía un AGENTS.md en el repositorio con instrucciones para asistentes de IA.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // Permite subir fotos de hasta ~5 MB desde el panel.
    serverActions: { bodySizeLimit: "6mb" },
  },
  images: {
    remotePatterns: s3
      ? [
          {
            protocol: s3.protocol === "http:" ? "http" : "https",
            hostname: s3.hostname,
            port: s3.port,
            pathname: "/**",
          },
        ]
      : [],
  },
  headers: () => Promise.resolve([{ source: "/:path*", headers: securityHeaders }]),
};

export default nextConfig;
