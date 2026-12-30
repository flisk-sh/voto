import { beforeEach, describe, expect, test } from "bun:test";
import { CLAIM_TTL_MS } from "../../src/api/claims";
import { aListing } from "../fixtures";
import { expectContract } from "../support/contract";
import { createWorld, liveLaunch, type World } from "../support/world";

let w: World;
beforeEach(() => {
  w = createWorld();
});

async function seeded() {
  const id = w.deps.newId();
  await w.repos.listings.create({ ...aListing({ id, origin: "seed" }), product_key: `${id}.example.test`, website_url: `https://${id}.example.test` }, w.clock.now);
  return id;
}
const start = (cookie: string | undefined, id: string) => w.call("POST", `/api/v1/listings/${id}/claims`, { cookie });
const metaOf = (code: string) => `<meta name="voto-claim" content="${code}">`;
const check = (cookie: string | undefined, id: string) => w.call("POST", `/api/v1/claims/${id}/check`, { cookie });

describe("claims (AC-30)", () => {
  test("start: a pending claim with a code; asking again returns the same open claim", async () => {
    const id = await seeded();
    const m = await w.signIn();
    const a = await expectContract("startClaim", await start(m.cookie, id), 201);
    expect(a).toMatchObject({ listing_id: id, state: "pending" });
    expect(a.code.length).toBeGreaterThan(10);
    expect((await expectContract("startClaim", await start(m.cookie, id), 201)).id).toBe(a.id);
  });
  test("check with the code on the site: the caller becomes the Maker and gets a notice", async () => {
    const id = await seeded();
    const m = await w.signIn();
    const c: any = await (await start(m.cookie, id)).json();
    w.pages[`https://${id}.example.test`] = `<meta name="voto-claim" content="${c.code}">`;
    const done = await expectContract("checkClaim", await check(m.cookie, c.id), 200);
    expect(done.state).toBe("claimed");
    expect((await w.repos.listings.get(id))!.maker_id).toBe(m.account.id);
    expect((await w.repos.notices.unread(m.account.id)).some((n) => n.kind === "claimed")).toBe(true);
  });
  test("R28: the badge image on the site does not prove a claim (anyone can print its link in a comment); the badge check is a separate thing", async () => {
    const id = await seeded();
    const m = await w.signIn();
    const c: any = await (await start(m.cookie, id)).json();
    w.pages[`https://${id}.example.test`] = `<img src="/badge/${id}.svg">`;
    expect((await expectContract("checkClaim", await check(m.cookie, c.id), 409)).code).toBe("claim.proof_missing");
  });
  test("no proof on the site: 409 claim.proof_missing and nothing changes", async () => {
    const id = await seeded();
    const m = await w.signIn();
    const c: any = await (await start(m.cookie, id)).json();
    w.pages[`https://${id}.example.test`] = "<p>nope</p>";
    expect((await expectContract("checkClaim", await check(m.cookie, c.id), 409)).code).toBe("claim.proof_missing");
    expect((await w.repos.listings.get(id))!.maker_id).toBeNull();
  });
  test("an expired claim is marked expired, 409, and a new code is made on the next start", async () => {
    const id = await seeded();
    const m = await w.signIn();
    const c: any = await (await start(m.cookie, id)).json();
    w.clock.now += CLAIM_TTL_MS + 1000;
    w.pages[`https://${id}.example.test`] = `<meta name="voto-claim" content="${c.code}">`;
    await expectContract("checkClaim", await check(m.cookie, c.id), 409);
    expect((await w.repos.listings.getClaim(c.id))!.state).toBe("expired");
    const next = await expectContract("startClaim", await start(m.cookie, id), 201);
    expect(next.id).not.toBe(c.id);
    expect(next.code).not.toBe(c.code);
  });
  test("the Maker cannot claim their own listing again: 409 listing.already_claimed", async () => {
    const { listingId, maker } = await liveLaunch(w);
    expect((await expectContract("startClaim", await start(maker.cookie, listingId), 409)).code).toBe("listing.already_claimed");
  });
  test("whoever proves the website takes a listing somebody else submitted, with its launches (ADR-0022)", async () => {
    const { listingId, launchId, maker } = await liveLaunch(w);
    const real = await w.signIn();
    const c: any = await expectContract("startClaim", await start(real.cookie, listingId), 201);
    const l = (await w.repos.listings.get(listingId))!;
    w.pages[l.website_url!] = metaOf(c.code);
    await expectContract("checkClaim", await check(real.cookie, c.id), 200);
    expect((await w.repos.listings.get(listingId))!.maker_id).toBe(real.account.id);
    expect((await w.repos.launches.get(launchId))!.maker_id).toBe(real.account.id);
    expect(w.d1.raw.query("select kind from notice where account_id = ?").all(maker.account.id)).toEqual([{ kind: "claimed" }]);
  });
  test("401 anonymous, 403 banned (OQ-API-1, built as the contract says), 404 unknown listing or someone else's claim", async () => {
    const id = await seeded();
    await expectContract("startClaim", await start(undefined, id), 401);
    const banned = await w.signIn();
    w.d1.raw.run("update account set state = 'banned' where id = ?", [banned.account.id]);
    await expectContract("startClaim", await start(banned.cookie, id), 403);
    const m = await w.signIn();
    await expectContract("startClaim", await start(m.cookie, w.deps.newId()), 404);
    const c: any = await (await start(m.cookie, id)).json();
    const other = await w.signIn();
    await expectContract("checkClaim", await check(other.cookie, c.id), 404);
  });
});

