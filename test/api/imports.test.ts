import { beforeEach, describe, expect, test } from "bun:test";
import { expectContract } from "../support/contract";
import { createWorld, type World } from "../support/world";

let w: World;
beforeEach(() => {
  w = createWorld();
});
const imp = (cookie: string | undefined, url: string) => w.call("POST", "/api/v1/imports", { cookie, body: { url } });

const SITE = `<html><head><title>Acme Notes</title><meta property="og:description" content="Notes that sync &amp; stay private"><meta property="og:image" content="/logo.png"></head>
<body><a href="/pricing">Pricing</a></body></html>`;
const PRICING_LD = `<script type="application/ld+json">{"@type":"Product","offers":{"@type":"Offer","price":"9","priceCurrency":"USD","name":"Pro"}}</script>`;

describe("importFromLink (AC-25, AC-26)", () => {
  test("AC-25: fills the fields from the page and marks each as imported; nothing is saved", async () => {
    w.pages["https://acme.example.test/"] = SITE;
    w.pages["https://acme.example.test/pricing"] = PRICING_LD;
    const m = await w.signIn();
    const body = await expectContract("importFromLink", await imp(m.cookie, "https://acme.example.test/"), 200);
    expect(body.fields).toMatchObject({ name: "Acme Notes", tagline: "Notes that sync & stay private", logo_url: "https://acme.example.test/logo.png", website_url: "https://acme.example.test/", platforms: ["web"], pricing_model: "subscription", pricing_url: "https://acme.example.test/pricing" });
    expect(body.fields.plans).toEqual([{ name: "Pro", amount_minor: 900, currency: "USD", billing_period: "month" }]);
    expect(body.price_source).toBe("structured");
    for (const f of ["name", "tagline", "logo_url", "platforms", "plans", "pricing_model"]) expect(body.imported).toContain(f);
    expect(await w.repos.listings.getByProductKey("acme.example.test")).toBeNull();
  });
  test("an app store page fills the store link and the ios platform", async () => {
    w.pages["https://apps.apple.com/us/app/acme/id1"] = `<title>Acme</title><meta name="description" content="An app">`;
    const m = await w.signIn();
    const body = await expectContract("importFromLink", await imp(m.cookie, "https://apps.apple.com/us/app/acme/id1"), 200);
    expect(body.fields).toMatchObject({ app_store_url: "https://apps.apple.com/us/app/acme/id1", platforms: ["ios"], kind: "app" });
    expect(body.fields.website_url).toBeUndefined();
  });
  test("a source repo page is kept as the source repo", async () => {
    w.pages["https://github.com/acme/notes"] = "<title>acme/notes</title>";
    const m = await w.signIn();
    const body = await expectContract("importFromLink", await imp(m.cookie, "https://github.com/acme/notes"), 200);
    expect(body.fields.source_repo).toBe("https://github.com/acme/notes");
  });
  test("no pricing page is not an error: the price fields stay empty", async () => {
    w.pages["https://acme.example.test/"] = "<title>Acme</title>";
    const m = await w.signIn();
    const body = await expectContract("importFromLink", await imp(m.cookie, "https://acme.example.test/"), 200);
    expect(body.fields.plans).toBeUndefined();
    expect(body.price_source).toBeNull();
  });
  test("a price the AI reader found is returned as imported", async () => {
    w.pages["https://acme.example.test/"] = SITE;
    w.pages["https://acme.example.test/pricing"] = "<p>Pro is $9 a month</p>";
    w.ai = { run: async () => ({ response: '{"plans":[{"name":"Pro","amount_minor":900,"currency":"USD","billing_period":"month"}]}' }) };
    const m = await w.signIn();
    const body = await expectContract("importFromLink", await imp(m.cookie, "https://acme.example.test/"), 200);
    expect(body.price_source).toBe("ai");
    expect(body.imported).toContain("plans");
  });
  test("AC-26: an unreadable page is 422 import.unreadable and the link is kept", async () => {
    const m = await w.signIn();
    const body = await expectContract("importFromLink", await imp(m.cookie, "https://gone.example.test/"), 422);
    expect(body).toMatchObject({ code: "import.unreadable", details: { website_url: "https://gone.example.test/" } });
  });
  test("AC-26: a request is never made to a private address", async () => {
    const real = (await import("../../src/adapters/fetcher/guarded-fetch")).createGuardedFetcher({ fetch: async () => { throw new Error("must not be called"); } });
    expect(await real.fetchPublic("http://169.254.169.254/latest")).toEqual({ ok: false, reason: "blocked" });
  });
  test("401 without a session and 422 for a missing link", async () => {
    await expectContract("importFromLink", await imp(undefined, "https://acme.example.test/"), 401);
    const m = await w.signIn();
    await expectContract("importFromLink", await w.call("POST", "/api/v1/imports", { cookie: m.cookie, body: {} }), 422);
  });
  test("the import fits the 5 s budget when the fakes answer fast: at most 2 outside pages are read", async () => {
    w.pages["https://acme.example.test/"] = SITE;
    w.pages["https://acme.example.test/pricing"] = PRICING_LD;
    const m = await w.signIn();
    const t = performance.now();
    await imp(m.cookie, "https://acme.example.test/");
    expect(performance.now() - t).toBeLessThan(1000);
    expect(w.fetcherFor!.calls).toHaveLength(2);
  });
});

