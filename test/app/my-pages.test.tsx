import { beforeEach, describe, expect, test } from "bun:test";
import type { Me } from "../../src/app/context";
import { inTab, MyLaunchesView, type MyLaunchRow, stateLine } from "../../src/app/routes/myLaunches";
import { type LaunchResultsData, MyResultsView } from "../../src/app/routes/myResults";
import { type NoticeData, NoticeView, noticeStateOf } from "../../src/app/routes/notice";
import { html, page, text } from "../support/render";
import { castAndReveal, createWorld, liveLaunch, signInModerator, type World } from "../support/world";

const me: Me = { account: { id: "a1", provider: "github", display_name: "Ada", avatar_url: null, state: "active" }, unread_notices: 0, is_moderator: false };
const row = (o: Partial<MyLaunchRow> = {}): MyLaunchRow => ({ id: "l1", listing_id: "p1", day: "2026-12-20", state: "scheduled", is_relaunch: false, reject_reason: null, listing_name: "Acme", ...o });

describe("SCR-07 My launches", () => {
  test("default: a scheduled row says it goes live at 00:01 PT (AC-07)", () => {
    const t = text(html(<MyLaunchesView state="default" me={me} rows={[row()]} />));
    expect(t).toContain("Acme");
    expect(t).toContain("Goes live at 00:01 PT on Dec 20, 2026");
  });
  test("each launch shows its product's logo, or its initials when it has none", async () => {
    const w = createWorld();
    const l = await liveLaunch(w);
    expect((await page(w, "/me/launches", l.maker.cookie)).html).toMatch(/class="voto-tile" data-tint="\w+"/);
    w.d1.raw.run("update listing set logo_url = ? where id = ?", ["https://acme.example.test/logo.png", l.listingId]);
    for (const path of ["/me/launches", `/me/launches/${l.launchId}/badge`, `/me/launches/${l.launchId}/results`])
      expect((await page(w, path, l.maker.cookie)).html, path).toContain('src="https://acme.example.test/logo.png"');
  });
  test("a Maker reaches the badge from My launches before the reveal (AC-27, review 20)", () => {
    for (const state of ["scheduled", "live", "revealed"]) expect(html(<MyLaunchesView state="default" me={me} rows={[row({ state })]} />)).toContain('href="/me/launches/l1/badge"');
    for (const state of ["flagged", "rejected", "pulled"]) expect(html(<MyLaunchesView state="default" me={me} rows={[row({ state })]} />)).not.toContain("/badge");
  });
  test("a launched product is invited to the card swap, with its address filled in (ADR-0021)", async () => {
    const w = createWorld();
    const l = await liveLaunch(w);
    w.d1.raw.run("update listing set website_url = ? where id = ?", ["https://acme.example.com/", l.listingId]);
    expect((await page(w, "/me/launches", l.maker.cookie)).html).toContain("https://partners.flisk.si/new?url=https%3A%2F%2Facme.example.com%2F");
    for (const state of ["flagged", "rejected", "pulled"])
      expect(html(<MyLaunchesView state="default" me={me} rows={[row({ state, website_url: "https://acme.example.com/" })]} />)).not.toContain("partners.flisk.si");
  });
  test("flagged: waiting for a Moderator, and it does not go live (AC-11)", () => {
    const t = text(html(<MyLaunchesView state="default" me={me} rows={[row({ state: "flagged" })]} />));
    expect(t).toContain("Waiting for a Moderator");
    expect(t).toContain("It does not go live until a Moderator approves it.");
  });
  test("rejected: the reason, a way to edit and Send for review again (AC-11b)", () => {
    const t = text(html(<MyLaunchesView state="default" me={me} rows={[row({ state: "rejected", reject_reason: "The website does not load." })]} />));
    expect(t).toContain("Not approved");
    expect(t).toContain("Reason: The website does not load.");
    expect(t).toContain("Edit");
    expect(t).toContain("Send for review again");
  });
  test("live and revealed rows", () => {
    expect(stateLine(row({ state: "live" })).label).toBe("Live");
    expect(stateLine(row({ state: "revealed" })).detail).toContain("open");
    expect(text(html(<MyLaunchesView state="default" me={me} rows={[row({ state: "revealed" })]} />))).toContain("Results");
  });
  test("the live row never says anything about votes beyond sealed", () => {
    expect(text(html(<MyLaunchesView state="default" me={me} rows={[row({ state: "live" })]} />))).not.toMatch(/\d+ votes?\b|\brank\b/i);
  });
  test("tabs filter: Scheduled, Live, Past", () => {
    const rows = [row({ id: "a", state: "scheduled" }), row({ id: "b", state: "live" }), row({ id: "c", state: "revealed" })];
    expect(rows.filter((r) => inTab(r, "scheduled")).map((r) => r.id)).toEqual(["a"]);
    expect(rows.filter((r) => inTab(r, "live")).map((r) => r.id)).toEqual(["b"]);
    expect(rows.filter((r) => inTab(r, "past")).map((r) => r.id)).toEqual(["c"]);
    expect(rows.filter((r) => inTab(r, "all")).length).toBe(3);
    const t = text(html(<MyLaunchesView state="default" me={me} rows={rows} tab="live" />));
    expect(t).not.toContain("Goes live at");
  });
  test("price_changed: a warning with the update ask (AC-19)", () => {
    const h = html(<MyLaunchesView state="price_changed" me={me} rows={[row()]} changed={[{ listing_id: "p1", name: "Acme" }]} />);
    expect(text(h)).toContain("A price on your pricing page changed.");
    expect(h).toContain('href="/submit/form?listing=p1&amp;price=1"');
  });
  test("empty and loading", () => {
    expect(text(html(<MyLaunchesView state="empty" me={me} rows={[]} />))).toContain("You have not launched anything yet");
    expect(html(<MyLaunchesView state="loading" me={me} rows={[]} />)).toContain("skeleton");
  });
});

