// A test key pair for login.flisk.si: tokens are signed with the private half, the Worker checks them with the public half.
const b64u = (b: ArrayBuffer | Uint8Array) => Buffer.from(b as ArrayBuffer).toString("base64url");
const keys = (await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"])) as CryptoKeyPair;
export const LOGIN_PUBLIC_KEY = b64u((await crypto.subtle.exportKey("raw", keys.publicKey)) as ArrayBuffer);

/** A token like login.flisk.si makes: "<payload>.<signature>". `claims` override login, id, aud and exp. */
export async function loginToken(claims: Record<string, unknown> = {}, aud = "https://voto.test", now = Date.now()): Promise<string> {
  const payload = b64u(new TextEncoder().encode(JSON.stringify({ login: "ada", id: 1234, aud, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 60, ...claims })));
  return `${payload}.${b64u(await crypto.subtle.sign("Ed25519", keys.privateKey, new TextEncoder().encode(payload)))}`;
}
