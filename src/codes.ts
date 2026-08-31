import { randomInt } from 'node:crypto';

// base62 alphabet: digits, uppercase, lowercase (62 symbols).
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

export const CODE_LENGTH = 7;
export const CODE_RE = /^[0-9A-Za-z]{7}$/;

// Generate a 7-character base62 code from the CSPRNG. randomInt draws uniformly
// over [0, ALPHABET.length) with rejection sampling internally, so there is no
// modulo bias. The code is never derived from the URL or a sequence, so repeated
// URLs get independent codes and issuance volume is not leaked.
export function generateCode(): string {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    out += ALPHABET[randomInt(ALPHABET.length)];
  }
  return out;
}
