// Server-side loaders of the pages. They read through the same API handlers as the JSON API (never D1 directly) and are
// kept out of the route modules so the browser bundle holds no server code.

import { data, redirect } from "react-router";
import { choosePartner, type PartnerCard } from "../adapters/ads/client";
import { CLAIM_TTL_MS } from "../api/claims";
import { dailyOrderKey } from "../api/results";
import { addDays, ptDay } from "../domain/launch/calendar";
import { isSharedHost, productKey } from "../domain/launch/product-key";
import { canMoveDay } from "../domain/launch/rules";
import type { ListedProduct } from "./components/listed";
import { api, type LoaderArgs, loadMe } from "./context";
import { asUrl, emptyForm, type FieldsIn, formFromFields, isPastedLink } from "./lib/listing-form";
import { type BadgeLoaderData, embedCode } from "./routes/badge";
import type { BoardData, BoardLoaderData } from "./routes/board";
import type { ClaimLoaderData } from "./routes/claim";
import type { DayResultsData, ResultsLoaderData } from "./routes/dayResults";
import type { GuideLoaderData } from "./routes/guide";
import type { ListingData, ListingLoaderData, MentionData } from "./routes/listing";
import type { ModCaseLoaderData, VoteRow, VotesView } from "./routes/modCase";
import type { CaseItem, ModQueueLoaderData } from "./routes/modQueue";
import type { MyLaunchesLoaderData, MyLaunchRow, Tab } from "./routes/myLaunches";
import type { LaunchResultsData, MyResultsLoaderData } from "./routes/myResults";
import type { NoticeData, NoticeLoaderData } from "./routes/notice";
import type { ReportLoaderData } from "./routes/report";
import { type SignInData, safeNext } from "./routes/signIn";
import type { SubmitFormLoaderData } from "./routes/submitForm";
import type { SubmitLinkLoaderData } from "./routes/submitLink";

/** SCR-01. The same page for everybody, signed in or not (ADR-0004): the person's own votes come from the browser. */
export async function boardLoader({ context }: LoaderArgs): Promise<BoardLoaderData> {
  const [board, partner, listed] = await Promise.all([api<BoardData>(context, "GET", "/api/v1/days/today/board"), boardPartner(context.deps), listedProducts(context.deps)]);
  return { me: null, board: board.status === 200 ? board.body : null, voted: [], now: context.deps.now(), partner, listed };
}

/** How many listed products the board shows, and how many of the newest take turns. */
const LISTED_SHOWN = 12;
const LISTED_POOL = 200;

/** Products Voto listed itself (ADR-0016): another set each day, the same for everybody. */
async function listedProducts(deps: LoaderArgs["context"]["deps"]): Promise<ListedProduct[]> {
  try {
    const day = ptDay(deps.now());
    const all = await deps.repos.listings.listUnclaimed(LISTED_POOL);
    return all.sort((a, b) => dailyOrderKey(day, a.id) - dailyOrderKey(day, b.id)).slice(0, LISTED_SHOWN)
      .map((l) => ({ id: l.id, name: l.name, tagline: l.tagline, category: l.category, logo_url: l.logo_url, from_flisk: l.product_key.endsWith(".flisk.si") }));
  } catch {
    return []; // the board never fails because of this list
  }
}

/** How many products of the same category a product's page shows, and how many of the newest take turns. */
const SIMILAR_SHOWN = 3;
const SIMILAR_POOL = 30;

/** Listed products like this one: another set each day, the same for everybody. */
async function similarProducts(deps: LoaderArgs["context"]["deps"], l: { id: string; category: string }): Promise<ListedProduct[]> {
  try {
    const day = ptDay(deps.now());
    const all = await deps.repos.listings.listUnclaimedIn(l.category, l.id, SIMILAR_POOL);
    return all.sort((a, b) => dailyOrderKey(day, a.id) - dailyOrderKey(day, b.id)).slice(0, SIMILAR_SHOWN)
      .map((x) => ({ id: x.id, name: x.name, tagline: x.tagline, category: x.category, logo_url: x.logo_url, from_flisk: x.product_key.endsWith(".flisk.si") }));
  } catch {
    return []; // the page never fails because of this list
  }
}

