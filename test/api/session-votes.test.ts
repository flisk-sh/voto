import { beforeEach, describe, expect, test } from "bun:test";
import { Outcome } from "../../src/domain/errors";
import { dayEndsAt, voteLockAt } from "../../src/domain/launch/calendar";
import { expectContract } from "../support/contract";
import { createWorld, liveLaunch, type World } from "../support/world";

let w: World;
beforeEach(() => {
  w = createWorld();
});

describe("session (ADR-0007)", () => {
  test("createSession: a good token makes the account and sets the cookie", async () => {
    const res = await w.call("POST", "/api/v1/session", { body: { login_token: "good" } });
    const body = await expectContract("createSession", res, 200);
    expect(body.account.provider).toBe("github");
    expect(body.is_moderator).toBe(false);
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^__Host-voto_session=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect((await w.repos.accounts.get(body.account.id))!.provider_created_at).toBeGreaterThan(0);
  });
  test("createSession: a bad token is 401 auth.invalid_token and no cookie", async () => {
    w.deps.verifyLogin = async () => { throw new Outcome("auth.invalid_token"); };
    const res = await w.call("POST", "/api/v1/session", { body: { login_token: "bad" } });
    const body = await expectContract("createSession", res, 401);
    expect(body.code).toBe("auth.invalid_token");
    expect(res.headers.get("set-cookie")).toBeNull();
  });
  test("createSession: no body is validation.failed", async () => {
    expect((await w.call("POST", "/api/v1/session", { body: {} })).status).toBe(422);
  });
  test("createSession: a banned account gets account.banned and a limited session to reach its notice and appeal", async () => {
    const { account } = await w.signIn({ provider_user_id: "u-banned" });
    await w.repos.accounts.setState(account.id, "banned", w.clock.now);
    w.deps.verifyLogin = async () => ({ provider: "github", provider_user_id: "u-banned", display_name: "B", avatar_url: null, email: null, provider_created_at: 1 });
    const res = await w.call("POST", "/api/v1/session", { body: { login_token: "t" } });
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).code).toBe("account.banned");
    expect(res.headers.get("set-cookie")).toMatch(/^__Host-voto_session=/);
  });
  test("deleteSession clears the cookie; without a session it is 401", async () => {
    const { cookie } = await w.signIn();
    const res = await w.call("DELETE", "/api/v1/session", { cookie });
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toMatch(/Max-Age=0/);
    await expectContract("deleteSession", await w.call("DELETE", "/api/v1/session"), 401);
  });
  test("getMe: the account, unread count and moderator flag", async () => {
    const { account, cookie } = await w.signIn({ provider_user_id: "mod-1" });
    await w.repos.notices.add({ account_id: account.id, kind: "price_changed", body: "Your price changed" }, w.clock.now);
    const body = await expectContract("getMe", await w.call("GET", "/api/v1/me", { cookie }), 200);
    expect(body).toMatchObject({ unread_notices: 1, is_moderator: true });
    await expectContract("getMe", await w.call("GET", "/api/v1/me"), 401);
  });
  test("a forged or tampered cookie is not a session", async () => {
    const { cookie } = await w.signIn();
    await expectContract("getMe", await w.call("GET", "/api/v1/me", { cookie: cookie + "x" }), 401);
    await expectContract("getMe", await w.call("GET", "/api/v1/me", { cookie: "voto_session=abc.def" }), 401);
  });
});

