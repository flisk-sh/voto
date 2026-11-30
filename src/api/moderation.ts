import type { CaseRow } from "../adapters/d1/types";
import { rewriteRanks } from "../adapters/dayvotes/ranks";
import type { Deps } from "../app/deps";
import { Outcome } from "../domain/errors";
import { approvalOutcome } from "../domain/launch/rules";
import { decideBan } from "../domain/moderation/ban";
import { type Decision, decideCase } from "../domain/moderation/cases";
import { canSeeVoteDetail, voteDetailExpired } from "../domain/moderation/detail";
import { reissueAwards } from "../jobs/awards";
import { requireModerator } from "./auth";
import { iso, isPtDay, isUuid, ok, readJson, startAfter } from "./http";
import { notify } from "./notify";
import { caseBody, dayResultsBody } from "./serialize";
import type { Ctx, Handler } from "./types";

const fail = (fields: Record<string, string>) => new Outcome("validation.failed", { fields });
const page = (q: URLSearchParams) => ({ after: q.get("after"), limit: Math.min(100, Math.max(1, Number(q.get("limit") ?? 20) || 20)) });

async function loadCase(ctx: Ctx): Promise<CaseRow> {
  const c = isUuid(ctx.params.case_id) ? await ctx.deps.repos.moderation.getCase(ctx.params.case_id) : null;
  if (!c) throw new Outcome("resource.not_found");
  return c;
}
/** Pages and boards are re-keyed by the day's version, so only the badge (the one unversioned snapshot) needs a delete (review lap 2, R32). */
const dropViews = async (deps: Deps, listingId?: string) => {
  if (listingId) await deps.snapshots.dropListing(listingId);
};

/** Pull a launch off its day. A revealed day is ranked again without it and its pages are rebuilt. */
async function pullLaunch(d: Deps, launch: { id: string; day: string; listing_id: string }, now: number) {
  await d.repos.launches.setState(launch.id, "pulled", now);
  const day = await d.repos.launches.getDay(launch.day);
  if (day && (day.state === "revealed" || day.state === "final")) await rewriteRanks(d.repos, launch.day, now);
  await d.repos.launches.touchDay(launch.day, now);
  await dropViews(d, launch.listing_id);
}

