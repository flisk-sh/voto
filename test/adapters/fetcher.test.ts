import { describe, expect, test } from "bun:test";
import { createGuardedFetcher, isPublicUrl, MAX_BYTES, OUTSIDE_CALL_BUDGET } from "../../src/adapters/fetcher/guarded-fetch";

const html = (body: string, status = 200, headers: Record<string, string> = {}) => new Response(body, { status, headers: { "content-type": "text/html", ...headers } });

describe("isPublicUrl (ADR-0014)", () => {
  const blocked = [
    "http://localhost:8080/", "http://127.0.0.1/", "http://127.1/", "http://2130706433/", "http://0x7f000001/", "http://10.0.0.5/", "http://172.16.0.1/", "http://172.31.255.255/",
    "http://192.168.1.1/", "http://169.254.169.254/latest/meta-data", "http://0.0.0.0/", "http://100.64.0.1/", "http://[::1]/", "http://[fe80::1]/", "http://[fc00::1]/",
    "http://[::ffff:127.0.0.1]/", "http://intranet/", "http://printer.local/", "http://db.internal/", "http://nas.home.arpa/", "http://printer.arpa/", "http://1.0.0.127.in-addr.arpa/", "http://foo.localhost/", "ftp://example.test/", "file:///etc/passwd", "javascript:alert(1)", "http://user:pw@example.test/", "not a url",
  ];
  // review 45: other ways to write a private address in IPv6
  blocked.push(
    "http://[::127.0.0.1]/", "http://[::7f00:1]/", "http://[::ffff:10.0.0.1]/", "http://[64:ff9b::7f00:1]/", "http://[64:ff9b::a9fe:a9fe]/", "http://[2002:7f00:1::]/", "http://[2002:a9fe:a9fe::1]/",
    "http://[fec0::1]/", "http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/", "http://[ff02::1]/", "http://[2001:db8::1]/", "http://[::]/", "http://[0:0:0:0:0:0:0:1]/",
    "http://[::ffff:0:127.0.0.1]/", "http://[::ffff:0:a00:1]/", "http://[100::1]/", "http://[100::ffff:ffff:ffff:ffff]/", // R23: IPv4-translated (SIIT) and the discard-only prefix
  );
  for (const u of blocked) test(`refuses ${u}`, () => expect(isPublicUrl(u)).toBe(false));
  test("a 6to4 or NAT64 address of a public IPv4 is still allowed", () => {
    expect(isPublicUrl("http://[2002:0808:0808::1]/")).toBe(true);
    expect(isPublicUrl("http://[64:ff9b::808:808]/")).toBe(true);
  });
  for (const u of ["https://example.com/", "http://sub.example.co.uk/path?q=1", "https://8.8.8.8/", "https://[2606:4700::1111]/", "http://172.32.0.1/", "http://192.169.0.1/"])
    test(`allows ${u}`, () => expect(isPublicUrl(u)).toBe(true));
});

describe("guarded fetcher timeout (review 45)", () => {
  test("one deadline covers every redirect hop, not a fresh one per hop", async () => {
    let hops = 0;
    const slow = (_u: string | URL, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const hop = ++hops;
        const t = setTimeout(() => resolve(new Response(null, { status: 302, headers: { location: `https://example.com/${hop}` } })), 40);
        init?.signal?.addEventListener("abort", () => { clearTimeout(t); reject(new Error("aborted")); });
      });
    const f = createGuardedFetcher({ fetch: slow, timeoutMs: 100 });
    const started = Date.now();
    expect(await f.fetchPublic("https://example.com/")).toEqual({ ok: false, reason: "timeout" });
    expect(Date.now() - started).toBeLessThan(250); // five hops of 40 ms would take 200 ms with a fresh timer each
  });
});

