import { beforeEach, describe, expect, test } from "bun:test";
import { expectContract } from "../support/contract";
import { createWorld, liveLaunch, type World } from "../support/world";

let w: World;
beforeEach(() => {
  w = createWorld();
});
const report = (cookie: string | undefined, body: object) => w.call("POST", "/api/v1/reports", { cookie, body });

describe("createReport (AC-24)", () => {
  test("a signed-in Voter reports a listing; it lands in the open queue", async () => {
    const { listingId } = await liveLaunch(w);
    const v = await w.signIn();
    const c = await expectContract("createReport", await report(v.cookie, { listing_id: listingId, reason: "spam", note: "Looks like an ad" }), 201);
    expect(c).toMatchObject({ kind: "report", state: "open", listing_id: listingId, report_reason: "spam" });
    expect((await w.repos.moderation.getCase(c.id))!.opened_by).toBe(v.account.id);
  });
  test("a launch report with organized votes names the launch and its listing", async () => {
    const { launchId, listingId } = await liveLaunch(w);
    const v = await w.signIn();
    const c = await expectContract("createReport", await report(v.cookie, { launch_id: launchId, reason: "organized_votes", note: "Same people everywhere" }), 201);
    expect(c).toMatchObject({ launch_id: launchId, listing_id: listingId });
  });
  test("signed out is 401; a bad reason, empty note or long note is 422; an unknown listing is 404", async () => {
    const { listingId } = await liveLaunch(w);
    await expectContract("createReport", await report(undefined, { listing_id: listingId, reason: "spam", note: "x" }), 401);
    const v = await w.signIn();
    const bad = await expectContract("createReport", await report(v.cookie, { listing_id: listingId, reason: "rude", note: "" }), 422);
    expect(Object.keys(bad.details.fields).sort()).toEqual(["note", "reason"]);
    await expectContract("createReport", await report(v.cookie, { listing_id: listingId, reason: "spam", note: "x".repeat(501) }), 422);
    await expectContract("createReport", await report(v.cookie, { reason: "spam", note: "x" }), 422);
    await expectContract("createReport", await report(v.cookie, { listing_id: w.deps.newId(), reason: "spam", note: "x" }), 404);
  });
});

describe("createAppeal (AC-18)", () => {
  async function banned() {
    const { maker, launchId } = await liveLaunch(w);
    const ban = w.deps.newId();
    const caseId = w.deps.newId();
    await w.repos.moderation.createCase({ id: caseId, kind: "ban_review", launch_id: launchId }, w.clock.now);
    await w.repos.moderation.applyBan({ id: ban, account_id: maker.account.id, case_id: caseId, launch_id: launchId, evidence: "e", reason: "r", by: maker.account.id }, w.clock.now);
    return { maker, launchId };
  }
  test("a banned account can appeal its one active ban; the case keeps the ban's launch", async () => {
    const { maker, launchId } = await banned();
    const c = await expectContract("createAppeal", await w.call("POST", "/api/v1/me/appeals", { cookie: maker.cookie, body: { note: "I did not organize it" } }), 201);
    expect(c).toMatchObject({ kind: "appeal", state: "open", launch_id: launchId });
  });
  test("a second appeal while one is open is 409 ban.appeal_open", async () => {
    const { maker } = await banned();
    await w.call("POST", "/api/v1/me/appeals", { cookie: maker.cookie, body: { note: "one" } });
    expect((await expectContract("createAppeal", await w.call("POST", "/api/v1/me/appeals", { cookie: maker.cookie, body: { note: "two" } }), 409)).code).toBe("ban.appeal_open");
  });
  test("no active ban is 404, anonymous is 401, a note over 2000 is 422", async () => {
    const v = await w.signIn();
    await expectContract("createAppeal", await w.call("POST", "/api/v1/me/appeals", { cookie: v.cookie, body: { note: "hi" } }), 404);
    await expectContract("createAppeal", await w.call("POST", "/api/v1/me/appeals", { body: { note: "hi" } }), 401);
    // the contract declares no 422 for this operation (logged gap): the answer is still the standard validation error
    const long = await w.call("POST", "/api/v1/me/appeals", { cookie: v.cookie, body: { note: "x".repeat(2001) } });
    expect(long.status).toBe(422);
    expect(((await long.json()) as any).code).toBe("validation.failed");
  });
});
