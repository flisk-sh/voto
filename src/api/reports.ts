import { Outcome } from "../domain/errors";
import { validReportReason } from "../domain/moderation/cases";
import { requireAccount } from "./auth";
import { isUuid, ok, readJson } from "./http";
import { caseBody } from "./serialize";
import type { Handler } from "./types";

const fail = (fields: Record<string, string>) => new Outcome("validation.failed", { fields });
const text = (v: unknown, max: number) => typeof v === "string" && v.trim().length >= 1 && v.length <= max;

export const handlers: Record<string, Handler> = {
  // AC-24: a signed-in Voter reports a listing or a launch; it goes to the Moderators' queue.
  createReport: async (ctx) => {
    const account = await requireAccount(ctx);
    const b = await readJson<{ reason?: string; note?: unknown; listing_id?: string | null; launch_id?: string | null }>(ctx);
    const problems: Record<string, string> = {};
    if (typeof b.reason !== "string" || !validReportReason(b.reason)) problems.reason = "Pick spam, wrong or organized votes.";
    if (!text(b.note, 500)) problems.note = "Say what is wrong in 1 to 500 characters.";
    for (const k of ["listing_id", "launch_id"] as const) if (b[k] != null && (typeof b[k] !== "string" || !isUuid(b[k]!))) problems[k] = "That is not a valid id.";
    if (b.listing_id == null && b.launch_id == null) problems.listing_id = "Say which listing or launch you report.";
    if (Object.keys(problems).length) throw fail(problems);

    const launch = b.launch_id ? await ctx.deps.repos.launches.get(b.launch_id) : null;
    if (b.launch_id && !launch) throw new Outcome("resource.not_found");
    const listingId = b.listing_id ?? launch!.listing_id;
    if (!(await ctx.deps.repos.listings.get(listingId))) throw new Outcome("resource.not_found");
    if (launch && b.listing_id && launch.listing_id !== b.listing_id) throw fail({ launch_id: "That launch belongs to another listing." });

    const id = ctx.deps.newId();
    await ctx.deps.repos.moderation.createCase({ id, kind: "report", listing_id: listingId, launch_id: launch?.id ?? null, opened_by: account.id, report_reason: b.reason, note: b.note as string }, ctx.deps.now());
    return ok(caseBody((await ctx.deps.repos.moderation.getCase(id))!), 201);
  },

  // A banned account reaches this: it must be able to appeal (allowBanned). Without a launch_id it appeals the account's active ban;
  // with one it appeals the removal of that launch after an approved spam report (user decision ASK 10).
  createAppeal: async (ctx) => {
    const account = await requireAccount(ctx, { allowBanned: true });
    const { note, launch_id } = await readJson<{ note?: unknown; launch_id?: unknown }>(ctx);
    if (!text(note, 2000)) throw fail({ note: "Explain your appeal in 1 to 2000 characters." });
    if (launch_id !== undefined && (typeof launch_id !== "string" || !isUuid(launch_id))) throw fail({ launch_id: "That is not a valid id." });
    let launchId: string;
    if (launch_id === undefined) {
      const ban = await ctx.deps.repos.moderation.activeBan(account.id);
      if (!ban) throw new Outcome("ban.not_found");
      launchId = ban.launch_id;
    } else {
      const launch = await ctx.deps.repos.launches.get(launch_id as string);
      if (!launch || launch.maker_id !== account.id || launch.state !== "pulled") throw new Outcome("resource.not_found");
      launchId = launch.id;
    }
    if (await ctx.deps.repos.moderation.openAppeal(account.id)) throw new Outcome("ban.appeal_open");
    const id = ctx.deps.newId();
    await ctx.deps.repos.moderation.createCase({ id, kind: "appeal", launch_id: launchId, opened_by: account.id, note: note as string }, ctx.deps.now());
    return ok(caseBody((await ctx.deps.repos.moderation.getCase(id))!), 201);
  },
};