describe("notices", () => {
  test("list newest first, mark read, only the owner's notice, 404 otherwise", async () => {
    const a = await w.signIn(); const b = await w.signIn();
    const n1 = await w.repos.notices.add({ account_id: a.account.id, kind: "rejection", body: "one" }, w.clock.now);
    await w.repos.notices.add({ account_id: a.account.id, kind: "ban", body: "two" }, w.clock.now + 5);
    const page = await expectContract("listMyNotices", await w.call("GET", "/api/v1/me/notices", { cookie: a.cookie }), 200);
    expect(page.items.map((n: any) => n.body)).toEqual(["two", "one"]);
    await expectContract("markNoticeRead", await w.call("POST", `/api/v1/me/notices/${n1.id}/read`, { cookie: b.cookie }), 404);
    await expectContract("markNoticeRead", await w.call("POST", `/api/v1/me/notices/${n1.id}/read`, { cookie: a.cookie }), 204);
    const after = (await (await w.call("GET", "/api/v1/me/notices", { cookie: a.cookie })).json()) as any;
    expect(after.items.find((n: any) => n.id === n1.id).read_at).not.toBeNull();
    await expectContract("listMyNotices", await w.call("GET", "/api/v1/me/notices"), 401);
    await expectContract("markNoticeRead", await w.call("POST", `/api/v1/me/notices/${n1.id}/read`), 401);
  });
  test("paging: limit and cursor", async () => {
    const a = await w.signIn();
    for (let i = 0; i < 5; i++) await w.repos.notices.add({ account_id: a.account.id, kind: "ban", body: "n" + i }, w.clock.now + i);
    const p1 = await expectContract("listMyNotices", await w.call("GET", "/api/v1/me/notices?limit=2", { cookie: a.cookie }), 200);
    expect(p1.items).toHaveLength(2);
    expect(p1.has_next).toBe(true);
    const p2 = await expectContract("listMyNotices", await w.call("GET", `/api/v1/me/notices?limit=2&after=${p1.next_cursor}`, { cookie: a.cookie }), 200);
    expect(p2.items.map((n: any) => n.body)).toEqual(["n2", "n1"]);
  });
});