/** The Maker's public name and picture (spec §6.1); nothing else of the account leaves the server. */
async function makerOf(deps: LoaderArgs["context"]["deps"], makerId: string | null): Promise<ListingLoaderData["maker"]> {
  const a = makerId ? await deps.repos.accounts.get(makerId) : null;
  return a && a.state === "active" ? { name: a.display_name, avatar_url: a.avatar_url } : null;
}

/** The one partner card under the board (ADR-0015). The day's products are read only when there is a partner to compare them with. */
async function boardPartner(deps: LoaderArgs["context"]["deps"]): Promise<PartnerCard | null> {
  try {
    const answer = await deps.partners?.();
    if (!answer) return null;
    const today = answer.cards.length ? await deps.repos.launches.cardsByDay(ptDay(deps.now()), ["live", "scheduled"]) : [];
    return choosePartner(answer, today.map((x) => x.listing.product_key.split("/")[0] ?? ""));
  } catch {
    return null; // the board never waits for, or fails because of, a card
  }
}

/** Voto's first month: an earlier day never existed, so it stays a missing page rather than an empty one. */
const FIRST_DAY = "2026-11-01";

/** SCR-02. A day that is not revealed yet goes back to today's board (the API answers 409 day.sealed). */
export async function resultsLoader({ context, params }: LoaderArgs): Promise<ResultsLoaderData> {
  const day = params.day ?? "";
  const [me, res] = await Promise.all([loadMe(context), api<DayResultsData>(context, "GET", `/api/v1/days/${day}/results`)]);
  if (res.status === 409) throw redirect("/");
  const today = ptDay(context.deps.now());
  // A real past day on which nothing launched has no results row: it is an empty day, not a missing page (the board links to yesterday).
  if (res.status === 404 && /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= FIRST_DAY && day < today && !Number.isNaN(Date.parse(`${day}T00:00:00Z`)))
    return { me, results: { day, state: "final", revealed_at: "", corrected_at: null, correction_note: null, final_at: null, items: [], has_next: false }, today };
  if (res.status !== 200) throw new Response("Not found", { status: 404 });
  return { me, results: res.body, today: new Date(context.deps.now()).toISOString().slice(0, 10) };
}

/**
 * SCR-04. Opening this address never signs anybody in: the button goes to /auth/start, login.flisk.si sends the person back to
 * /auth/done with a short-lived signed token, and that Worker route checks the state this browser stored (src/worker.ts).
 * `?error=1` is where a sign-in that did not finish comes back to.
 */
export async function signInLoader({ request, context }: LoaderArgs): Promise<SignInData | Response> {
  const url = new URL(request.url);
  const next = safeNext(url.searchParams.get("next"));
  const me = await loadMe(context);
  if (me && me.account.state === "active") return redirect(next);
  return { me, next, error: url.searchParams.get("error") === "1" };
}

/** SCR-03. Facts and mentions through the read endpoints; the launch and the person's own vote through the same repos the API uses. */
export async function listingLoader({ context, params }: LoaderArgs): Promise<ListingLoaderData> {
  const id = params.listingId ?? "";
  const [me, res, men] = await Promise.all([loadMe(context), api<ListingData>(context, "GET", `/api/v1/listings/${id}`), api<{ items: MentionData[] }>(context, "GET", `/api/v1/listings/${id}/mentions?limit=10`)]);
  const now = context.deps.now();
  const empty = { me, listing: null, mentions: [], launch: null, voted: false, result: null, now, lockAt: null, maker: null, similar: [] };
  if (res.status !== 200) return data(empty, { status: 404 }) as unknown as ListingLoaderData; // SCR-03's not_found state, with the status a crawler needs (review major 28)
  const launches = await context.deps.repos.launches.getByListing(id);
  const cur = launches.find((l) => l.state !== "rejected" && l.state !== "pulled") ?? null;
  const day = cur ? await api<{ vote_lock_at?: string }>(context, "GET", `/api/v1/days/${cur.day}/board`) : null;
  const votes = me && cur ? await api<{ launch_ids: string[] }>(context, "GET", `/api/v1/days/${cur.day}/my-votes`) : null;
  const rs = cur ? await api<{ rank: number; score: number }>(context, "GET", `/api/v1/launches/${cur.id}/results`) : null;
  const [maker, similar] = await Promise.all([makerOf(context.deps, res.body.maker_id), similarProducts(context.deps, res.body)]);
  return {
    maker, similar, me, listing: res.body, mentions: (men.body?.items ?? []).filter((m) => namesProduct(m, res.body.name)), launch: cur ? { id: cur.id, day: cur.day, state: cur.state } : null,
    voted: !!cur && !!votes?.body?.launch_ids?.includes(cur.id), result: rs?.status === 200 ? { rank: rs.body.rank, score: rs.body.score } : null, now, lockAt: day?.body?.vote_lock_at ?? null,
  };
}

