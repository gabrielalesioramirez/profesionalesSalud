import bcrypt from "bcryptjs";

/** Costo de bcrypt: 12 rondas (≈250 ms por hash en un servidor típico). */
export const BCRYPT_COST = 12;

export function hashPassword(plain: string) {
  return bcrypt.hash(plain, BCRYPT_COST);
}

// Hash fijo para comparar cuando el usuario no existe: así el tiempo de respuesta
// no revela qué emails tienen cuenta.
const DUMMY_HASH = "$2b$12$TQC5nia8ex5OgNT5LzGey.KwDjZx4vCP0CfULc6J/dQk1fk/auxpe";

export async function verifyPassword(plain: string, hash: string | null | undefined) {
  const ok = await bcrypt.compare(plain, hash ?? DUMMY_HASH);
  return Boolean(hash) && ok;
}
