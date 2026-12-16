import { afterEach, describe, expect, it, vi } from "vitest";
import { form } from "./helpers";

async function load(withKeys: boolean) {
  vi.resetModules();
  if (withKeys) {
    vi.stubEnv("TURNSTILE_SITE_KEY", "site");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
  }
  return import("@/lib/captcha");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("captcha Turnstile", () => {
  it("sin claves no se exige", async () => {
    const { captchaSiteKey, verifyCaptcha } = await load(false);
    expect(captchaSiteKey).toBeNull();
    expect(await verifyCaptcha(form({}), "1.1.1.1")).toBe(true);
  });

  it("con claves rechaza si falta el token", async () => {
    const { verifyCaptcha } = await load(true);
    expect(await verifyCaptcha(form({}), "1.1.1.1")).toBe(false);
  });

  it("acepta solo si Cloudflare confirma", async () => {
    const { verifyCaptcha } = await load(true);
    const fetchMock = vi.fn(async () => Response.json({ success: true }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await verifyCaptcha(form({ "cf-turnstile-response": "tok" }), "1.1.1.1")).toBe(true);
    fetchMock.mockImplementationOnce(async () => Response.json({ success: false }));
    expect(await verifyCaptcha(form({ "cf-turnstile-response": "tok" }), "1.1.1.1")).toBe(false);
  });

  it("si Cloudflare no responde, rechaza", async () => {
    const { verifyCaptcha } = await load(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("sin red");
      }),
    );
    expect(await verifyCaptcha(form({ "cf-turnstile-response": "tok" }), "1.1.1.1")).toBe(false);
  });
});
