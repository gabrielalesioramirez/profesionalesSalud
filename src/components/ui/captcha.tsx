"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef } from "react";

type TurnstileApi = {
  render: (el: HTMLElement, opts: { sitekey: string; language?: string }) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

/**
 * Widget de Cloudflare Turnstile. Agrega al formulario el campo `cf-turnstile-response`.
 * `resetKey` cambia cuando el servidor respondió: el token es de un solo uso y hay que pedir otro.
 */
export function Captcha({ siteKey, resetKey }: { siteKey: string | null; resetKey?: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const api = () => (window as unknown as { turnstile?: TurnstileApi }).turnstile;

  const mount = useCallback(() => {
    if (!siteKey || !box.current || widget.current || !api()) return;
    widget.current = api()!.render(box.current, { sitekey: siteKey, language: "es" });
  }, [siteKey]);

  useEffect(() => {
    mount();
    return () => {
      if (widget.current) api()?.remove(widget.current);
      widget.current = null;
    };
  }, [mount]);

  useEffect(() => {
    if (widget.current) api()?.reset(widget.current);
  }, [resetKey]);

  if (!siteKey) return null;
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={mount} />
      <div ref={box} />
    </>
  );
}