describe("import never makes a shared host the product's website (review blocker 4, major 14)", () => {
  const cases: [string, string, string][] = [
    ["a source repo", "https://github.com/alice/one", "<title>alice/one</title>"],
    ["a package", "https://www.npmjs.com/package/one", "<title>one</title>"],
    ["a Product Hunt page", "https://www.producthunt.com/posts/one", "<title>One | Product Hunt</title><meta property=\"og:description\" content=\"One thing\">"],
  ];
  for (const [what, url, page] of cases)
    test(`${what} fills the facts but leaves the website for the Maker`, async () => {
      w.pages[url] = page;
      const m = await w.signIn();
      const body = await expectContract("importFromLink", await imp(m.cookie, url), 200);
      expect(body.fields.website_url).toBeUndefined();
      expect(body.imported).not.toContain("website_url");
    });
  test("a Product Hunt page is its own kind and keeps the link as the source of the facts", async () => {
    const { classifyLink } = await import("../../src/api/import/extract");
    expect(classifyLink("https://www.producthunt.com/posts/one")).toMatchObject({ kind: "product_hunt", listingKind: "software" });
    expect(classifyLink("https://www.producthunt.com/products/one").kind).toBe("product_hunt");
  });
  test("two repos from the same host can both be launched under their own websites", async () => {
    const m = await w.signIn();
    for (const [n, who] of [["one", "alice"], ["two", "bob"]]) {
      w.pages[`https://github.com/${who}/${n}`] = `<title>${n}</title>`;
      const body = await expectContract("importFromLink", await imp(m.cookie, `https://github.com/${who}/${n}`), 200);
      const res = await w.call("POST", "/api/v1/listings", { cookie: m.cookie, body: { day: n === "one" ? "2026-12-15" : "2026-12-16", listing: { ...body.fields, name: n, tagline: "t", category: "tools", website_url: `https://${n}.example.test`, pricing_model: "free" } } });
      expect(res.status).toBe(201);
    }
  });
});