describe("guarded fetcher", () => {
  test("fetches a public page, no cookies, identifies as Voto", async () => {
    let seen: RequestInit | undefined;
    const f = createGuardedFetcher({ fetch: async (_u, init) => { seen = init; return html("<p>hi</p>"); } });
    const r = await f.fetchPublic("https://example.com/");
    expect(r).toMatchObject({ ok: true, status: 200, text: "<p>hi</p>" });
    const h = new Headers(seen!.headers);
    expect(h.get("user-agent")).toMatch(/Voto/);
    expect(h.get("cookie")).toBeNull();
    expect(seen!.credentials).toBe("omit");
  });
  test("refuses a private address before any request (AC-26 path)", async () => {
    let calls = 0;
    const f = createGuardedFetcher({ fetch: async () => {
      calls++;
      return html("x");
    } });
    expect(await f.fetchPublic("http://169.254.169.254/")).toEqual({ ok: false, reason: "blocked" });
    expect(await f.fetchPublic("http://localhost:8080/")).toEqual({ ok: false, reason: "blocked" });
    expect(calls).toBe(0);
    expect(f.used()).toBe(0);
  });
  test("re-checks every redirect hop", async () => {
    const urls: string[] = [];
    const f = createGuardedFetcher({
      fetch: async (u) => { urls.push(String(u)); return String(u).includes("public") ? new Response(null, { status: 302, headers: { location: "http://10.0.0.1/admin" } }) : html("secret"); },
    });
    expect(await f.fetchPublic("https://public.example.com/")).toEqual({ ok: false, reason: "blocked" });
    expect(urls).toEqual(["https://public.example.com/"]);
  });
  test("follows public redirects up to a limit and reports the final url", async () => {
    const f = createGuardedFetcher({ fetch: async (u) => (String(u).endsWith("/a") ? new Response(null, { status: 301, headers: { location: "https://example.com/b" } }) : html("b")) });
    expect(await f.fetchPublic("https://example.com/a")).toMatchObject({ ok: true, url: "https://example.com/b", text: "b" });
    const loop = createGuardedFetcher({ fetch: async () => new Response(null, { status: 302, headers: { location: "https://example.com/loop" } }) });
    expect(await loop.fetchPublic("https://example.com/loop")).toEqual({ ok: false, reason: "too_many_redirects" });
  });
  test("aborts a response larger than the size limit", async () => {
    const f = createGuardedFetcher({ fetch: async () => html("x".repeat(MAX_BYTES + 10)) });
    expect(await f.fetchPublic("https://example.com/")).toEqual({ ok: false, reason: "too_large" });
  });
  test("a declared content-length over the limit is refused without reading", async () => {
    const f = createGuardedFetcher({ fetch: async () => html("x", 200, { "content-length": String(MAX_BYTES + 1) }) });
    expect(await f.fetchPublic("https://example.com/")).toEqual({ ok: false, reason: "too_large" });
  });
  test("a slow response is aborted", async () => {
    const f = createGuardedFetcher({ timeoutMs: 20, fetch: (_u, init) => new Promise((_res, rej) => init!.signal!.addEventListener("abort", () => rej(new Error("aborted")))) });
    expect(await f.fetchPublic("https://example.com/")).toEqual({ ok: false, reason: "timeout" });
  });
  test("an error status and a network failure are unreadable, not thrown", async () => {
    expect(await createGuardedFetcher({ fetch: async () => html("no", 404) }).fetchPublic("https://example.com/")).toEqual({ ok: false, reason: "http_404" });
    expect(await createGuardedFetcher({ fetch: async () => { throw new Error("dns"); } }).fetchPublic("https://example.com/")).toEqual({ ok: false, reason: "network" });
  });
  test("the per-run budget of 40 outside calls is enforced; every hop counts", async () => {
    const f = createGuardedFetcher({ fetch: async () => html("ok") });
    for (let i = 0; i < OUTSIDE_CALL_BUDGET; i++) expect((await f.fetchPublic("https://example.com/" + i)).ok).toBe(true);
    expect(f.used()).toBe(40);
    expect(await f.fetchPublic("https://example.com/more")).toEqual({ ok: false, reason: "budget" });
    expect(f.remaining()).toBe(0);
  });
  test("a non-text content type is refused", async () => {
    const f = createGuardedFetcher({ fetch: async () => new Response("bin", { headers: { "content-type": "application/octet-stream" } }) });
    expect(await f.fetchPublic("https://example.com/x")).toEqual({ ok: false, reason: "not_text" });
  });
});
