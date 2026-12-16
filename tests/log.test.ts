import type { ErrorEvent } from "@sentry/nextjs";
import { expect, it } from "vitest";
import { scrubEvent } from "@/lib/log";

it("lo que sale a Sentry no lleva pedido, usuario, emails ni teléfonos", () => {
  const event = {
    type: undefined,
    message: "falló lucia@test.test",
    user: { email: "lucia@test.test" },
    request: { url: "https://x.test/restablecer?token=abc", cookies: { s: "1" } },
    exception: { values: [{ type: "Error", value: "550 <lucia@test.test> +54 351 612-3344 rechazado" }] },
  } as ErrorEvent;
  const out = scrubEvent(event);
  expect(out.user).toBeUndefined();
  expect(out.request).toBeUndefined();
  expect(out.message).toBe("falló [email]");
  expect(out.exception!.values![0]!.value).toBe("550 <[email]> [número] rechazado");
});
