// Crockford base32: no I, L, O or U.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const JOIN_CODE_LENGTH = 6;

// Identifier generation, not the Pick: the "no randomness" rule covers selection only.
export function createJoinCode(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(JOIN_CODE_LENGTH));
  // 256 is a multiple of 32, so masking is unbiased.
  return Array.from(bytes, (byte) => ALPHABET[byte & 31]).join("");
}

export function normaliseJoinCode(input: string): string | null {
  const code = input.trim().toUpperCase().replace(/[IL]/g, "1").replace(/O/g, "0");
  return new RegExp(`^[${ALPHABET}]{${JOIN_CODE_LENGTH}}$`).test(code) ? code : null;
}