// Review 47: imports spend the shared free Workers AI allowance and outside fetches, so each person and the whole site have a limit.
describe("import rate limit (review 47)", () => {
  test("one person gets 20 imports an hour; the 21st is 429 rate.limited and reads nothing", async () => {
    w.pages["https://acme.example.test/"] = SITE;
    const m = await w.signIn();
    for (let i = 0; i < 20; i++) expect((await imp(m.cookie, "https://acme.example.test/")).status).toBe(200);
    const before = w.fetcherFor!.calls.length;
    const res = await imp(m.cookie, "https://acme.example.test/");
    expect(res.status).toBe(429);
    expect(((await res.json()) as any).code).toBe("rate.limited");
    expect(w.fetcherFor!.calls.length).toBe(before); // refused before any outside call
    w.clock.now += 3_600_000 + 1000;
    expect((await imp(m.cookie, "https://acme.example.test/")).status).toBe(200);
  });
  test("another person is not held back by the first", async () => {
    w.pages["https://acme.example.test/"] = SITE;
    const a = await w.signIn();
    const b = await w.signIn();
    for (let i = 0; i < 20; i++) await imp(a.cookie, "https://acme.example.test/");
    expect((await imp(a.cookie, "https://acme.example.test/")).status).toBe(429);
    expect((await imp(b.cookie, "https://acme.example.test/")).status).toBe(200);
  });
  test("the whole site has a daily cap too, so the shared AI allowance cannot be drained by many accounts", async () => {
    w.pages["https://acme.example.test/"] = SITE;
    const now = w.clock.now;
    for (let i = 0; i < 300; i++) w.d1.raw.run("insert into import_hit (id, account_id, hit_at) values (?, ?, ?)", [`h${i}`, "someone", now - 1000]);
    const m = await w.signIn();
    expect((await imp(m.cookie, "https://acme.example.test/")).status).toBe(429);
  });
});

describe("import reads the product's facts, not the host's (review lap 2, R7)", () => {
  test("a repo page: the name is the repo's, not the host's site name, and the host's own pricing page is never read", async () => {
    w.pages["https://github.com/alice/one"] = `<head><title>alice/one: a notes app</title><meta property="og:site_name" content="GitHub"><meta property="og:title" content="alice/one"><meta property="og:description" content="A notes app"></head><body><a href="/pricing">Pricing</a><a href="/pricing/teams">Teams</a></body>`;
    w.pages["https://github.com/pricing"] = `<script type="application/ld+json">{"@type":"Product","offers":{"@type":"Offer","price":"4","priceCurrency":"USD","name":"Team"}}</script>`;
    const m = await w.signIn();
    const body = await expectContract("importFromLink", await imp(m.cookie, "https://github.com/alice/one"), 200);
    expect(body.fields.name).toBe("alice/one");
    expect(body.fields.name).not.toBe("GitHub");
    expect(body.fields.pricing_model).toBeUndefined();
    expect(body.fields.plans).toBeUndefined();
    expect(body.price_source).toBeNull();
    expect(w.fetcherFor!.calls).toEqual(["https://github.com/alice/one"]);
  });
  test("N13: a real GitHub title (GitHub - alice/one: a notes app) gives the repo's name, not the host's name or its description", async () => {
    w.pages["https://github.com/alice/one"] = `<head><title>GitHub - alice/one: A notes app that syncs</title><meta property="og:site_name" content="GitHub"><meta property="og:title" content="GitHub - alice/one: A notes app that syncs"><meta property="og:description" content="A notes app that syncs"></head>`;
    const m = await w.signIn();
    const body = await expectContract("importFromLink", await imp(m.cookie, "https://github.com/alice/one"), 200);
    expect(body.fields.name).toBe("alice/one");
  });
  test("N13: a GitLab title (alice / one · GitLab) is read the same way", async () => {
    w.pages["https://gitlab.com/alice/one"] = `<head><title>alice / one · GitLab</title></head>`;
    const m = await w.signIn();
    expect((await expectContract("importFromLink", await imp(m.cookie, "https://gitlab.com/alice/one"), 200)).fields.name).toBe("alice/one");
  });
  test("a Product Hunt page: the facts and the price come from the product's own website", async () => {
    w.pages["https://www.producthunt.com/posts/acme"] = `<head><title>Acme | Product Hunt</title><meta property="og:site_name" content="Product Hunt"></head><body><a href="/pricing">Pricing</a><a href="/r/ABC123">Visit website</a></body>`;
    w.pages["https://www.producthunt.com/r/ABC123"] = { ok: true, url: "https://acme.example.test/", status: 200, text: SITE, contentType: "text/html" };
    w.pages["https://acme.example.test/pricing"] = PRICING_LD;
    w.pages["https://www.producthunt.com/pricing"] = `<script type="application/ld+json">{"@type":"Product","offers":{"@type":"Offer","price":"99","priceCurrency":"USD","name":"PH"}}</script>`;
    const m = await w.signIn();
    const body = await expectContract("importFromLink", await imp(m.cookie, "https://www.producthunt.com/posts/acme"), 200);
    expect(body.fields.name).toBe("Acme Notes");
    expect(body.fields.website_url).toBe("https://acme.example.test/");
    expect(body.fields.plans).toEqual([{ name: "Pro", amount_minor: 900, currency: "USD", billing_period: "month" }]);
    expect(w.fetcherFor!.calls).not.toContain("https://www.producthunt.com/pricing");
  });
  test("a Product Hunt page whose product site cannot be read still fills what the page says, with no host price", async () => {
    w.pages["https://www.producthunt.com/posts/acme"] = `<head><title>Acme | Product Hunt</title><meta property="og:site_name" content="Product Hunt"><meta property="og:description" content="Notes"></head><body><a href="/pricing">Pricing</a></body>`;
    const m = await w.signIn();
    const body = await expectContract("importFromLink", await imp(m.cookie, "https://www.producthunt.com/posts/acme"), 200);
    expect(body.fields.name).not.toBe("Product Hunt");
    expect(body.fields.plans).toBeUndefined();
    expect(body.fields.website_url).toBeUndefined();
  });
});

