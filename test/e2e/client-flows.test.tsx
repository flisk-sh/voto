// The browser code paths of the main flows, run through the same client modules the bundle uses, against the real handlers and a
// real Day votes object (review lap 2, R18: AC-03, AC-04 and AC-07 had no test through the client code).
import { beforeEach, describe, expect, test } from "bun:test";
import { VoteButton } from "../../src/app/components/vote-button";
import { emptyForm, importListing, submittedMessage, toSubmit } from "../../src/app/lib/listing-form";
import { formatPtDay } from "../../src/app/lib/time";
import { castVote, takeBackVote } from "../../src/app/lib/vote-client";
import { applyVoteAnswer } from "../../src/app/lib/vote-state";
import { dayEndsAt } from "../../src/domain/launch/calendar";
import { html, text } from "../support/render";
import { createWorld, liveLaunch, type World } from "../support/world";

let w: World;
beforeEach(() => { w = createWorld(); });
const browserFetch = (cookie: string) => ((url: string, init: RequestInit = {}) =>
  w.call(init.method ?? "GET", url, { cookie, headers: { ...(init.headers as Record<string, string>) }, body: init.body ? JSON.parse(init.body as string) : undefined })) as unknown as typeof fetch;

describe("voting from the browser (AC-03, AC-04)", () => {
  test("AC-03: the vote button's call records the vote, and the voter's own list shows it", async () => {
    const l = await liveLaunch(w);
    const v = await w.signIn({}, 30);
    expect(await castVote(l.launchId, browserFetch(v.cookie))).toEqual({ kind: "voted" });
    const mine = (await (await w.call("GET", `/api/v1/days/${l.day}/my-votes`, { cookie: v.cookie })).json()) as { launch_ids: string[] };
    expect(mine.launch_ids).toEqual([l.launchId]);
  });
  test("AC-03: after the 22:00 lock the call answers locked, and signed out it answers signed_out", async () => {
    const l = await liveLaunch(w);
    expect(await castVote(l.launchId, browserFetch(""))).toEqual({ kind: "signed_out" });
    const v = await w.signIn({}, 30);
    w.clock.now = dayEndsAt(l.day) - 60_000; // past 22:00 PT
    expect((await castVote(l.launchId, browserFetch(v.cookie))).kind).toBe("locked");
  });
  test("AC-04: taking a vote back removes it from the voter's list and from the day's votes", async () => {
    const l = await liveLaunch(w);
    const v = await w.signIn({}, 30);
    await castVote(l.launchId, browserFetch(v.cookie));
    expect(await takeBackVote(l.launchId, browserFetch(v.cookie))).toEqual({ kind: "voted" });
    const mine = (await (await w.call("GET", `/api/v1/days/${l.day}/my-votes`, { cookie: v.cookie })).json()) as { launch_ids: string[] };
    expect(mine.launch_ids).toEqual([]);
    expect((w.dayDbs.get(l.day)!.query("select count(*) n from vote").get() as { n: number }).n).toBe(0);
    expect((await takeBackVote(l.launchId, browserFetch(v.cookie))).kind).toBe("error"); // nothing left to take back
  });
});

describe("what the board does with each answer (AC-03, AC-04, AC-06; review lap 3, N5)", () => {
  test("AC-03: casting twice: the second answer is vote.already_voted, the client reads it as voted, one vote stays, and the button offers the take-back", async () => {
    const l = await liveLaunch(w);
    const v = await w.signIn({}, 30);
    const first = await castVote(l.launchId, browserFetch(v.cookie));
    const second = await castVote(l.launchId, browserFetch(v.cookie));
    expect(first).toEqual({ kind: "voted" });
    expect(second).toEqual({ kind: "voted" });
    expect((w.dayDbs.get(l.day)!.query("select count(*) n from vote").get() as { n: number }).n).toBe(1);
    let view = { voted: [] as string[], locked: false, error: null as string | null };
    view = applyVoteAnswer(view, l.launchId, first, true).view;
    view = applyVoteAnswer(view, l.launchId, second, true).view;
    expect(view.voted).toEqual([l.launchId]); // not twice
    const t = text(html(<VoteButton state="voted" signInHref="/sign-in" onTakeBack={() => {}} />));
    expect(t).toContain("Sealed"); // the pressed button is the way to take it back
    expect(text(html(<VoteButton state="voted" signInHref="/sign-in" confirmOpen />))).toContain("Take it back");
  });
  test("AC-04: a vote taken back, then the day ends: the launch gets no vote at the reveal", async () => {
    const l = await liveLaunch(w);
    const v = await w.signIn({}, 30);
    await castVote(l.launchId, browserFetch(v.cookie));
    await takeBackVote(l.launchId, browserFetch(v.cookie));
    w.clock.now = dayEndsAt(l.day) + 5;
    await w.objs.get(l.day)!.alarm();
    expect((await w.repos.launches.getResult(l.launchId))?.votes_received ?? 0).toBe(0);
  });
});

describe("submitting from the browser (AC-07)", () => {
  test("AC-07: the form's own body creates the listing, makes the voter its Maker, and the message names the day and 00:01 PT", async () => {
    const m = await w.signIn();
    const values = { ...emptyForm(), name: "Acme Notes", tagline: "Notes that sync", website_url: "https://acme.example.test", category: "productivity", pricing_model: "free" as const, day: "2026-12-15" };
    const res = await browserFetch(m.cookie)("/api/v1/listings", { method: "POST", body: JSON.stringify(toSubmit(values)) });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { listing: { id: string; maker_id: string }; launch: { state: string; day: string } };
    expect(body.listing.maker_id).toBe(m.account.id);
    expect(body.launch).toMatchObject({ state: "scheduled", day: "2026-12-15" });
    expect(submittedMessage(formatPtDay(body.launch.day))).toContain("00:01 Pacific Time");
    expect(submittedMessage(formatPtDay(body.launch.day))).toContain(formatPtDay("2026-12-15")); // the day the server answered with, not the one typed
  });
  test("AC-07: an import then a submit: the link fills the form and the form submits", async () => {
    w.pages["https://acme.example.test/"] = "<title>Acme Notes</title><meta name=\"description\" content=\"Notes that sync\">";
    const m = await w.signIn();
    const out = await importListing("https://acme.example.test/", browserFetch(m.cookie));
    if (out.kind !== "ok") throw new Error("import failed");
    const res = await browserFetch(m.cookie)("/api/v1/listings", { method: "POST", body: JSON.stringify(toSubmit({ ...out.values, category: "productivity", pricing_model: "free", day: "2026-12-16" })) });
    expect(res.status).toBe(201);
  });
});
