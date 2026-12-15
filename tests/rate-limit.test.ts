import { beforeEach, describe, expect, it } from "vitest";
import { clientIp, limit } from "@/lib/rate-limit";
import { resetDb } from "./helpers";

beforeEach(resetDb);

describe("rate limit", () => {
  it("deja pasar hasta el máximo y frena el siguiente", async () => {
    const now = new Date("2026-01-01T12:00:00Z");
    const opts = { max: 3, windowSec: 60 };
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await limit("k", opts, now)).ok);
    expect(results).toEqual([true, true, true, false]);
    const blocked = await limit("k", opts, now);
    expect(blocked.retryAfterSec).toBe(60);
  });

  it("vuelve a contar desde cero al vencer la ventana", async () => {
    const now = new Date("2026-01-01T12:00:00Z");
    const opts = { max: 1, windowSec: 60 };
    expect((await limit("k", opts, now)).ok).toBe(true);
    expect((await limit("k", opts, now)).ok).toBe(false);
    expect((await limit("k", opts, new Date(now.getTime() + 61_000))).ok).toBe(true);
  });

  it("cada clave cuenta por separado", async () => {
    const opts = { max: 1, windowSec: 60 };
    expect((await limit("a", opts)).ok).toBe(true);
    expect((await limit("b", opts)).ok).toBe(true);
  });

  it("toma la primera IP de x-forwarded-for", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers())).toBe("sin-ip");
  });
});