const made = (o: Partial<LaunchResultsData> = {}): LaunchResultsData => ({ launch_id: "l1", day: "2026-12-10", rank: 3, score: 140, corrected_at: null, awards: [], maker_view: { votes_received: 171, not_counted: { automated: 22, coordinated_groups: 6, low_trust_accounts: 3 } }, ...o });
const rv = { me, name: "Acme", listingId: "p1", day: "2026-12-10" };

describe("SCR-08 My launch results", () => {
  test("default: votes received, votes' worth not counted by group, rank, score, badge button (AC-15)", () => {
    const t = text(html(<MyResultsView state="default" {...rv} results={made()} />));
    for (const s of ["Rank 3", "Score 140", "Votes received 171", "Votes' worth not counted 31", "Automated", "22", "Coordinated groups", "Low-trust accounts", "Get the launch badge"]) expect(t).toContain(s);
  });
  test("it never shows a voter or a rule", () => {
    const t = text(html(<MyResultsView state="default" {...rv} results={made()} />));
    expect(t).not.toMatch(/voter|account id|threshold|\brules?\b|cluster|\bIP\b/i);
  });
  test("sealed: nothing about votes (AC-02)", () => {
    const t = text(html(<MyResultsView state="sealed" {...rv} results={null} />));
    expect(t).toContain("Votes are sealed.");
    expect(t).not.toMatch(/\d+ votes?\b|Rank|Score/);
  });
  test("corrected: a warning with the correction date (AC-22)", () => {
    const t = text(html(<MyResultsView state="corrected" {...rv} results={made({ corrected_at: "2026-12-12T10:00:00.000Z" })} />));
    expect(t).toContain("These results were corrected.");
    expect(t).toMatch(/re-scored on .*2026/);
  });
  test("pulled: removed by a ban, link to the account notice (AC-18)", () => {
    const h = html(<MyResultsView state="pulled" {...rv} results={made({ rank: null })} />);
    expect(text(h)).toContain("This launch was removed from its day.");
    expect(h).toContain('href="/me/notice"');
  });
  test("public_only: rank and score, nothing about not-counted votes (AC-16)", () => {
    const t = text(html(<MyResultsView state="public_only" {...rv} results={made({ maker_view: undefined })} />));
    expect(t).toContain("Rank 3");
    expect(t).toContain("Only the rank and the score are public.");
    expect(t).not.toMatch(/not counted|Automated|Votes received/);
    // even if a maker_view slipped in, the public state hides it
    expect(text(html(<MyResultsView state="public_only" {...rv} results={made()} />))).not.toContain("Votes received");
  });
  test("loading", () => {
    expect(html(<MyResultsView state="loading" {...rv} results={null} />)).toContain("skeleton");
  });
});

const notice = (o: Partial<NoticeData> = {}): NoticeData => ({ id: "n1", kind: "rejection", subject_id: "p1", body: "Your launch was not approved: the website does not load.", read_at: null, created_at: "2026-12-01T09:00:00.000Z", ...o });