/** SCR-11. A signed-out person signs in first and comes back here (AC-24). */
export async function reportLoader({ request, context, params }: LoaderArgs): Promise<ReportLoaderData | Response> {
  const id = params.listingId ?? "";
  const me = await loadMe(context);
  const url = new URL(request.url);
  if (!me) throw redirect(`/sign-in?next=${encodeURIComponent(url.pathname + url.search)}`);
  const res = await api<ListingData>(context, "GET", `/api/v1/listings/${id}`);
  if (res.status !== 200) throw new Response("Not found", { status: 404 });
  const launchId = url.searchParams.get("launch");
  return { me, listing: { id, name: res.body.name }, launchId: launchId && /^[0-9a-f-]{36}$/i.test(launchId) ? launchId : null };
}

const toSignIn = (request: Request) => {
  const url = new URL(request.url);
  return redirect(`/sign-in?next=${encodeURIComponent(url.pathname + url.search)}`);
};

/** SCR-05. Only a signed-in person submits; a link from a Ranker redirect arrives in `?link=` and is kept in the field (AC-31). */
export async function submitLinkLoader({ request, context }: LoaderArgs): Promise<SubmitLinkLoaderData> {
  const me = await loadMe(context);
  if (!me) throw toSignIn(request);
  const q = new URL(request.url).searchParams;
  return { me, link: q.get("link") ?? "", invalid: q.get("invalid") === "1" };
}

/**
 * SCR-06. `?link=` is read by the page after it opens, through the import endpoint (AC-25); an unreadable page keeps the link as the website (AC-26).
 * `?listing=` edits an existing listing; `&price=1` is the price-only form a price-changed ask links to (AC-19).
 */
export async function submitFormLoader({ request, context }: LoaderArgs): Promise<SubmitFormLoaderData> {
  const me = await loadMe(context);
  if (!me) throw toSignIn(request);
  const q = new URL(request.url).searchParams;
  const now = context.deps.now();
  const base = { me, today: ptDay(now), imported: [] as string[], importFailed: false, edit: null as SubmitFormLoaderData["edit"] };
  const listingId = q.get("listing");
  if (listingId) {
    const res = await api<ListingData>(context, "GET", `/api/v1/listings/${listingId}`);
    if (res.status !== 200 || res.body.maker_id !== me.account.id) throw new Response("Not found", { status: 404 });
    const launches = await context.deps.repos.launches.getByListing(listingId);
    const launch = launches.find((l) => l.state !== "rejected" && l.state !== "pulled") ?? null;
    const priceOnly = q.get("price") === "1";
    const canLaunch = !launches.length && !priceOnly; // claimed and never launched: this form gives it its first launch day
    const values = formFromFields(res.body as unknown as FieldsIn, launch?.day ?? "");
    if (canLaunch && values.pricing_model === "quote") values.pricing_model = ""; // nobody checked the price: the Maker picks it
    const live = launch?.state === "live";
    return {
      ...base, values,
      edit: { listingId, launchId: launch?.id ?? null, live, canLaunch, dayLocked: launch ? !canMoveDay(now, { day: launch.day, state: launch.state as any }, (await context.deps.repos.launches.getDay(launch.day))?.state) : !canLaunch, priceOnly },
    };
  }
  const link = asUrl(q.get("link") ?? "");
  if (!link) return { ...base, values: emptyForm() };
  if (!isPastedLink(link)) throw redirect(`/submit?link=${encodeURIComponent(link)}&invalid=1`);
  // Opening this address reads nothing and spends no limit: the page posts the link to the import endpoint after it opens (R14).
  return { ...base, values: { ...emptyForm(), website_url: isSharedHost(link) ? "" : link }, importLink: link };
}

