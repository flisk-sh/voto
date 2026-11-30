import { beforeEach, describe, expect, test } from "bun:test";
import { verifyTurnstile } from "../../src/adapters/turnstile/verify";
import { networkPrefix } from "../../src/api/vote-signals";
import { dayEndsAt } from "../../src/domain/launch/calendar";
import { createWorld, liveLaunch, type World } from "../support/world";

let w: World;
beforeEach(() => { w = createWorld(); });

const cast = (w: World, cookie: string, launchId: string, headers: Record<string, string> = {}) =>
  w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie, headers, body: { turnstile_token: "ok" } });

describe("vote-time signals (review major 8, ADR-0005)", () => {
  test("network prefix: IPv4 to /24, IPv6 to /48, junk to nothing", () => {
    expect(networkPrefix("203.0.113.77")).toBe("203.0.113.0/24");
    expect(networkPrefix("2001:db8:abcd:12::1")).toBe("2001:db8:abcd::/48");
    expect(networkPrefix("nonsense")).toBeNull();
  });
  test("a vote saves a hashed network key, the arrival host and the page age, never the raw address", async () => {
    const l = await liveLaunch(w);
    const v = await w.signIn({}, 30);
    await cast(w, v.cookie, l.launchId, { "cf-connecting-ip": "203.0.113.5", "x-voto-arrival": "news.example.test", "x-voto-page-ms": "4200" });
    const row = w.dayDbs.get(l.day)!.query("select signals from vote").get() as { signals: string };
    const s = JSON.parse(row.signals);
    expect(s.network).toMatch(/^[0-9a-f]{16}$/);
    expect(s.arrival).toBe("news.example.test");
    expect(s.page_ms).toBe(4200);
    expect(row.signals).not.toContain("203.0.113");
  });
  test("R6: through the client code, a vote carries the host the first page load came from, not Voto's own host", async () => {
    const { arrivalHost, castVote } = await import("../../src/app/lib/vote-client");
    expect(arrivalHost({ referrer: "https://news.example.test/post/1?x=1" }, "voto.test")).toBe("news.example.test");
    expect(arrivalHost({ referrer: "https://voto.test/" }, "voto.test")).toBe(""); // from Voto itself: no arrival
    expect(arrivalHost({ referrer: "" }, "voto.test")).toBe("");
    const l = await liveLaunch(w);
    const v = await w.signIn({}, 30);
    // the browser sends the board page as Referer on this call, whatever the visit came from
    const f = (async (url: string, init: RequestInit) => w.call(init.method!, url, { cookie: v.cookie, headers: { ...(init.headers as Record<string, string>), referer: "https://voto.test/" }, body: JSON.parse(init.body as string) })) as unknown as typeof fetch;
    expect((await castVote(l.launchId, f, "news.example.test")).kind).toBe("voted");
    const s = JSON.parse((w.dayDbs.get(l.day)!.query("select signals from vote").get() as { signals: string }).signals);
    expect(s.arrival).toBe("news.example.test");
  });
  test("a vote with no arrival header saves none, even with a Referer of Voto's own page", async () => {
    const l = await liveLaunch(w);
    const v = await w.signIn({}, 30);
    await cast(w, v.cookie, l.launchId, { referer: "https://voto.test/" });
    const s = JSON.parse((w.dayDbs.get(l.day)!.query("select signals from vote").get() as { signals: string }).signals);
    expect(s.arrival).toBeUndefined();
  });
  test("a cluster from one network in one minute scores 0 and shows as coordinated to the Maker (AC-15)", async () => {
    const l = await liveLaunch(w);
    for (let i = 0; i < 3; i++) await cast(w, (await w.signIn({}, 60)).cookie, l.launchId, { "cf-connecting-ip": `198.51.100.${10 + i}` });
    const lone = await w.signIn({}, 60);
    await cast(w, lone.cookie, l.launchId, { "cf-connecting-ip": "192.0.2.9" });
    w.clock.now = dayEndsAt(l.day) + 5;
    await w.objs.get(l.day)!.alarm();
    const res = (await (await w.call("GET", `/api/v1/launches/${l.launchId}/results`, { cookie: l.maker.cookie })).json()) as any;
    expect(res.score).toBe(1);
    expect(res.maker_view.not_counted.coordinated_groups).toBe(3);
  });
});

describe("the real Turnstile path (review blocker 3, lap 2 R18: a real token reaches siteverify)", () => {
  /** One vote of an old account with a token, the siteverify answered by `fetchImpl`; returns what the check saw and the stored score. */
  async function voteWith(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>) {
    const world = createWorld();
    let calls = 0;
    world.deps.verifyTurnstile = (t) => verifyTurnstile(t, "secret", { fetch: (async (u: string, i?: RequestInit) => { calls++; return fetchImpl(u, i); }) as any });
    const l = await liveLaunch(world);
    const res = await world.call("PUT", `/api/v1/launches/${l.launchId}/vote`, { cookie: (await world.signIn({}, 60)).cookie, body: { turnstile_token: "a-real-looking-token" } });
    expect(res.status).toBe(200);
    world.clock.now = dayEndsAt(l.day) + 5;
    await world.objs.get(l.day)!.alarm();
    return { calls, score: (world.d1.raw.query("select score from launch_result where launch_id = ?").get(l.launchId) as { score: number }).score };
  }
  test("an outage, a 500 and success:false each still record the vote, with lowered trust, never zero; success:true counts in full", async () => {
    const good = await voteWith(async () => Response.json({ success: true }));
    expect(good.calls).toBe(1);
    for (const fetchImpl of [async () => { throw new Error("outage"); }, async () => new Response("{}", { status: 500 }), async () => Response.json({ success: false })]) {
      const bad = await voteWith(fetchImpl as any);
      expect(bad.calls).toBe(1); // the check really ran
      expect(bad.score).toBeGreaterThan(0);
      expect(bad.score).toBeLessThan(good.score);
    }
  });
  test("no token at all records the vote with lowered trust and makes no outside call", async () => {
    const world = createWorld();
    let calls = 0;
    world.deps.verifyTurnstile = (t) => verifyTurnstile(t, "secret", { fetch: (async () => { calls++; return Response.json({ success: true }); }) as any });
    const l = await liveLaunch(world);
    const res = await world.call("PUT", `/api/v1/launches/${l.launchId}/vote`, { cookie: (await world.signIn({}, 60)).cookie, body: { turnstile_token: "" } });
    expect(res.status).toBe(200);
    expect(calls).toBe(0);
  });
});
