import { expect, it } from "vitest";
import { buildIcs } from "@/lib/ics";

it("el .ics escapa comas, punto y coma, barras y saltos de línea", () => {
  const start = new Date("2026-12-21T15:00:00Z");
  const ics = buildIcs({ id: "t1", title: "a;b,c", description: "x\\y\nz", location: "Online", start, end: start });
  expect(ics).toContain("SUMMARY:a\\;b\\,c\r\n");
  expect(ics).toContain("DESCRIPTION:x\\\\y\\nz\r\n");
  expect(ics).toContain("DTSTART:20261221T150000Z");
});
