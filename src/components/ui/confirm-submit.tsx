"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "./button";

/** Botón de envío que pide confirmación antes de una acción destructiva. */
export function ConfirmSubmit({
  message,
  children,
  ...props
}: ComponentProps<typeof Button> & { message: string }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      disabled={pending}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
      {...props}
    >
      {pending ? "…" : children}
    </Button>
  );
}