describe("SCR-14 Account notice", () => {
  const ban = notice({ id: "b", kind: "ban", body: "Your account was banned because votes on your launch were organized: 37 accounts. You can appeal from your account page." });
  test("default: banned account sees the reason and an appeal form (AC-18)", () => {
    const t = text(html(<NoticeView state="default" me={me} notices={[ban]} />));
    expect(t).toContain("Your account is banned.");
    expect(t).toContain("37 accounts");
    expect(t).toContain("Send appeal");
  });
  test("appeal_sent and appeal_open show a Banner and no second form", () => {
    const sent = text(html(<NoticeView state="appeal_sent" me={me} notices={[ban]} />));
    expect(sent).toContain("Your appeal was sent.");
    expect(sent).not.toContain("Send appeal");
    const open = text(html(<NoticeView state="appeal_open" me={me} notices={[ban]} />));
    expect(open).toContain("Your appeal is waiting for a Moderator.");
    expect(open).not.toContain("Send appeal");
  });
  test("notices: rejection, price changed, report and appeal outcomes with their links (AC-11b, AC-19, AC-24)", () => {
    const h = html(<NoticeView state="notices" me={me} notices={[notice(), notice({ id: "n2", kind: "price_changed", body: "The price changed." }), notice({ id: "n3", kind: "report_outcome", body: "Your report was handled." })]} />);
    const t = text(h);
    expect(t).toContain("Not approved");
    expect(t).toContain("Price changed");
    expect(t).toContain("Report");
    expect(h).toContain('href="/submit/form?listing=p1&amp;price=1"');
  });
  test("empty", () => {
    expect(text(html(<NoticeView state="empty" me={me} notices={[]} />))).toContain("No notices");
  });
  test("state choice", () => {
    expect(noticeStateOf({ banned: false, appealOpen: false, notices: [] })).toBe("empty");
    expect(noticeStateOf({ banned: false, appealOpen: false, notices: [notice()] })).toBe("notices");
    expect(noticeStateOf({ banned: true, appealOpen: false, notices: [ban] })).toBe("default");
    expect(noticeStateOf({ banned: true, appealOpen: true, notices: [ban] })).toBe("appeal_open");
    expect(noticeStateOf({ banned: true, appealOpen: false, notices: [ban] }, true)).toBe("appeal_sent");
  });
});

