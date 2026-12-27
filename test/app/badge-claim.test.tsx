import { beforeEach, describe, expect, test } from "bun:test";
import type { Me } from "../../src/app/context";
import { BadgeView, embedCode } from "../../src/app/routes/badge";
import { ClaimView } from "../../src/app/routes/claim";
import { html, page, text } from "../support/render";
import { castAndReveal, createWorld, liveLaunch, signInModerator, type World } from "../support/world";

const me: Me = { account: { id: "a1", provider: "github", display_name: "Ada", avatar_url: null, state: "active" }, unread_notices: 0, is_moderator: false };
const embed = embedCode("https://voto.test", "p1");
const bv = { me, name: "Acme", listingId: "p1", embed, imageUrl: "/badge/p1.svg" };
const cv = { me, listingId: "p1", name: "Acme", code: "voto-claim-abc", badgeCode: embed };

describe("SCR-09 Launch badge", () => {
  test("default: a preview, the code to copy, Copy and a check button (AC-27)", () => {
    const h = html(<BadgeView state="default" {...bv} />);
    expect(h).toContain('src="/badge/p1.svg"');
    expect(text(h)).toContain("While votes are sealed");
    expect(text(h)).toContain("Copy");
    expect(text(h)).toContain("Check my website");
    expect(h).toContain("&lt;img src=&quot;https://voto.test/badge/p1.svg&quot;");
    expect(text(h)).not.toMatch(/\d+ votes?\b|Rank #?\d/);
  });
  test("the revealed preview says it shows rank and date", () => {
    expect(text(html(<BadgeView state="default" {...bv} revealed />))).toContain("Shows rank and date");
  });
  test("embed code links this site only and carries no listing text", () => {
    expect(embed).toBe('<a href="https://voto.test/listings/p1"><img src="https://voto.test/badge/p1.svg" alt="Launching on Voto" width="220" height="48"></a>');
  });
  test("verifying: Spinner", () => {
    expect(text(html(<BadgeView state="verifying" {...bv} />))).toContain("Checking your website");
  });
  test("verified: success Banner and a Verified badge", () => {
    const t = text(html(<BadgeView state="verified" {...bv} />));
    expect(t).toContain("Badge found. Your listing is marked as verified.");
    expect(t).toContain("Verified");
  });
  test("not_found: warning with Try again", () => {
    const t = text(html(<BadgeView state="not_found" {...bv} />));
    expect(t).toContain("We could not find the badge on your site yet.");
    expect(t).toContain("Try again");
  });
});

describe("SCR-10 Claim listing", () => {
  test("default: both ways to prove it, the code and the badge code (AC-30)", () => {
    const h = html(<ClaimView state="default" {...cv} />);
    expect(text(h)).toContain("it never launches and takes no votes");
    expect(h).toContain('value="voto-claim-abc"');
    expect(text(h)).toContain("Check my website");
  });
  test("start: before a claim is started the page offers to start it, and shows no empty code (review 46)", () => {
    const h = html(<ClaimView state="default" {...cv} code={null} />);
    expect(text(h)).toContain("Start the claim");
    expect(text(h)).not.toContain("Check my website");
    expect(h).not.toContain('value=""');
  });
  test("yours: a listing the person already runs says so and offers the way on, no dead end (review 43)", () => {
    const h = html(<ClaimView state="yours" {...cv} />);
    expect(text(h)).toContain("You already run this listing.");
    expect(h).toContain('href="/submit/form?listing=p1"');
    expect(text(h)).not.toContain("Check my website");
  });
  test("checking: Spinner", () => {
    expect(text(html(<ClaimView state="checking" {...cv} />))).toContain("Checking your website");
  });
  test("claimed: success and a way on to the form", () => {
    const h = html(<ClaimView state="claimed" {...cv} />);
    expect(text(h)).toContain("You are now the Maker of this listing.");
    expect(h).toContain('href="/submit/form?listing=p1"');
  });
  test("proof_missing: warning with Try again", () => {
    expect(text(html(<ClaimView state="proof_missing" {...cv} />))).toContain("We could not find the claim code on your site yet.");
  });
  test("already_claimed: info, no claim form", () => {
    const t = text(html(<ClaimView state="already_claimed" {...cv} />));
    expect(t).toContain("This listing already has a Maker.");
    expect(t).not.toContain("Check my website");
  });
  test("banned: error with a link to the notice", () => {
    const h = html(<ClaimView state="banned" {...cv} />);
    expect(text(h)).toContain("Your account is banned, so it cannot claim listings.");
    expect(h).toContain('href="/me/notice"');
  });
});

describe("SCR-09 and SCR-10 through the loaders", () => {
  let w: World;
  beforeEach(() => {
    w = createWorld();
  });
  const seeded = async () => {
    const id = w.deps.newId();
    await w.repos.listings.create({
      id, product_key: `${id}.example.test`, maker_id: null, origin: "seed", name: "Seeded Tool", tagline: "t", website_url: `https://${id}.example.test`, app_store_url: null, logo_url: null,
      category: "tools", kind: "software", platforms: ["web"], pricing_model: "free", plans: [], free_trial_days: null, offer_text: null, offer_ends_on: null, pricing_url: null, refunds: null, source_repo: null,
    } as any, w.clock.now);
    return id;
  };
  const find = (site: string) => page(w, `/claim?site=${encodeURIComponent(site)}`);
  test("signed out goes to sign-in", async () => {
    const id = await seeded();
    expect((await page(w, `/claim/${id}`)).status).toBe(302);
    expect((await page(w, `/me/launches/${w.deps.newId()}/badge`)).status).toBe(302);
  });
  test("the badge page shows the Maker's own badge code; someone else gets 404 (AC-27)", async () => {
    const a = await liveLaunch(w);
    const p = await page(w, `/me/launches/${a.launchId}/badge`, a.maker.cookie);
    expect(p.status).toBe(200);
    expect(p.text).toContain("Launch badge for Maker Product");
    expect(p.html).toContain(`/badge/${a.listingId}.svg`);
    const other = await w.signIn();
    expect((await page(w, `/me/launches/${a.launchId}/badge`, other.cookie)).status).toBe(404);
  });
  test("after the reveal the preview says rank and date", async () => {
    const a = await liveLaunch(w);
    await castAndReveal(w, a.launchId, a.day, 2);
    expect((await page(w, `/me/launches/${a.launchId}/badge`, a.maker.cookie)).text).toContain("Shows rank and date");
  });
  test("opening the claim page changes nothing; the claim starts from the button, then the page shows the same code (AC-30, review 46)", async () => {
    const id = await seeded();
    const v = await w.signIn();
    const p = await page(w, `/claim/${id}`, v.cookie);
    expect(p.status).toBe(200);
    expect(p.text).toContain("Start the claim");
    expect(await w.repos.listings.pendingClaim(id, v.account.id)).toBeNull(); // a GET never writes
    await w.call("POST", `/api/v1/listings/${id}/claims`, { cookie: v.cookie });
    const again = await page(w, `/claim/${id}`, v.cookie);
    expect(again.html).toMatch(/value="voto-claim-[0-9a-f]{16}"/);
    expect(await w.repos.listings.pendingClaim(id, v.account.id)).not.toBeNull();
  });
  test("the person who already runs the listing is told so (review 43)", async () => {
    const a = await liveLaunch(w);
    expect((await page(w, `/claim/${a.listingId}`, a.maker.cookie)).text).toContain("You already run this listing.");
  });
  test("a listing that already has a Maker is already_claimed", async () => {
    const a = await liveLaunch(w);
    const v = await w.signIn();
    expect((await page(w, `/claim/${a.listingId}`, v.cookie)).text).toContain("This listing already has a Maker.");
  });
  test("a banned account is told it cannot claim", async () => {
    const a = await liveLaunch(w);
    await castAndReveal(w, a.launchId, a.day, 2);
    const caseId = w.deps.newId();
    await w.repos.moderation.createCase({ id: caseId, kind: "ban_review", launch_id: a.launchId, listing_id: a.listingId }, w.clock.now);
    const mod = await signInModerator(w);
    await w.call("POST", "/api/v1/mod/bans", { cookie: mod.cookie, body: { case_id: caseId, launch_id: a.launchId, evidence: "organized" } });
    const id = await seeded();
    expect((await page(w, `/claim/${id}`, a.maker.cookie)).text).toContain("Your account is banned, so it cannot claim listings.");
  });
  test("the finder opens the claim page of a listed website, however it is written (ADR-0019)", async () => {
    const id = await seeded();
    const own = (await w.repos.listings.get(id))!.website_url!;
    const host = new URL(own).hostname;
    for (const site of [own, host, `www.${host}`, `http://${host}/pricing?a=1`]) {
      const res = await find(site);
      expect(res.status, site).toBe(302);
      expect(res.headers.get("location"), site).toBe(`/claim/${id}`);
    }
  });
  test("the finder opens the launch form for a website that is not listed or is on a shared host", async () => {
    expect((await find("https://new.example/a?b=1&c=2")).headers.get("location")).toBe(`/submit?link=${encodeURIComponent("https://new.example/a?b=1&c=2")}`);
    expect((await find("github.com/a/b")).headers.get("location")).toBe(`/submit?link=${encodeURIComponent("https://github.com/a/b")}`);
  });
  test("the finder never leaves Voto: no website, or no web address, opens the plain launch page", async () => {
    for (const site of ["", "  ", "kiri", "javascript:alert(1)", "//"]) expect((await find(site)).headers.get("location"), site).toBe("/submit");
  });
  test("an unknown listing is 404", async () => {
    const v = await w.signIn();
    expect((await page(w, `/claim/${w.deps.newId()}`, v.cookie)).status).toBe(404);
  });
});