describe("import limits are counted after validation and cannot be raced (review lap 2, R17)", () => {
  const hits = () => (w.d1.raw.query("select count(*) n from import_hit").get() as { n: number }).n;
  test("a request without a link, or with a junk body, uses up nothing", async () => {
    const m = await w.signIn();
    for (let i = 0; i < 30; i++) expect((await w.call("POST", "/api/v1/imports", { cookie: m.cookie, body: {} })).status).toBe(422);
    expect(hits()).toBe(0);
    w.pages["https://acme.example.test/"] = SITE;
    expect((await imp(m.cookie, "https://acme.example.test/")).status).toBe(200);
  });
  test("N14: a link that is not an address uses up no allowance, and an address that is not public is refused after the check", async () => {
    const m = await w.signIn();
    for (const url of ["not a link", "ftp://acme.example.test/", "javascript:alert(1)", "   ", "acme"]) expect((await imp(m.cookie, url)).status, url).toBe(422);
    expect(hits()).toBe(0);
  });
  test("twenty-five at once for one person: no more than the hourly limit get through", async () => {
    w.pages["https://acme.example.test/"] = SITE;
    const m = await w.signIn();
    const out = await Promise.all(Array.from({ length: 25 }, () => imp(m.cookie, "https://acme.example.test/")));
    expect(out.filter((r) => r.status === 200).length).toBe(20);
    expect(out.filter((r) => r.status === 429).length).toBe(5);
    expect(hits()).toBe(20);
  });
  test("one account has a day cap well below the site's, so it cannot use up the site's imports for everyone", async () => {
    w.pages["https://acme.example.test/"] = SITE;
    const m = await w.signIn();
    let ok = 0;
    for (let hour = 0; hour < 8; hour++) {
      for (let i = 0; i < 20; i++) if ((await imp(m.cookie, "https://acme.example.test/")).status === 200) ok++;
      w.clock.now += 3_600_000 + 1;
    }
    expect(ok).toBe(40);
    const other = await w.signIn();
    expect((await imp(other.cookie, "https://acme.example.test/")).status).toBe(200); // the site still has room for someone else
  });
});

describe("import reads a picture and a longer description", () => {
  test("the icon is the logo, the share image the picture, and a long page description is kept", async () => {
    const long = "Acme Notes keeps every note on your own devices and syncs them only when you ask it to, with no account.";
    w.pages["https://rich.example.test/"] = `<title>Rich</title><link rel="mask-icon" href="/mask.svg"><link rel="apple-touch-icon" href="/touch.png"><meta property="og:image" content="/share.png"><meta property="og:description" content="${long}">`;
    const m = await w.signIn();
    const res = await w.call("POST", "/api/v1/imports", { cookie: m.cookie, body: { url: "https://rich.example.test/" } });
    expect((await res.json() as any).fields).toMatchObject({ logo_url: "https://rich.example.test/touch.png", picture_url: "https://rich.example.test/share.png", description: long });
  });
});