/** SCR-07. The Maker's launches through the API; a changed price is read per listing so the page can ask for the update (AC-19). */
export async function myLaunchesLoader({ request, context, params }: LoaderArgs): Promise<MyLaunchesLoaderData> {
  // Each tab has its own path (.github ADR-0024); `?tab=`, the address before, leads there.
  const url = new URL(request.url);
  const old = url.searchParams.get("tab");
  if (old !== null) {
    url.searchParams.delete("tab");
    throw redirect(`/me/launches${["scheduled", "live", "past"].includes(old) ? `/${old}` : ""}${url.search}`, 301);
  }
  const me = await loadMe(context);
  if (!me) throw toSignIn(request);
  const res = await api<{ items: { launch: Omit<MyLaunchRow, "listing_name">; listing_name: string }[] }>(context, "GET", "/api/v1/me/launches?limit=100");
  const items = res.body?.items ?? [];
  const dayStates = await context.deps.repos.launches.dayStates(items.filter((i) => i.launch.state === "scheduled").map((i) => i.launch.day));
  // one read of the Maker's listings, not one request per listing (free plan: 50 subrequests per invocation): their logos and changed prices
  const mine = await context.deps.repos.listings.listByMaker(me.account.id);
  const logos = new Map(mine.map((l) => [l.id, l.logo_url]));
  const sites = new Map(mine.map((l) => [l.id, l.website_url]));
  const rows = items.map((i) => ({ ...i.launch, listing_name: i.listing_name, logo_url: logos.get(i.launch.listing_id) ?? null, website_url: sites.get(i.launch.listing_id) ?? null, needs_day: i.launch.state === "scheduled" && (dayStates.get(i.launch.day) ?? "scheduled") !== "scheduled" }));
  const tab = params?.tab;
  if (tab && !["scheduled", "live", "past"].includes(tab)) throw redirect("/me/launches");
  const changed: MyLaunchesLoaderData["changed"] = mine.filter((l) => l.price_status === "changed").map((l) => ({ listing_id: l.id, name: l.name }));
  // a claimed product with no launch yet is on no other page of its Maker: without it here a claim looks lost
  const launched = new Set(items.map((i) => i.launch.listing_id));
  const waiting = mine.filter((l) => l.origin === "seed" && !launched.has(l.id)).map((l) => ({ listing_id: l.id, name: l.name, logo_url: l.logo_url }));
  return { me, rows, waiting, changed, tab: (["scheduled", "live", "past"].includes(tab ?? "") ? tab : "all") as Tab };
}

/** SCR-08. Sealed days show nothing; the Maker also gets the not-counted totals from the API, anyone else gets the public view (AC-15, AC-16). */
export async function myResultsLoader({ request, context, params }: LoaderArgs): Promise<MyResultsLoaderData> {
  const me = await loadMe(context);
  if (!me) throw toSignIn(request);
  const id = params.launchId ?? "";
  const launch = /^[0-9a-f-]{36}$/i.test(id) ? await context.deps.repos.launches.get(id) : null;
  if (!launch) throw new Response("Not found", { status: 404 });
  const listing = await context.deps.repos.listings.get(launch.listing_id);
  const res = await api<LaunchResultsData>(context, "GET", `/api/v1/launches/${id}/results`);
  const base = { me, name: listing?.name ?? "", logoUrl: listing?.logo_url ?? null, listingId: launch.listing_id, launchId: id, day: launch.day, isMaker: launch.maker_id === me.account.id };
  if (res.status === 409) return { ...base, results: null, sealed: true, pulled: false };
  if (res.status !== 200) return { ...base, results: null, sealed: launch.state === "live" || launch.state === "scheduled", pulled: launch.state === "pulled" };
  return { ...base, results: res.body, sealed: false, pulled: launch.state === "pulled" || res.body.rank === null };
}

