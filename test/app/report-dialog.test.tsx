import { beforeEach, describe, expect, test } from "bun:test";
import { ReportForm, reportErrors } from "../../src/app/components/report-dialog";
import { ReportView, sendReport } from "../../src/app/routes/report";
import { html, page, text } from "../support/render";
import { createWorld, liveLaunch, type World } from "../support/world";

describe("SCR-11 states", () => {
  test("default: a listing offers spam and wrong facts, a note and two buttons (AC-24)", () => {
    const t = text(html(<ReportForm target="listing" />));
    expect(t).toContain("Report this listing");
    expect(t).toContain("Spam");
    expect(t).toContain("Wrong facts");
    expect(t).not.toContain("Organized votes");
    expect(t).toContain("Short note");
    expect(t).toContain("Send report");
    expect(t).toContain("Cancel");
  });
  test("a launch is reported for organized votes only", () => {
    const t = text(html(<ReportForm target="launch" />));
    expect(t).toContain("Report this launch");
    expect(t).toContain("Organized votes");
    expect(t).not.toContain("Wrong facts");
  });
  test("a listing with a launch offers all three reasons", () => {
    const t = text(html(<ReportForm target="both" />));
    for (const s of ["Spam", "Wrong facts", "Organized votes"]) expect(t).toContain(s);
  });
  test("it is a form on the page: no dialog element and a way back (review 19, 43)", () => {
    const h = html(<ReportForm target="listing" />);
    expect(h).not.toContain("<dialog");
    expect(text(h)).toContain("Cancel");
  });
  test("field_errors: no reason and an empty note are both named, nothing is sent", () => {
    expect(reportErrors("", "  ")).toEqual({ reason: "Pick a reason.", note: "Write a short note for the Moderators." });
    expect(reportErrors("spam", "x")).toEqual({});
    const t = text(html(<ReportForm target="listing" state="field_errors" />));
    expect(t).toContain("Pick a reason.");
    expect(t).toContain("Write a short note for the Moderators.");
  });
  test("sending: the Send button is loading and Cancel is disabled", () => {
    const h = html(<ReportForm target="listing" state="sending" initialReason="spam" initialNote="x" />);
    expect(h).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>)[\s\S])*Cancel/);
  });
  test("thanks: thanks and the promise of an outcome (AC-24)", () => {
    const t = text(html(<ReportForm target="listing" state="thanks" />));
    expect(t).toContain("Thank you for the report.");
    expect(t).toContain("dismissed, listing fixed or removed, or a ban review opened");
    expect(t).toContain("Done");
  });
  test("a server problem shows inside the dialog", () => {
    expect(text(html(<ReportForm target="listing" serverError="The report could not be sent." />))).toContain("The report could not be sent.");
  });
});

describe("report sending", () => {
  const body = { listing_id: "p1", launch_id: null, reason: "spam" as const, note: "n" };
  test("posts JSON and returns null when saved", async () => {
    const calls: { url: string; method?: string }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method });
      return new Response("{}", { status: 201 });
    }) as unknown as typeof fetch;
    expect(await sendReport(body, f)).toBeNull();
    expect(calls).toEqual([{ url: "/api/v1/reports", method: "POST" }]);
  });
  test("a failure returns a message", async () => {
    expect(await sendReport(body, (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch)).toContain("could not be sent");
    expect(await sendReport(body, (async () => new Response("{}", { status: 429 })) as unknown as typeof fetch)).toContain("many reports");
  });
});

describe("SCR-11 through the loader", () => {
  let w: World;
  beforeEach(() => {
    w = createWorld();
  });
  test("a signed-out person is sent to sign-in first and comes back (AC-24)", async () => {
    const a = await liveLaunch(w);
    const p = await page(w, `/listings/${a.listingId}/report`);
    expect(p.status).toBe(302);
    expect(p.headers.get("location")).toBe(`/sign-in?next=${encodeURIComponent(`/listings/${a.listingId}/report`)}`);
  });
  test("a signed-in voter sees the dialog for the listing", async () => {
    const a = await liveLaunch(w);
    const v = await w.signIn();
    const p = await page(w, `/listings/${a.listingId}/report`, v.cookie);
    expect(p.status).toBe(200);
    expect(p.text).toContain("Maker Product");
    expect(p.text).toContain("Report this listing");
  });
  test("with a launch id the form also offers organized votes (review 17)", async () => {
    const a = await liveLaunch(w);
    const v = await w.signIn();
    const t = (await page(w, `/listings/${a.listingId}/report?launch=${a.launchId}`, v.cookie)).text;
    expect(t).toContain("Organized votes");
    expect(t).toContain("Spam");
  });
  test("the listing page links to the report form with its launch, so organized votes can be reported (review 17)", async () => {
    const a = await liveLaunch(w);
    const v = await w.signIn();
    const p = await page(w, `/listings/${a.listingId}`, v.cookie);
    expect(p.html).toContain(`/listings/${a.listingId}/report?launch=${a.launchId}`);
  });
  test("the report page is a form on the page, not a dialog that needs a script to open (review 19)", async () => {
    const a = await liveLaunch(w);
    const v = await w.signIn();
    const p = await page(w, `/listings/${a.listingId}/report`, v.cookie);
    expect(p.html).not.toContain("<dialog");
    expect(p.html).toContain("Send report");
    expect(p.html).toContain("Short note");
  });
  test("an unknown listing is a 404", async () => {
    const v = await w.signIn();
    expect((await page(w, "/listings/00000000-0000-7000-8000-000000000999/report", v.cookie)).status).toBe(404);
  });
  test("the view renders the thanks state", () => {
    const me = { account: { id: "a", provider: "github", display_name: "Ada", avatar_url: null, state: "active" as const }, unread_notices: 0, is_moderator: false };
    expect(text(html(<ReportView data={{ me, listing: { id: "p1", name: "P" }, launchId: null }} state="thanks" />))).toContain("Thank you for the report.");
  });
});
