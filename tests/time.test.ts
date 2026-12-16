import { describe, expect, it } from "vitest";
import {
  addDays,
  addMinutes,
  dateKeyToDate,
  formatDateTime,
  formatShortDate,
  isDateKey,
  isTimeKey,
  minutesToTime,
  startOfWeek,
  timeToMinutes,
  toDateKey,
  toTimeKey,
  weekdayOf,
  zonedDate,
} from "@/lib/time";

// El consultorio de ejemplo está en Argentina (UTC-3, sin horario de verano).
describe("zona horaria", () => {
  it("a la noche, en UTC ya es el día siguiente pero en el consultorio no", () => {
    const night = new Date("2026-03-10T01:30:00Z");
    expect(toDateKey(night)).toBe("2026-03-09");
    expect(toTimeKey(night)).toBe("22:30");
    expect(formatDateTime(night)).toMatch(/lunes.* 9 de marzo, 22:30 h/);
  });

  it("el día cambia justo a la medianoche local, también a fin de año", () => {
    expect(toDateKey(new Date("2026-01-01T02:59:59Z"))).toBe("2025-12-31");
    expect(toDateKey(new Date("2026-01-01T03:00:00Z"))).toBe("2026-01-01");
    expect(toTimeKey(new Date("2026-01-01T03:00:00Z"))).toBe("00:00");
  });

  it("zonedDate va y vuelve sin correrse", () => {
    const d = zonedDate("2026-03-09", "22:30");
    expect(d.toISOString()).toBe("2026-03-10T01:30:00.000Z");
    expect([toDateKey(d), toTimeKey(d)]).toEqual(["2026-03-09", "22:30"]);
  });

  it("formatear un día suelto no lo corre al anterior", () => {
    expect(toDateKey(dateKeyToDate("2026-03-01"))).toBe("2026-03-01");
    expect(formatShortDate(dateKeyToDate("2026-03-01"))).toMatch(/dom.* 1 mar/);
  });
});

describe("cuentas con días y horas", () => {
  it("addDays cruza meses, años y bisiestos", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("la semana empieza el lunes, y el domingo pertenece a la que termina", () => {
    expect(weekdayOf("2026-03-08")).toBe(0);
    expect(startOfWeek("2026-03-08")).toBe("2026-03-02");
    expect(startOfWeek("2026-03-09")).toBe("2026-03-09");
    expect(startOfWeek("2026-03-11")).toBe("2026-03-09");
  });

  it("minutos y horas", () => {
    expect(timeToMinutes("08:05")).toBe(485);
    expect(minutesToTime(485)).toBe("08:05");
    expect(addMinutes(new Date("2026-03-09T23:50:00Z"), 20).toISOString()).toBe("2026-03-10T00:10:00.000Z");
  });
});

describe("validación de lo que llega por la URL", () => {
  it.each(["2026-03-09", "2028-02-29"])("acepta %s", (v) => expect(isDateKey(v)).toBe(true));
  it.each(["2026-02-30", "2027-02-29", "2026-13-01", "2026-3-9", "09/03/2026", "", undefined])(
    "rechaza el día %s",
    (v) => expect(isDateKey(v)).toBe(false),
  );
  it("horas", () => {
    expect(["00:00", "23:59"].every(isTimeKey)).toBe(true);
    expect(["24:00", "9:00", "10:60", "", undefined].some(isTimeKey)).toBe(false);
  });
});