/** SCR-14. Open to a banned account: the notices include the ban reason; an open appeal is read so the form is not offered twice (AC-18). */
export async function noticeLoader({ request, context }: LoaderArgs): Promise<NoticeLoaderData> {
  const me = await loadMe(context);
  if (!me) throw toSignIn(request);
  const res = await api<{ items: NoticeData[] }>(context, "GET", "/api/v1/me/notices?limit=50");
  const banned = me.account.state === "banned";
  const appealOpen = !!(await context.deps.repos.moderation.openAppeal(me.account.id));
  // launches removed after an approved spam report can be appealed one at a time (a banned launch is appealed with the ban)
  const ban = banned ? await context.deps.repos.moderation.activeBan(me.account.id) : null;
  const removed = banned ? [] : (await context.deps.repos.launches.listByMaker(me.account.id)).filter((l) => l.state === "pulled" && l.id !== ban?.launch_id);
  const names = removed.length ? new Map((await context.deps.repos.listings.getMany(removed.map((l) => l.listing_id))).map((l) => [l.id, l.name])) : new Map<string, string>();
  // Opening this page is reading the notices: mark them read, so the "N new" badge clears. This visit still shows which ones were new.
  const notices = res.body?.items ?? [];
  const unread = notices.filter((n) => !n.read_at);
  if (unread.length) await Promise.all(unread.map((n) => context.deps.repos.notices.markRead(n.id, me.account.id, context.deps.now())));
  const seen = { ...me, unread_notices: Math.max(0, me.unread_notices - unread.length) };
  return { me: seen, notices, banned, appealOpen: banned && appealOpen, removed: appealOpen ? [] : removed.map((l) => ({ launch_id: l.id, name: names.get(l.listing_id) ?? "Your launch" })) };
}

/** SCR-09. The badge code and preview for the Maker's own launch. */
export async function badgeLoader({ request, context, params }: LoaderArgs): Promise<BadgeLoaderData> {
  const me = await loadMe(context);
  if (!me) throw toSignIn(request);
  const id = params.launchId ?? "";
  const launch = /^[0-9a-f-]{36}$/i.test(id) ? await context.deps.repos.launches.get(id) : null;
  const listing = launch ? await context.deps.repos.listings.get(launch.listing_id) : null;
  if (!launch || !listing || launch.maker_id !== me.account.id) throw new Response("Not found", { status: 404 });
  const origin = new URL(request.url).origin;
  const day = await context.deps.repos.launches.getDay(launch.day);
  return {
    me, listingId: listing.id, name: listing.name, logoUrl: listing.logo_url, embed: embedCode(origin, listing.id), imageUrl: `/badge/${listing.id}.svg`,
    verifiedAt: listing.badge_verified_at ? new Date(listing.badge_verified_at).toISOString() : null, revealed: day?.state === "revealed" || day?.state === "final",
  };
}

/** SCR-15. The guide is only text: the one read is who is signed in, for the top of the page. */
export async function guideLoader({ context }: LoaderArgs): Promise<GuideLoaderData> {
  return { me: await loadMe(context) };
}

/** SCR-10. Starts (or reuses) the person's pending claim so the page can show the code (AC-30). Starting a claim twice returns the same open claim. */
export async function claimLoader({ request, context, params }: LoaderArgs): Promise<ClaimLoaderData> {
  const me = await loadMe(context);
  if (!me) throw toSignIn(request);
  const id = params.listingId ?? "";
  const res = await api<ListingData>(context, "GET", `/api/v1/listings/${id}`);
  if (res.status !== 200) throw new Response("Not found", { status: 404 });
  const origin = new URL(request.url).origin;
  const base = { me, listingId: id, name: res.body.name, logoUrl: res.body.logo_url, badgeCode: embedCode(origin, id), code: null as string | null, claimId: null as string | null };
  if (me.account.state === "banned") return { ...base, state: "banned" };
  if (res.body.maker_id === me.account.id) return { ...base, state: "yours" };
  const hasMaker = res.body.maker_id !== null;
  // Reading a page never changes anything: an open claim is shown, and a new one starts from the button (a POST).
  const open = await context.deps.repos.listings.pendingClaim(id, me.account.id);
  if (open && context.deps.now() - open.created_at < CLAIM_TTL_MS) return { ...base, hasMaker, code: open.code, claimId: open.id, state: "default" };
  return { ...base, hasMaker, state: "default" };
}

