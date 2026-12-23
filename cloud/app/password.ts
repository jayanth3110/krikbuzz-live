import { argon2id } from "@noble/hashes/argon2.js";
// PHC uses standard base64 without trailing padding.
const encode = (data: Uint8Array) =>
  btoa(String.fromCharCode(...data)).replace(/=+$/, "");
const decode = (text: string) =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

const options = { m: 19456, t: 2, p: 1, dkLen: 32 };
const prefix = "$argon2id$v=19$m=19456,t=2,p=1$";
export function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = argon2id(password, salt, options);
  return prefix + encode(salt) + "$" + encode(hash);
}
export function passwordMatches(password: string, stored: string) {
  if (!stored.startsWith(prefix)) return false;
  const [salt, expected] = stored.slice(prefix.length).split("$");
  return crypto.subtle.timingSafeEqual(
    argon2id(password, decode(salt), options),
    decode(expected),
  );
}