describe("the three screens through the loaders", () => {
  let w: World;
  beforeEach(() => {
    w = createWorld();
  });
  test("signed out is sent to sign-in", async () => {
    for (const path of ["/me/launches", "/me/notice", `/me/launches/${w.deps.newId()}/results`]) expect((await page(w, path)).status).toBe(302);
  });
  test("SCR-07 lists the Maker's launch with its state, and only theirs", async () => {
    const a = await liveLaunch(w, { state: "scheduled", day: "2026-12-30" });
    const p = await page(w, "/me/launches", a.maker.cookie);
    expect(p.text).toContain("Maker Product");
    expect(p.text).toContain("Goes live at 00:01 PT on Dec 30, 2026");
    const other = await w.signIn();
    expect((await page(w, "/me/launches", other.cookie)).text).toContain("You have not launched anything yet");
  });
  test("SCR-07 asks for a price update when the price check found a change (AC-19)", async () => {
    const a = await liveLaunch(w, { state: "scheduled", day: "2026-12-30" });
    await w.repos.listings.setPriceState(a.listingId, { price_status: "changed", failed_price_reads: 0, price_changed_on: "2026-12-09" }, w.clock.now, w.clock.now);
    expect((await page(w, "/me/launches", a.maker.cookie)).text).toContain("A price on your pricing page changed.");
  });
  test("SCR-08 on a sealed day shows nothing about votes (AC-02)", async () => {
    const a = await liveLaunch(w);
    const v = await w.signIn();
    await w.call("PUT", `/api/v1/launches/${a.launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } });
    const p = await page(w, `/me/launches/${a.launchId}/results`, a.maker.cookie);
    expect(p.text).toContain("Votes are sealed.");
    expect(p.text).not.toMatch(/Votes received|not counted|Rank \d/);
  });
  test("SCR-08 after the reveal shows the Maker their totals; another person sees the public view (AC-15, AC-16)", async () => {
    const a = await liveLaunch(w);
    const voters = await castAndReveal(w, a.launchId, a.day, 2);
    const mine = await page(w, `/me/launches/${a.launchId}/results`, a.maker.cookie);
    expect(mine.text).toContain("Votes received 2");
    expect(mine.text).toContain("Rank 1");
    const theirs = await page(w, `/me/launches/${a.launchId}/results`, voters[0].cookie);
    expect(theirs.text).toContain("Rank 1");
    expect(theirs.text).not.toContain("Votes received");
    expect(theirs.text).not.toContain("not counted");
  });
  test("SCR-08 shows the correction after a Moderator re-scores the day (AC-22)", async () => {
    const a = await liveLaunch(w);
    const voters = await castAndReveal(w, a.launchId, a.day, 2);
    const mod = await signInModerator(w);
    const res = await w.call("POST", `/api/v1/mod/days/${a.day}/corrections`, { cookie: mod.cookie, body: { zeroed: [{ launch_id: a.launchId, voter_ids: [voters[0].account.id] }], correction_note: "One account was a bot." } });
    expect(res.status).toBe(200);
    expect((await page(w, `/me/launches/${a.launchId}/results`, a.maker.cookie)).text).toContain("These results were corrected.");
  });
  test("SCR-14 for a banned account shows the reason and the appeal form; after an appeal the form is gone (AC-18)", async () => {
    const a = await liveLaunch(w);
    await castAndReveal(w, a.launchId, a.day, 2);
    const caseId = w.deps.newId();
    await w.repos.moderation.createCase({ id: caseId, kind: "ban_review", launch_id: a.launchId, listing_id: a.listingId }, w.clock.now);
    const mod = await signInModerator(w);
    expect((await w.call("POST", "/api/v1/mod/bans", { cookie: mod.cookie, body: { case_id: caseId, launch_id: a.launchId, evidence: "37 accounts from one cluster." } })).status).toBe(201);
    const p = await page(w, "/me/notice", a.maker.cookie);
    expect(p.text).toContain("Your account is banned.");
    expect(p.text).toContain("votes on your launch were organized"); // the reason, not the Moderator's evidence (review 38)
    expect(p.text).not.toContain("37 accounts from one cluster.");
    expect(p.text).toContain("Send appeal");
    expect((await w.call("POST", "/api/v1/me/appeals", { cookie: a.maker.cookie, body: { note: "I did not." } })).status).toBe(201);
    const again = await page(w, "/me/notice", a.maker.cookie);
    expect(again.text).toContain("Your appeal is waiting for a Moderator.");
    expect(again.text).not.toContain("Send appeal");
  });
  test("SCR-14 for a normal account lists notices, or says there are none", async () => {
    const v = await w.signIn();
    expect((await page(w, "/me/notice", v.cookie)).text).toContain("No notices");
    await w.repos.notices.add({ account_id: v.account.id, kind: "rejection", subject_id: null, body: "Your launch was not approved: spam." }, w.clock.now);
    expect((await page(w, "/me/notice", v.cookie)).text).toContain("Your launch was not approved: spam.");
  });
  test("SCR-14: a Maker whose launch was removed after a spam report is offered an appeal, and not when one is already open", async () => {
    const { launchId, maker } = await liveLaunch(w, { day: "2026-12-15", state: "scheduled" });
    await w.repos.launches.setState(launchId, "pulled", w.clock.now);
    const p = await page(w, "/me/notice", maker.cookie);
    expect(p.text).toContain("Appeal a removed launch");
    expect((await w.call("POST", "/api/v1/me/appeals", { cookie: maker.cookie, body: { launch_id: launchId, note: "Real product." } })).status).toBe(201);
    expect((await page(w, "/me/notice", maker.cookie)).text).not.toContain("Appeal a removed launch");
  });
  test("SCR-07: a launch waiting on a day that already started is shown as 'Pick a day'", async () => {
    const { launchId, maker } = await liveLaunch(w, { day: "2026-12-10", state: "scheduled" });
    w.d1.raw.run("update launch_day set state = 'live' where day = '2026-12-10'");
    const p = await page(w, "/me/launches", maker.cookie);
    expect(p.text).toContain("Pick a day");
    expect(launchId).toBeTruthy();
  });
});

test("the old address of a tab leads to its path", async () => {
  const { myLaunchesLoader } = await import("../../src/app/loaders");
  const answer = await myLaunchesLoader({ request: new Request("https://voto.flisk.si/me/launches?tab=live&lang=uk"), context: {} as never, params: {} } as never).catch((r: Response) => r);
  expect([(answer as Response).status, (answer as Response).headers.get("location")]).toEqual([301, "/me/launches/live?lang=uk"]);
});
