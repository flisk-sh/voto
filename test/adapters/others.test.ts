import { describe, expect, test } from "bun:test";
import { readPrices, structuredPlans } from "../../src/adapters/ai/price-reader";
import { auth, identityOf } from "../../src/adapters/login/session";
import { sendMail } from "../../src/adapters/mail/send";
import { verifyTurnstile } from "../../src/adapters/turnstile/verify";
import { verifyLoginToken } from "../../src/flisk-session.js";

const b64 = (o: unknown) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
// The real login.flisk.si token (its src/token.js): "<payload>.<signature>", base64url, Ed25519, payload { login, id, aud, iat, exp }.
async function keys() {
  const pair = (await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"])) as CryptoKeyPair;
  return { pair, pub: Buffer.from(await crypto.subtle.exportKey("raw", pair.publicKey) as ArrayBuffer).toString("base64url") };
}
async function loginToken(claims: object, priv: CryptoKey) {
  const body = b64(claims);
  return `${body}.${Buffer.from(await crypto.subtle.sign("Ed25519", priv, new TextEncoder().encode(body))).toString("base64url")}`;
}
const NOW = 1_800_000_000_000;
const AUD = "https://voto.flisk.si";
const good = { login: "ada", id: 123, aud: AUD, iat: Math.floor(NOW / 1000) - 5, exp: Math.floor(NOW / 1000) + 55 };

describe("login adapter (ADR-0007, the real login.flisk.si contract, checked by the shared src/flisk-session.js)", () => {
  test("a good token gives the GitHub identity: the picture is GitHub's own address for the number", async () => {
    const k = await keys();
    const person = await verifyLoginToken(await loginToken(good, k.pair.privateKey), k.pub, AUD, NOW);
    expect(person).toEqual({ login: "ada", id: 123 });
    expect(identityOf(person!, NOW)).toEqual({
      provider: "github", provider_user_id: "123", display_name: "ada", avatar_url: "https://avatars.githubusercontent.com/u/123?v=4", email: null, provider_created_at: NOW,
    });
  });
  test("the token has no account creation date unless login adds one, so trust rests on Voto activity (age 0); a created_at claim is used when present", async () => {
    const k = await keys();
    const created = NOW - 1000 * 86_400_000;
    const person = await verifyLoginToken(await loginToken({ ...good, created_at: new Date(created).toISOString() }, k.pair.privateKey), k.pub, AUD, NOW);
    expect(identityOf(person!, NOW).provider_created_at).toBe(created);
    const bad = await verifyLoginToken(await loginToken({ ...good, created_at: "not a date" }, k.pair.privateKey), k.pub, AUD, NOW);
    expect(identityOf(bad!, NOW).provider_created_at).toBe(NOW);
    expect(identityOf({ login: "ada", id: 1, createdAt: new Date(NOW + 86_400_000).toISOString() }, NOW).provider_created_at).toBe(NOW); // not in the future
  });
  test("expired, made for another site, signed by another key, malformed or without a numeric id: no person", async () => {
    const k = await keys();
    const other = await keys();
    const bad = [
      await loginToken({ ...good, exp: Math.floor(NOW / 1000) - 1 }, k.pair.privateKey),
      await loginToken({ ...good, aud: "https://grow.flisk.si" }, k.pair.privateKey),
      await loginToken(good, other.pair.privateKey),
      await loginToken({ ...good, id: "123" }, k.pair.privateKey),
      await loginToken({ ...good, login: 5 }, k.pair.privateKey),
      "garbage", "a.b.c", "",
    ];
    for (const t of bad) expect(await verifyLoginToken(t, k.pub, AUD, NOW), t.slice(0, 20)).toBeNull();
    expect(await verifyLoginToken(await loginToken(good, k.pair.privateKey), "", AUD, NOW)).toBeNull();
  });
  test("session cookie: issue and read, tampering and expiry rejected", async () => {
    const env = { PUBLIC_ORIGIN: AUD, SESSION_SECRET: "dev-session-secret" };
    const c = await auth.cookie(env, { login: "ada", id: 123 }, NOW);
    expect(c).toMatch(/^__Host-flisk_voto=/);
    expect(c).toMatch(/HttpOnly/); expect(c).toMatch(/Secure/); expect(c).toMatch(/SameSite=Lax/); expect(c).toMatch(/Path=\//); expect(c).not.toMatch(/Domain=/i);
    const request = (cookie: string) => new Request(AUD, { headers: { cookie } });
    const pair = c.split(";")[0]!;
    expect(await auth.read(request(pair), env, NOW + 1000)).toEqual({ login: "ada", id: 123, since: Math.floor(NOW / 1000) * 1000 });
    expect(await auth.read(request(`${pair}x`), env, NOW)).toBeNull();
    expect(await auth.read(request(pair), { ...env, SESSION_SECRET: "wrong-secret" }, NOW)).toBeNull();
    expect(await auth.read(request(pair), { ...env, PUBLIC_ORIGIN: "https://grow.flisk.si" }, NOW)).toBeNull();
    expect(await auth.read(request(pair), env, NOW + 31 * 86_400_000)).toBeNull();
    expect(await auth.read(request(""), env, NOW)).toBeNull();
  });
});

describe("turnstile adapter (ADR-0006)", () => {
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
  test("passed and failed are signals", async () => {
    expect(await verifyTurnstile("tok", "secret", { fetch: async () => json({ success: true }) })).toEqual({ ok: true });
    expect(await verifyTurnstile("tok", "secret", { fetch: async () => json({ success: false }) })).toEqual({ ok: false });
  });
  test("a missing token, an unreachable service or garbage is ok:false, never an error", async () => {
    expect(await verifyTurnstile("", "s", { fetch: async () => json({ success: true }) })).toEqual({ ok: false });
    expect(await verifyTurnstile("t", "s", { fetch: async () => { throw new Error("down"); } })).toEqual({ ok: false });
    expect(await verifyTurnstile("t", "s", { fetch: async () => new Response("<html>", { status: 502 }) })).toEqual({ ok: false });
  });
  test("sends the secret and token to siteverify", async () => {
    let body = "";
    await verifyTurnstile("tok-1", "sec-1", { fetch: async (u, i) => { body = String(i!.body); expect(String(u)).toContain("challenges.cloudflare.com/turnstile/v0/siteverify"); return json({ success: true }); } });
    expect(body).toContain("secret=sec-1"); expect(body).toContain("response=tok-1");
  });
});

describe("mail adapter (ADR-0012)", () => {
  test("sends and reports sent", async () => {
    let seen: any;
    const r = await sendMail({ to: "m@example.test", kind: "ban", subject: "Your account", body: "text" }, { key: "k", from: "voto@example.test", fetch: async (_u, i) => { seen = { h: new Headers(i!.headers), b: JSON.parse(String(i!.body)) }; return new Response("{}", { status: 200 }); } });
    expect(r).toEqual({ sent: true });
    expect(seen.h.get("authorization")).toBe("Bearer k");
    expect(seen.b.to).toEqual(["m@example.test"]);
  });
  test("a down service or a missing key is not sent and never throws", async () => {
    expect(await sendMail({ to: "m@example.test", kind: "ban", subject: "s", body: "b" }, { key: "k", from: "f", fetch: async () => new Response("no", { status: 500 }) })).toEqual({ sent: false });
    expect(await sendMail({ to: "m@example.test", kind: "ban", subject: "s", body: "b" }, { key: "k", from: "f", fetch: async () => { throw new Error("x"); } })).toEqual({ sent: false });
    expect(await sendMail({ to: "m@example.test", kind: "ban", subject: "s", body: "b" }, { key: "", from: "f", fetch: async () => new Response("{}") })).toEqual({ sent: false });
  });
  test("only the four Maker kinds and operational alerts are sent; others are refused", async () => {
    const r = await sendMail({ to: "m@example.test", kind: "claimed" as any, subject: "s", body: "b" }, { key: "k", from: "f", fetch: async () => new Response("{}") });
    expect(r).toEqual({ sent: false });
  });
});

describe("price reader (ADR-0010)", () => {
  const ld = (o: unknown) => `<html><script type="application/ld+json">${JSON.stringify(o)}</script></html>`;
  test("structured data first: JSON-LD offers", () => {
    const plans = structuredPlans(ld({ "@type": "Product", offers: [{ "@type": "Offer", name: "Pro", price: "9.00", priceCurrency: "USD" }, { "@type": "Offer", name: "Team", price: 29, priceCurrency: "eur" }] }));
    expect(plans).toEqual([{ name: "Pro", amount_minor: 900, currency: "USD", billing_period: "month" }, { name: "Team", amount_minor: 2900, currency: "EUR", billing_period: "month" }]);
  });
  test("a single offer object and a graph", () => {
    expect(structuredPlans(ld({ "@graph": [{ "@type": "SoftwareApplication", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } }] }))).toEqual([{ name: "Standard", amount_minor: 0, currency: "USD", billing_period: "month" }]);
  });
  test("no structured data gives nothing; broken JSON does not throw", () => {
    expect(structuredPlans("<html>no</html>")).toEqual([]);
    expect(structuredPlans('<script type="application/ld+json">{oops</script>')).toEqual([]);
  });
  test("falls back to the model and validates its answer", async () => {
    const ai = { run: async () => ({ response: '{"plans":[{"name":"Pro","amount_minor":1200,"currency":"USD","billing_period":"month"}]}' }) };
    const r = await readPrices("<p>Pro $12/mo</p>", ai);
    expect(r).toEqual({ source: "ai", plans: [{ name: "Pro", amount_minor: 1200, currency: "USD", billing_period: "month" }] });
  });
  test("a model that answers in choices is read too", async () => {
    const content = '{"plans":[{"name":"Pro","amount_minor":1200,"currency":"USD","billing_period":"month"}]}';
    expect((await readPrices("<p>Pro $12/mo</p>", { run: async () => ({ choices: [{ message: { content } }] }) }))?.plans[0]?.amount_minor).toBe(1200);
  });
  test("a bad model answer gives nothing and never throws", async () => {
    for (const response of ["sorry I cannot", '{"plans":[{"name":"x","amount_minor":"free"}]}', '{"plans":"none"}', "", '{"plans":[]}'])
      expect(await readPrices("<p>x</p>", { run: async () => ({ response }) })).toBeNull();
    expect(await readPrices("<p>x</p>", { run: async () => { throw new Error("quota"); } })).toBeNull();
  });
  test("the model gets room for ten plans", async () => {
    let asked: { max_tokens?: number } = {};
    await readPrices("<p>x</p>", { run: async (_m, input) => { asked = input; return { response: '{"plans":[]}' }; } });
    expect(asked.max_tokens).toBeGreaterThanOrEqual(1000);
  });
  test("words without JSON are no price and no error; an empty or cut answer is an error that says so", async () => {
    const log = console.error, lines: string[] = [];
    console.error = (...a: unknown[]) => { lines.push(a.join(" ")); };
    try {
      for (const response of ["No price is stated.", "", '{"plans":[{"name":"Pro",']) expect(await readPrices("<p>x</p>", { run: async () => ({ response }) })).toBeNull();
    } finally { console.error = log; }
    expect(lines).toEqual(["prices were not read by Workers AI: the answer was empty", "prices were not read by Workers AI: the answer stopped inside its JSON"]);
  });
  test("structured data wins and the model is not called", async () => {
    let called = false;
    const r = await readPrices(ld({ "@type": "Offer", price: "5", priceCurrency: "USD" }), { run: async () => { called = true; return { response: "{}" }; } });
    expect(r?.source).toBe("structured");
    expect(called).toBe(false);
  });
});
