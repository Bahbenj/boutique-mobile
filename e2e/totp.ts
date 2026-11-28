import { createHmac } from "node:crypto";

/**
 * Code à 6 chiffres (TOTP, RFC 6238 : SHA-1, 30 secondes), comme Google
 * Authenticator, à partir de la clé affichée à l'activation (base 32).
 */
export function totp(secret: string, at = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.replace(/[\s=]/g, "").toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** Un code différent du précédent : attend la fenêtre de 30 s suivante si besoin. */
export async function freshCode(secret: string, previous?: string) {
  let code = totp(secret);
  while (code === previous) {
    await new Promise((r) => setTimeout(r, 1000));
    code = totp(secret);
  }
  return code;
}