// Review major 27: a proof counts only on a page the claimant controls, and only one person wins a claim.
describe("proof must come from the listing's own website (review 27)", () => {
  const page = (url: string, text: string) => ({ ok: true as const, url, status: 200, text, contentType: "text/html" });

  test("a page that redirects to another host does not prove a claim", async () => {
    const id = await seeded();
    const m = await w.signIn();
    const c: any = await (await start(m.cookie, id)).json();
    w.pages[`https://${id}.example.test`] = page("https://elsewhere.example/hello", metaOf(c.code));
    expect((await expectContract("checkClaim", await check(m.cookie, c.id), 409)).code).toBe("claim.proof_missing");
    expect((await w.repos.listings.get(id))!.maker_id).toBeNull();
  });
  test("the same site under www, after a redirect, still counts", async () => {
    const id = await seeded();
    const m = await w.signIn();
    const c: any = await (await start(m.cookie, id)).json();
    w.pages[`https://${id}.example.test`] = page(`https://www.${id}.example.test/home`, metaOf(c.code));
    await expectContract("checkClaim", await check(m.cookie, c.id), 200);
  });
  test("R28: the code in the page text proves nothing (a comment or a reflected search can print it); the meta tag or /.well-known/voto.txt does", async () => {
    const id = await seeded();
    const m = await w.signIn();
    const c: any = await (await start(m.cookie, id)).json();
    w.pages[`https://${id}.example.test`] = `<p>Comment by a stranger: ${c.code}</p><meta name="description" content="${c.code}"><meta name="voto-claim" content="other-code">`;
    expect((await expectContract("checkClaim", await check(m.cookie, c.id), 409)).code).toBe("claim.proof_missing");
    w.pages[`https://${id}.example.test/.well-known/voto.txt`] = `hello\n${c.code}\n`;
    await expectContract("checkClaim", await check(m.cookie, c.id), 200);
  });
  test("a listing with only an app store page cannot be proven from that page (it shows user reviews)", async () => {
    const id = w.deps.newId();
    await w.repos.listings.create({ ...aListing({ id, origin: "seed" }), product_key: `store-${id}`, website_url: null, app_store_url: `https://apps.example.test/app/${id}` }, w.clock.now);
    const m = await w.signIn();
    const c: any = await (await start(m.cookie, id)).json();
    w.pages[`https://apps.example.test/app/${id}`] = `<p>a review that says ${c.code}</p>`;
    expect((await expectContract("checkClaim", await check(m.cookie, c.id), 409)).code).toBe("claim.proof_missing");
  });
  test("two people with open claims: the one who proves the website last holds it", async () => {
    const id = await seeded();
    const a = await w.signIn();
    const b = await w.signIn();
    const ca: any = await (await start(a.cookie, id)).json();
    const cb: any = await (await start(b.cookie, id)).json();
    w.pages[`https://${id}.example.test`] = `${metaOf(ca.code)}${metaOf(cb.code)}`;
    await expectContract("checkClaim", await check(a.cookie, ca.id), 200);
    await expectContract("checkClaim", await check(b.cookie, cb.id), 200);
    expect((await w.repos.listings.get(id))!.maker_id).toBe(b.account.id);
  });
  test("the badge check is held to the same rule", async () => {
    const { listingId, maker } = await liveLaunch(w);
    const l = (await w.repos.listings.get(listingId))!;
    w.pages[l.website_url!] = page("https://elsewhere.example/", `<img src="/badge/${listingId}.svg">`);
    const res = await w.call("POST", `/api/v1/listings/${listingId}/badge-verification`, { cookie: maker.cookie });
    expect(res.status).toBe(409);
    expect((await w.repos.listings.get(listingId))!.badge_verified_at).toBeNull();
  });
});
