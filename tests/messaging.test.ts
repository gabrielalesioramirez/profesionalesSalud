import { expect, it } from "vitest";
import { toWhatsAppNumber } from "@/lib/messaging";

it.each([
  ["+54 351 612-3344", "5493516123344"],
  ["+54 9 351 612-3344", "5493516123344"],
  ["0054 351 6123344", "5493516123344"],
  ["(0351) 612-3344", "5493516123344"],
  ["351 6123344", "5493516123344"],
  // Con el 15 de los celulares, con áreas de 2, 3 y 4 dígitos.
  ["011 15 2345-6789", "5491123456789"],
  ["0351 15 612-3344", "5493516123344"],
  ["3543 15 612345", "5493543612345"],
  ["+54 351 15 612-3344", "5493516123344"],
  // Un 15 que es parte del número no se toca.
  ["351 156-1234", "5493511561234"],
  // Otros países.
  ["+598 99 123 456", "59899123456"],
  ["00 55 11 91234-5678", "5511912345678"],
])("toWhatsAppNumber(%s) → %s", (input, expected) => expect(toWhatsAppNumber(input)).toBe(expected));
