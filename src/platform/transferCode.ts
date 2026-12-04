/** Short save transfer codes (issue #365): shared by the game and infra/transfer-worker, so both agree on the format.
 *  Six characters from an alphabet without look-alikes (no 0 O 1 I L), shown as XXX-XXX; about 887 million codes. */

export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LENGTH = 6;
/** How long a code stays valid. It can be redeemed any number of times until then (a load can fail on a weak signal). */
export const CODE_TTL_S = 30 * 60;

/** Uppercases and keeps only letters and digits, so whatever a chat app or terminal pasted around the code (dashes, box
 *  lines, quotes, dots) does not matter. Returns null unless exactly CODE_LENGTH characters of the alphabet are left. */
export function normalizeCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== CODE_LENGTH) return null;
  for (const c of code) if (!CODE_ALPHABET.includes(c)) return null;
  return code;
}

/** XXX-XXX, the way the code is shown to the player. */
export const formatCode = (code: string) => `${code.slice(0, 3)}-${code.slice(3)}`;

/** A uniformly random code. Rejection sampling keeps every character equally likely. */
export function randomCode(random: (bytes: Uint8Array) => Uint8Array = b => crypto.getRandomValues(b)): string {
  const n = CODE_ALPHABET.length;
  const limit = 256 - (256 % n);
  let out = '';
  while (out.length < CODE_LENGTH) {
    for (const b of random(new Uint8Array(16))) {
      if (b < limit && out.length < CODE_LENGTH) out += CODE_ALPHABET[b % n];
    }
  }
  return out;
}