/**
 * `/claim?site=<website>`: one link for every invitation (ADR-0019). A listed product opens its claim page, any other website the
 * launch form with the link filled in. It only leads to a page on Voto, and it proves and changes nothing.
 */
export async function claimFinderLoader({ request, context }: LoaderArgs): Promise<Response> {
  const site = new URL(request.url).searchParams.get("site")?.trim() ?? "";
  if (!isPastedLink(site)) return redirect("/submit");
  const link = asUrl(site);
  const key = isSharedHost(link) ? null : productKey(link, null); // a page on a shared host is no product's own website
  const listing = key ? await context.deps.repos.listings.getByProductKey(key) : null;
  return redirect(listing ? `/claim/${listing.id}` : `/submit?link=${encodeURIComponent(link)}`);
}

/** SCR-12. Not a Moderator: the API answers mod.forbidden and the page shows nothing about the queue (AC-17). */
export async function modQueueLoader({ request, context }: LoaderArgs): Promise<ModQueueLoaderData> {
  const me = await loadMe(context);
  if (!me) throw toSignIn(request);
  const after = new URL(request.url).searchParams.get("after");
  const res = await api<{ items: CaseItem[]; has_next: boolean; next_cursor: string | null }>(context, "GET", `/api/v1/mod/cases?state=open&limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`);
  if (res.status === 403) return { me, denied: true, cases: [], hasNext: false, next: null, correctionDays: [] };
  const today = ptDay(context.deps.now());
  const correctionDays: string[] = [];
  for (let i = 1; i <= 3; i++) {
    const day = addDays(today, -i);
    if ((await context.deps.repos.launches.getDay(day))?.state === "revealed") correctionDays.push(day);
  }
  return { me, denied: false, cases: res.body?.items ?? [], hasNext: !!res.body?.has_next, next: res.body?.next_cursor ?? null, correctionDays };
}

/** SCR-13. The case, its listing, and (for a ban review) the per-vote detail, which the API gives only after the reveal (AC-21). */
export async function modCaseLoader({ request, context, params }: LoaderArgs): Promise<ModCaseLoaderData> {
  const me = await loadMe(context);
  if (!me) throw toSignIn(request);
  const res = await api<ModCaseLoaderData["c"]>(context, "GET", `/api/v1/mod/cases/${params.caseId}`);
  const none = { me, denied: true, c: null as unknown as ModCaseLoaderData["c"], listing: null, votes: null, day: null };
  if (res.status === 403) return none;
  if (res.status !== 200) throw new Response("Not found", { status: 404 });
  const c = res.body;
  const listing = c.listing_id ? await api<ModCaseLoaderData["listing"]>(context, "GET", `/api/v1/listings/${c.listing_id}`) : null;
  let votes: VotesView | null = null;
  let day: ModCaseLoaderData["day"] = null;
  if (c.kind === "ban_review" && c.launch_id) {
    const launch = await context.deps.repos.launches.get(c.launch_id);
    if (launch) day = { day: launch.day, state: (await context.deps.repos.launches.getDay(launch.day))?.state ?? "live" };
    const v = await api<{ items: VoteRow[]; next_cursor: string | null }>(context, "GET", `/api/v1/mod/launches/${c.launch_id}/votes?limit=100`);
    if (v.status === 200) votes = { kind: "table", rows: v.body.items, next: v.body.next_cursor };
    else votes = v.status === 410 ? { kind: "expired" } : { kind: "sealed" };
  }
  return { me, denied: false, c, listing: listing?.status === 200 ? listing.body : null, votes, day };
}

/** A mention counts only when its title or address names the product as a whole word: "Stop And Frisk" is not a mention of Flisk. */
export function namesProduct(m: { title?: string | null; url: string }, name: string): boolean {
  const n = name.trim().toLowerCase();
  if (!n) return false;
  const words = n.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${words.split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[^\\p{L}\\p{N}]*")}($|[^\\p{L}\\p{N}])`, "iu");
  return re.test(m.title ?? "") || re.test(m.url);
}
