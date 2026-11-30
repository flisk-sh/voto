// Builders from data-model.md "Test fixtures": fixed shapes on the example.test domain.
let n = 0;
const uid = (p: string) => `${p}-${String(++n).padStart(4, "0")}`;
export const NOW = 1_800_000_000_000;

export function anAccount(o: { id?: string; provider?: "github" | "google"; ageDays?: number; activeDays?: number } = {}) {
  const id = o.id ?? uid("acct");
  return {
    id, provider: o.provider ?? "github", provider_user_id: `pu-${id}`,
    provider_created_at: NOW - (o.ageDays ?? 400) * 86_400_000, display_name: "Test User",
    avatar_url: null as string | null, email: `user-${id}@example.test`, active_days: o.activeDays ?? 0, last_active_on: null as string | null,
  };
}

export function aListing(o: { id?: string; origin?: "maker" | "seed"; maker?: string | null; pricingModel?: string; plans?: any[] } = {}) {
  const id = o.id ?? uid("lst");
  return {
    id, product_key: `${id}.example.test`, maker_id: o.origin === "seed" ? null : (o.maker ?? "acct-maker"), origin: o.origin ?? "maker",
    name: "Test Product", tagline: "A product for tests", website_url: `https://${id}.example.test`, app_store_url: null as string | null,
    logo_url: null as string | null, category: "tools", kind: "software", platforms: ["web"], pricing_model: o.pricingModel ?? "free",
    plans: o.plans ?? [], free_trial_days: null as number | null, offer_text: null as string | null, offer_ends_on: null as string | null,
    pricing_url: null as string | null, refunds: null as string | null, source_repo: null as string | null,
  };
}

export function aLaunchDay(o: { day?: string; state?: string } = {}) {
  return { day: o.day ?? "2026-12-20", state: o.state ?? "scheduled" };
}
export function aLaunch(o: { id?: string; listing?: string; maker?: string; day?: string; state?: string } = {}) {
  const id = o.id ?? uid("lch");
  return { id, listing_id: o.listing ?? "lst-0001", maker_id: o.maker ?? "acct-maker", day: o.day ?? "2026-12-20", state: o.state ?? "scheduled", is_relaunch: false };
}
export function aVote(o: { voter?: string; launch?: string; turnstileOk?: boolean; isSelf?: boolean; ageDays?: number; activeDays?: number } = {}) {
  return {
    voter_id: o.voter ?? uid("voter"), launch_id: o.launch ?? "lch-0001", cast_at: NOW, is_self: !!o.isSelf, turnstile_ok: o.turnstileOk ?? true,
    provider: "github" as const, provider_age_days: o.ageDays ?? 400, voto_active_days: o.activeDays ?? 30, signals: {} as Record<string, unknown>,
  };
}
export const aCase = (o: { kind?: string; reason?: string; listing?: string; launch?: string; openedBy?: string } = {}) => ({
  id: uid("case"), kind: o.kind ?? "report", listing_id: o.listing ?? null, launch_id: o.launch ?? null, opened_by: o.openedBy ?? null, report_reason: o.reason ?? "spam", note: "Looks wrong",
});
export const aBan = (o: { evidence?: string } = {}) => ({ id: uid("ban"), evidence: o.evidence ?? "twelve accounts from one network" });
export const aClaim = (o: { state?: string } = {}) => ({ id: uid("clm"), code: `voto-claim-${uid("c")}`, state: o.state ?? "pending" });
export const aResult = (o: { launch?: string; score?: number; notCounted?: { automated?: number; coordinated?: number; low_trust?: number } } = {}) => ({
  launch_id: o.launch ?? "lch-0001", day: "2026-12-20", rank: null as number | null, score: o.score ?? 10, votes_received: 12,
  nc_automated: o.notCounted?.automated ?? 0, nc_coordinated: o.notCounted?.coordinated ?? 0, nc_low_trust: o.notCounted?.low_trust ?? 0, rules_version: "sample-1",
});
