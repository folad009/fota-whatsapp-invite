/**
 * Password hashing for the Convex Auth Password provider.
 *
 * The library default (Scrypt in pure JS) runs inside the `auth:store`
 * mutation and exceeds Convex's 1s mutation limit. PBKDF2 via Web Crypto is
 * native and fast. Format: `pbkdf2-sha512$<iterations>$<saltB64>$<hashB64>`.
 */
const ALGORITHM = "pbkdf2-sha512";
const ITERATIONS = 210_000; // OWASP recommendation for PBKDF2-HMAC-SHA512
const SALT_BYTES = 16;
const HASH_BITS = 512;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function derive(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-512", salt, iterations },
    key,
    HASH_BITS,
  );
  return new Uint8Array(bits);
}

export async function hashSecret(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(password, salt, ITERATIONS);
  return [ALGORITHM, ITERATIONS, toBase64(salt), toBase64(hash)].join("$");
}

export async function verifySecret(
  password: string,
  stored: string,
): Promise<boolean> {
  const [algorithm, iterations, salt, hash] = stored.split("$");
  // Hashes in any other format (e.g. old Scrypt ones) are rejected; reset
  // those accounts with `users:setPasswordByEmail`.
  if (algorithm !== ALGORITHM || !iterations || !salt || !hash) {
    return false;
  }
  const expected = fromBase64(hash);
  const actual = await derive(password, fromBase64(salt), Number(iterations));
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}
