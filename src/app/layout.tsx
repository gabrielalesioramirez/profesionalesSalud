import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { Figtree, Newsreader } from "next/font/google";
import { clinicConfig } from "@/config/clinic";
import "./globals.css";

const display = Newsreader({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const body = Figtree({ subsets: ["latin"], variable: "--font-body", display: "swap" });

export const metadata: Metadata = {
  title: { default: `${clinicConfig.name} · ${clinicConfig.tagline}`, template: `%s · ${clinicConfig.name}` },
  description: clinicConfig.description,
};

const t = clinicConfig.theme;
const themeVars = {
  "--c-canvas": t.canvas,
  "--c-surface": t.surface,
  "--c-sunken": t.sunken,
  "--c-ink": t.ink,
  "--c-muted": t.muted,
  "--c-line": t.line,
  "--c-primary": t.primary,
  "--c-primary-hover": t.primaryHover,
  "--c-primary-soft": t.primarySoft,
  "--c-accent": t.accent,
  "--c-danger": t.danger,
} as CSSProperties;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" style={themeVars} className={`${display.variable} ${body.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