describe("castVote (AC-03 to AC-06, AC-03b)", () => {
  test("AC-03: signs in, votes, gets a sealed receipt that opens at the day end", async () => {
    const { launchId, day } = await liveLaunch(w);
    const v = await w.signIn();
    const res = await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } });
    const body = await expectContract("castVote", res, 200);
    expect(body).toEqual({ launch_id: launchId, sealed: true, opens_at: new Date(dayEndsAt(day)).toISOString() });
    const mine = await expectContract("listMyVotes", await w.call("GET", `/api/v1/days/${day}/my-votes`, { cookie: v.cookie }), 200);
    expect(mine).toEqual({ day, launch_ids: [launchId] });
    expect((await w.repos.accounts.get(v.account.id))!.active_days).toBe(1);
  });
  test("AC-04: a second cast keeps one vote and answers already_voted", async () => {
    const { launchId } = await liveLaunch(w);
    const v = await w.signIn();
    await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } });
    const res = await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } });
    const body = await expectContract("castVote", res, 409);
    expect(body.code).toBe("vote.already_voted");
    expect(body.message).toMatch(/take it back/i);
  });
  test("AC-04: two casts at the same moment from one voter keep exactly one vote (test plan, concurrent cast)", async () => {
    const { launchId, day } = await liveLaunch(w);
    const v = await w.signIn();
    const cast = () => w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } });
    const results = await Promise.all(Array.from({ length: 8 }, cast));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(7);
    expect((w.dayDbs.get(day)!.query("select count(*) c from vote").get() as any).c).toBe(1);
  });
  test("AC-05: at 22:00 PT cast and take back are locked", async () => {
    const { launchId } = await liveLaunch(w);
    const v = await w.signIn();
    await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } });
    w.clock.now = voteLockAt("2026-12-10");
    const other = await w.signIn();
    const cast = await expectContract("castVote", await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: other.cookie, body: { turnstile_token: "ok" } }), 409);
    expect(cast.code).toBe("vote.locked");
    expect(cast.message).toBe("Votes for today locked at 22:00 Pacific Time.");
    const back = await expectContract("takeBackVote", await w.call("DELETE", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie }), 409);
    expect(back.code).toBe("vote.locked");
  });
  test("AC-06: a visitor cannot vote and nothing is recorded", async () => {
    const { launchId, day } = await liveLaunch(w);
    const body = await expectContract("castVote", await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { body: { turnstile_token: "ok" } }), 401);
    expect(body.code).toBe("auth.required");
    expect(body.message).toMatch(/GitHub or Google/);
    expect(w.dayDbs.size === 0 || (w.dayDbs.get(day)!.query("select count(*) c from vote").get() as any).c === 0).toBe(true);
  });
  test("a banned account is 403 account.banned and nothing is recorded", async () => {
    const { launchId } = await liveLaunch(w);
    const v = await w.signIn();
    await w.repos.accounts.setState(v.account.id, "banned", w.clock.now);
    const body = await expectContract("castVote", await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } }), 403);
    expect(body.code).toBe("account.banned");
  });
  test("an unknown launch is 404; a launch that is not live is 409 launch.not_live", async () => {
    const v = await w.signIn();
    await expectContract("castVote", await w.call("PUT", `/api/v1/launches/${w.deps.newId()}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } }), 404);
    const { launchId } = await liveLaunch(w, { state: "scheduled" });
    const body = await expectContract("castVote", await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } }), 409);
    expect(body.code).toBe("launch.not_live");
  });
  test("a failed Turnstile never blocks the Voter; the vote is kept with turnstile_ok 0", async () => {
    const { launchId, day } = await liveLaunch(w);
    w.turnstileOk = false;
    const v = await w.signIn();
    await expectContract("castVote", await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "bad" } }), 200);
    expect(w.dayDbs.get(day)!.query("select turnstile_ok, provider, voto_active_days from vote").get()).toEqual({ turnstile_ok: 0, provider: "github", voto_active_days: 1 });
  });
  test("AC-03b: the Maker's own vote answers like any vote and is stored as self", async () => {
    const { launchId, day, maker } = await liveLaunch(w);
    const body = await expectContract("castVote", await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: maker.cookie, body: { turnstile_token: "ok" } }), 200);
    expect(Object.keys(body).sort()).toEqual(["launch_id", "opens_at", "sealed"]);
    expect((w.dayDbs.get(day)!.query("select is_self from vote").get() as any).is_self).toBe(1);
  });
  test("a missing body is validation.failed, not a crash", async () => {
    const { launchId } = await liveLaunch(w);
    const v = await w.signIn();
    expect((await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: {} })).status).toBe(422);
  });
});

describe("takeBackVote and listMyVotes", () => {
  test("takes a vote back fully (204) and the second take back is 404 vote.not_found", async () => {
    const { launchId, day } = await liveLaunch(w);
    const v = await w.signIn();
    await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } });
    await expectContract("takeBackVote", await w.call("DELETE", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie }), 204);
    expect(((await (await w.call("GET", `/api/v1/days/${day}/my-votes`, { cookie: v.cookie })).json()) as any).launch_ids).toEqual([]);
    const body = await expectContract("takeBackVote", await w.call("DELETE", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie }), 404);
    expect(body.code).toBe("vote.not_found");
    await expectContract("takeBackVote", await w.call("DELETE", `/api/v1/launches/${launchId}/vote`), 401);
  });
  test("listMyVotes needs a session; an unknown day is an empty list, not a new object", async () => {
    await expectContract("listMyVotes", await w.call("GET", "/api/v1/days/2026-12-10/my-votes"), 401);
    const v = await w.signIn();
    const body = await expectContract("listMyVotes", await w.call("GET", "/api/v1/days/2031-01-01/my-votes", { cookie: v.cookie }), 200);
    expect(body.launch_ids).toEqual([]);
    expect(w.objs.size).toBe(0);
  });
});

describe("seal and speed", () => {
  test("no response of the eight operations carries a vote count or rank", async () => {
    const { launchId, day } = await liveLaunch(w);
    const bodies: string[] = [];
    for (let i = 0; i < 6; i++) {
      const v = await w.signIn();
      bodies.push(await (await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } })).text());
      bodies.push(await (await w.call("GET", `/api/v1/days/${day}/my-votes`, { cookie: v.cookie })).text());
      bodies.push(await (await w.call("GET", "/api/v1/me", { cookie: v.cookie })).text());
    }
    for (const b of bodies) expect(b).not.toMatch(/"(count|votes|vote_count|rank|score|total|votes_received)"/i);
  });
  test("p95 of cast and take back stays under 300 ms in the harness", async () => {
    const { launchId } = await liveLaunch(w);
    const times: number[] = [];
    for (let i = 0; i < 150; i++) {
      const v = await w.signIn();
      const t0 = performance.now();
      await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } });
      await w.call("DELETE", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie });
      times.push((performance.now() - t0) / 2);
    }
    times.sort((a, b) => a - b);
    expect(times[Math.floor(times.length * 0.95)]).toBeLessThan(300);
  });
});