export const handlers: Record<string, Handler> = {
  listCases: async (ctx) => {
    await requireModerator(ctx);
    const q = ctx.url.searchParams;
    const state = q.get("state") ?? "open";
    const kind = q.get("kind");
    if (!["open", "decided"].includes(state)) throw fail({ state: "Use open or decided." });
    const all = (await ctx.deps.repos.moderation.listCases(state as "open" | "decided", kind)) as CaseRow[];
    const { after, limit } = page(q);
    const start = startAfter(all, after, (c) => c.id);
    const slice = all.slice(start, start + limit);
    return ok({ items: slice.map(caseBody), has_next: start + limit < all.length, has_prev: start > 0, next_cursor: start + limit < all.length ? slice.at(-1)!.id : null });
  },

  getCase: async (ctx) => {
    await requireModerator(ctx);
    return ok(caseBody(await loadCase(ctx)));
  },

  decideCase: async (ctx) => {
    const mod = await requireModerator(ctx);
    const c = await loadCase(ctx);
    const b = await readJson<{ decision?: string; decision_reason?: unknown }>(ctx);
    const problems: Record<string, string> = {};
    if (!["approved", "rejected", "upheld", "dismissed"].includes(String(b.decision))) problems.decision = "Use approved, rejected, upheld or dismissed.";
    if (typeof b.decision_reason !== "string" || b.decision_reason.trim() === "" || b.decision_reason.length > 1000) problems.decision_reason = "Give a reason of 1 to 1000 characters.";
    const verdict = decideCase({ kind: c.kind as any, state: c.state }, b.decision as Decision, String(b.decision_reason ?? ""));
    if (verdict.kind === "refused" && verdict.code === "case.already_decided") throw new Outcome("case.already_decided");
    if (Object.keys(problems).length || verdict.kind === "refused") throw fail(Object.keys(problems).length ? problems : { decision: "That decision does not fit this kind of case." });
    const decision = b.decision as Decision;
    const reason = b.decision_reason as string;
    const now = ctx.deps.now();
    const d = ctx.deps;

    let appealText: string | null = null; // what an upheld removal appeal did, in the Maker's notice
    if (c.kind === "appeal" && decision === "upheld") {
      const found = c.opened_by ? await d.repos.moderation.activeBan(c.opened_by) : null;
      const ban = found && found.launch_id === c.launch_id ? found : null; // the appeal of a ban names the banned launch; another launch is an appeal of a removal
      if (ban) {
        await d.repos.moderation.upholdAppeal({ case_id: c.id, ban_id: ban.id, account_id: ban.account_id, launch_id: ban.launch_id, reason, by: mod.id }, now);
        const launch = await d.repos.launches.get(ban.launch_id);
        if (launch) {
          await rewriteRanks(d.repos, launch.day, now);
          await reissueAwards(d, launch.day, now);
          await dropViews(d, launch.listing_id);
        }
      } else {
        if (!(await d.repos.moderation.decideCase(c.id, decision, reason, mod.id, now))) throw new Outcome("case.already_decided");
        // An appeal of a launch pulled on a report. A launch whose flag case is still open goes back to flagged (the Moderator has
        // not decided it yet, N16). A day that is still unrevealed gets the launch back; a day that has passed cannot, so the launch
        // waits for the Maker to pick a new day and the notice says exactly that (N3).
        const launch = c.launch_id ? await d.repos.launches.get(c.launch_id) : null;
        const day = launch ? await d.repos.launches.getDay(launch.day) : null;
        if (launch?.state === "pulled") {
          const openFlag = (await d.repos.moderation.casesFor({ launch_id: launch.id })).some((x) => x.kind === "flagged_submission" && x.state === "open");
          const open = !!day && (day.state === "scheduled" || day.state === "live");
          let back: "flagged" | "live" | "scheduled" = "scheduled";
          if (openFlag) back = "flagged";
          else if (open && day.state === "live") back = "live";
          await d.repos.launches.setState(launch.id, back, now);
          await d.repos.launches.touchDay(launch.day, now);
          await dropViews(d, launch.listing_id);
          if (openFlag) appealText = `Your appeal was upheld. Your launch is back, and a Moderator still has to decide its review. ${reason}`;
          else if (open) appealText = `Your appeal was upheld. Your launch is back on its day. ${reason}`;
          else appealText = `Your appeal was upheld, but the launch day of your launch has passed, so it could not go back on it. Pick a new launch day, 2 to 60 days ahead, from My launches (Edit). ${reason}`;
        }
      }
    } else if (!(await d.repos.moderation.decideCase(c.id, decision, reason, mod.id, now))) throw new Outcome("case.already_decided");

    const target = c.opened_by ? await d.repos.accounts.get(c.opened_by) : null;
    if (c.kind === "flagged_submission" && c.launch_id) {
      const launch = await d.repos.launches.get(c.launch_id);
      if (launch) {
        const maker = await d.repos.accounts.get(launch.maker_id);
        if (decision === "approved") {
          await d.repos.launches.setState(launch.id, "scheduled", now, { reject_reason: null });
          // Approved after its day went live: it cannot start that day. The Maker picks a new day, 2 to 60 days ahead (spec section 8,
          // user decision ASK 8); nothing is picked for them. The day's state decides, not the clock (review lap 2, R15).
          if (approvalOutcome((await d.repos.launches.getDay(launch.day))?.state) === "pick_new_day" && maker)
            await notify(d, maker, "report_outcome", launch.id, "A Moderator approved your launch, but its launch day had already started. Pick a new launch day, 2 to 60 days ahead, from My launches (Edit).");
        } else {
          await d.repos.launches.setState(launch.id, "rejected", now, { reject_reason: reason }); // the listing stays visible to the Maker (AC-11b)
          if (maker) await notify(d, maker, "rejection", launch.id, `Your launch was not approved: ${reason} You can fix it and send it for review again.`, "Your Voto launch was not approved");
        }
        await d.snapshots.dropListing(launch.listing_id);
      }
    } else if (c.kind === "appeal" && target) {
      await notify(d, target, "appeal_outcome", c.id, decision === "upheld" ? appealText ?? `Your appeal was upheld. Your account and launch are restored. ${reason}` : `Your appeal was not upheld. ${reason}`, "Your Voto appeal");
    } else if (c.kind === "report") {
      let pulled = false;
      const listing = c.listing_id ? await d.repos.listings.get(c.listing_id) : null;
      const makerOf = listing?.maker_id ? await d.repos.accounts.get(listing.maker_id) : null;
      if (decision === "approved" && c.report_reason === "organized_votes" && c.launch_id)
        await d.repos.moderation.createCase({ id: d.newId(), kind: "ban_review", listing_id: c.listing_id, launch_id: c.launch_id, opened_by: mod.id, note: `Opened from a report: ${c.note ?? ""}` }, now);
      else if (decision === "approved" && c.report_reason === "spam") {
        // Spam pulls the launch, but only while its day is not revealed: a revealed launch is never pulled on a report (user decision ASK 10).
        const launches = c.launch_id ? [await d.repos.launches.get(c.launch_id)] : await d.repos.launches.getByListing(c.listing_id!);
        const running = launches.find((l) => l && l.state !== "pulled" && l.state !== "rejected");
        const day = running ? await d.repos.launches.getDay(running.day) : null;
        if (running && (running.state === "scheduled" || running.state === "live" || running.state === "flagged") && day && (day.state === "scheduled" || day.state === "live")) {
          await pullLaunch(d, running, now);
          pulled = true;
          if (makerOf) await notify(d, makerOf, "rejection", running.id, `A Moderator found that your launch was spam and removed it from its day: ${reason} If you think this is wrong, you can appeal from your notices page.`, "Your Voto launch was removed");
        } else if (makerOf)
          await notify(d, makerOf, "rejection", listing!.id, `A report about your listing was found to be spam by a Moderator: ${reason} Your launch stays where it is. Fix the listing from My launches (Edit) if something in it needs to change.`, "A report about your Voto listing");
      } else if (decision === "approved" && c.report_reason === "wrong" && makerOf)
        // Wrong facts never pull a launch: the listing goes back to the Maker to fix.
        await notify(d, makerOf, "rejection", listing!.id, `A Moderator found that something on your listing is wrong: ${c.note ?? reason} Please fix the listing from My launches (Edit). Your launch stays where it is. ${reason}`, "Please fix your Voto listing");
      if (target)
        await notify(d, target, "report_outcome", c.id, decision === "dismissed" ? "A Moderator looked at your report and dismissed it."
          : c.report_reason === "organized_votes" ? "A Moderator opened a ban review for the launch you reported."
          : pulled ? "A Moderator approved your report and removed the launch from Voto."
          : c.report_reason === "wrong" ? "A Moderator approved your report. The Maker was asked to fix the listing."
          : "A Moderator approved your report. The launch could not be removed, so nothing changed on the board.");
    } else if (c.kind === "relaunch_request") {
      let waiting = false;
      if (decision === "approved" && c.listing_id && c.opened_by) {
        const all = await d.repos.launches.getByListing(c.listing_id);
        const last = all.find((l) => l.state !== "pulled" && l.state !== "rejected");
        // One product never has two launches at once: only after the last one was revealed (AC-09). The launch is made now,
        // waiting on the day of the first launch, which is over; the Maker picks its day (AC-07, user decision ASK 9).
        if (last && last.state === "revealed") {
          await d.repos.launches.create({ id: d.newId(), listing_id: c.listing_id, maker_id: c.opened_by, day: last.day, state: "scheduled", is_relaunch: true }, now); // the one-launch rule skips relaunches (AC-09)
          waiting = true;
          await d.snapshots.dropListing(c.listing_id);
        }
      }
      if (target) await notify(d, target, "report_outcome", c.id, decision === "approved" ? `A Moderator approved your relaunch request.${waiting ? " Pick a day for it, 2 to 60 days ahead, from My launches (Edit)." : " It cannot be scheduled yet: the product's last launch has not been revealed."}` : `A Moderator did not approve your relaunch request: ${reason}`);
    }
    return ok(caseBody((await d.repos.moderation.getCase(c.id))!));
  },

  // AC-21: per-vote detail opens to Moderators only after the reveal; kept 30 days.
  listLaunchVotes: async (ctx) => {
    await requireModerator(ctx);
    const launch = isUuid(ctx.params.launch_id) ? await ctx.deps.repos.launches.get(ctx.params.launch_id) : null;
    if (!launch) throw new Outcome("resource.not_found");
    const day = await ctx.deps.repos.launches.getDay(launch.day);
    if (!day || !canSeeVoteDetail(day.state)) throw new Outcome("day.sealed");
    if (voteDetailExpired(launch.day, ctx.deps.now())) throw new Outcome("vote.detail_expired");
    const [votes, scores] = await Promise.all([ctx.deps.dayVotes.votes(launch.day, launch.id), ctx.deps.dayVotes.scores(launch.day, launch.id)]);
    if (votes.kind === "sealed" || scores.kind === "sealed") throw new Outcome("day.sealed");
    if (votes.kind === "expired" || scores.kind === "expired") throw new Outcome("vote.detail_expired");
    const byVoter = new Map(scores.rows.map((s) => [s.voter_id, s]));
    const all = votes.rows
      .map((v: any) => {
        const s = byVoter.get(v.voter_id);
        return {
          voter_id: v.voter_id, cast_at: iso(v.cast_at)!, provider: v.provider, provider_age_days: v.provider_age_days, voto_active_days: v.voto_active_days,
          turnstile_ok: !!v.turnstile_ok, is_self: !!v.is_self, trust: s?.trust ?? 0, reason: s?.reason ?? "low_trust", cluster_id: s?.cluster_id ?? null,
        };
      })
      .sort((a, b) => (a.voter_id < b.voter_id ? -1 : 1));
    const { after, limit } = page(ctx.url.searchParams);
    const start = startAfter(all, after, (v) => v.voter_id);
    const slice = all.slice(start, start + limit);
    return ok({ items: slice, has_next: start + limit < all.length, has_prev: start > 0, next_cursor: start + limit < all.length ? slice.at(-1)!.voter_id : null });
  },

  // AC-18: no ban without evidence, never from a sealed day; the Maker's other listings stay.
  createBan: async (ctx) => {
    const mod = await requireModerator(ctx);
    const b = await readJson<{ case_id?: string; launch_id?: string; evidence?: unknown }>(ctx);
    const problems: Record<string, string> = {};
    if (typeof b.case_id !== "string" || !isUuid(b.case_id)) problems.case_id = "Give the case id.";
    if (typeof b.launch_id !== "string" || !isUuid(b.launch_id)) problems.launch_id = "Give the launch id.";
    if (typeof b.evidence !== "string" || b.evidence.length > 5000) problems.evidence = "Record the evidence in up to 5000 characters.";
    if (Object.keys(problems).length) throw fail(problems);
    const c = await ctx.deps.repos.moderation.getCase(b.case_id!);
    const launch = await ctx.deps.repos.launches.get(b.launch_id!);
    if (!c || !launch) throw new Outcome("resource.not_found");
    if (c.kind !== "ban_review") throw fail({ case_id: "A ban belongs to a ban review case." });
    if (c.launch_id !== launch.id) throw fail({ launch_id: "This case is about another launch." });
    const day = await ctx.deps.repos.launches.getDay(launch.day);
    const verdict = decideBan({ evidence: b.evidence as string, dayState: day?.state ?? "scheduled", accountId: launch.maker_id, launchId: launch.id });
    if (verdict.kind === "refused") throw new Outcome(verdict.code);
    if (c.state === "decided") throw new Outcome("case.already_decided");
    const now = ctx.deps.now();
    const id = ctx.deps.newId();
    await ctx.deps.repos.moderation.applyBan({ id, account_id: launch.maker_id, case_id: c.id, launch_id: launch.id, evidence: b.evidence as string, reason: "Banned with recorded evidence.", by: mod.id }, now);
    await rewriteRanks(ctx.deps.repos, launch.day, now);
    await reissueAwards(ctx.deps, launch.day, now);
    await dropViews(ctx.deps, launch.listing_id);
    const maker = await ctx.deps.repos.accounts.get(launch.maker_id);
    if (maker) await notify(ctx.deps, maker, "ban", id, "Your account was banned because a Moderator found that votes on your launch were organized. Your launch was removed from its day. You can appeal from your account page; a Moderator reads the evidence with your appeal.", "Your Voto account was banned");
    const ban = (await ctx.deps.repos.moderation.getBan(id))!;
    return ok({ id: ban.id, account_id: ban.account_id, case_id: ban.case_id, launch_id: ban.launch_id, evidence: ban.evidence, state: ban.state, lifted_at: iso(ban.lifted_at), created_at: iso(ban.created_at)! }, 201);
  },

  // AC-22: inside the 3-day window the day is re-scored with the proven votes at zero.
  correctDay: async (ctx) => {
    await requireModerator(ctx);
    const day = ctx.params.day;
    if (!isPtDay(day)) throw new Outcome("resource.not_found");
    const b = await readJson<{ zeroed?: { launch_id?: string; voter_ids?: string[]; reason?: string }[]; correction_note?: unknown }>(ctx);
    const problems: Record<string, string> = {};
    if (typeof b.correction_note !== "string" || b.correction_note.trim() === "" || b.correction_note.length > 500) problems.correction_note = "Give a note of 1 to 500 characters.";
    const zeroed = Array.isArray(b.zeroed) ? b.zeroed : [];
    if (!zeroed.length || !zeroed.every((z) => typeof z?.launch_id === "string" && isUuid(z.launch_id) && Array.isArray(z.voter_ids) && z.voter_ids.length > 0 && z.voter_ids.every((v) => typeof v === "string") && (z.reason === undefined || z.reason === "automated" || z.reason === "coordinated")))
      problems.zeroed = "Name at least one launch and the voters to set to zero.";
    if (Object.keys(problems).length) throw fail(problems);
    const d = await ctx.deps.repos.launches.getDay(day);
    if (!d) throw new Outcome("resource.not_found");
    if (d.state === "final") throw new Outcome("day.final");
    if (d.state !== "revealed") throw new Outcome("day.sealed");
    const out = await ctx.deps.dayVotes.rescore(day, zeroed as { launch_id: string; voter_ids: string[]; reason?: "automated" | "coordinated" }[], b.correction_note as string);
    if (out.kind === "refused") throw new Outcome(out.code);
    await dropViews(ctx.deps);
    return ok(await dayResultsBody(ctx.deps, day));
  },
};
