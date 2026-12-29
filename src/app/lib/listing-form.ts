import { addDays } from "../../domain/launch/calendar";
import { MAX_DAYS_AHEAD, MIN_DAYS_AHEAD, validLaunchDay } from "../../domain/launch/rules";
import { type FieldProblems, type ListingInput, type PricingModel, validateListing } from "../../domain/listing/validate";

export type Period = "once" | "month" | "year";
export interface PlanValues { name: string; amount: string; currency: string; period: Period }
export interface FormValues {
  name: string; tagline: string; website_url: string; app_store_url: string; logo_url: string; picture_url: string; description: string; category: string; kind: string; platforms: string[];
  pricing_model: PricingModel | ""; plans: PlanValues[]; free_trial_days: string; offer_text: string; offer_ends_on: string;
  pricing_url: string; refunds: string; source_repo: string; day: string;
}

export const KINDS = ["software", "app", "hardware", "service"];
export const PLATFORMS = ["web", "ios", "android", "macos", "windows", "linux", "cli", "api"];
export const PRICING_MODELS: { value: PricingModel; label: string }[] = [
  { value: "free", label: "Free" }, { value: "freemium", label: "Freemium" }, { value: "subscription", label: "Subscription" },
  { value: "one_time", label: "One-time purchase" }, { value: "quote", label: "Price on request" },
];
export const CATEGORIES = ["developer-tools", "productivity", "design", "marketing", "finance", "education", "health", "games", "ai", "other"];

/** The listing facts a Maker may still change while the launch is live (AC-23). */
export const FACT_KEYS = ["pricing_model", "plans", "free_trial_days", "offer", "pricing_url", "refunds", "source_repo"] as const;
/** A link as people type it: "acme.com" gets its https://. Anything that is not a bare web address is left as it was. */
export function asUrl(text: string): string {
  const t = text.trim();
  return /^[^\s/:?#@]+\.[^\s/:?#@.]+(:\d+)?([/?#]\S*)?$/.test(t) ? `https://${t}` : t;
}
/** A source repo as a link: "owner/name" means GitHub, as the field says. */
export function asRepoUrl(text: string): string {
  const t = text.trim();
  return /^[A-Za-z0-9-]+\/[\w.-]+$/.test(t) ? `https://github.com/${t}` : asUrl(t);
}
export const isPaid = (m: string) => m === "subscription" || m === "one_time";

export const emptyForm = (): FormValues => ({
  name: "", tagline: "", website_url: "", app_store_url: "", logo_url: "", picture_url: "", description: "", category: "", kind: "software", platforms: ["web"], pricing_model: "", plans: [],
  free_trial_days: "", offer_text: "", offer_ends_on: "", pricing_url: "", refunds: "", source_repo: "", day: "",
});

const minorToText = (n: number) => (n % 100 === 0 ? String(n / 100) : (n / 100).toFixed(2));

/** Listing fields as the contract carries them (import result, or a loaded listing). */
export interface FieldsIn {
  name?: string; tagline?: string; website_url?: string | null; app_store_url?: string | null; logo_url?: string | null; picture_url?: string | null; description?: string | null; category?: string; kind?: string; platforms?: string[];
  pricing_model?: string; plans?: { name: string; amount_minor: number; currency: string; billing_period: Period }[] | null; free_trial_days?: number | null;
  offer?: { text: string; ends_on: string } | null; pricing_url?: string | null; refunds?: string | null; source_repo?: string | null;
}

export function formFromFields(f: FieldsIn, day = ""): FormValues {
  const e = emptyForm();
  return {
    ...e, name: f.name ?? "", tagline: f.tagline ?? "", website_url: f.website_url ?? "", app_store_url: f.app_store_url ?? "", logo_url: f.logo_url ?? "", picture_url: f.picture_url ?? "", description: f.description ?? "",
    category: f.category ?? "", kind: f.kind ?? e.kind, platforms: f.platforms ?? e.platforms, pricing_model: (f.pricing_model as PricingModel) ?? "",
    plans: (f.plans ?? []).map((p) => ({ name: p.name, amount: minorToText(p.amount_minor), currency: p.currency, period: p.billing_period })),
    free_trial_days: f.free_trial_days ? String(f.free_trial_days) : "", offer_text: f.offer?.text ?? "", offer_ends_on: f.offer?.ends_on ?? "",
    pricing_url: f.pricing_url ?? "", refunds: f.refunds ?? "", source_repo: f.source_repo ?? "", day,
  };
}

/** "9", "9.99" -> minor units; NaN when it is not a price. */
export function parseAmount(text: string): number {
  const t = text.trim();
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : Number.NaN;
}

const orNull = (s: string) => (s.trim() ? s.trim() : null);
const urlOrNull = (s: string) => orNull(asUrl(s));

/** The price facts and the other listing facts, in contract shape. */
export function toFacts(v: FormValues) {
  const days = Number(v.free_trial_days);
  return {
    pricing_model: v.pricing_model as PricingModel,
    plans: v.plans.map((p) => ({ name: p.name.trim(), amount_minor: parseAmount(p.amount), currency: p.currency.trim().toUpperCase(), billing_period: p.period })),
    free_trial_days: v.free_trial_days.trim() && days >= 1 ? Math.floor(days) : null,
    offer: v.offer_text.trim() || v.offer_ends_on ? { text: v.offer_text.trim(), ends_on: v.offer_ends_on } : null,
    pricing_url: urlOrNull(v.pricing_url), refunds: orNull(v.refunds), source_repo: orNull(asRepoUrl(v.source_repo)),
  };
}

export function toListing(v: FormValues) {
  return {
    name: v.name.trim(), tagline: v.tagline.trim(), website_url: urlOrNull(v.website_url), app_store_url: urlOrNull(v.app_store_url), logo_url: urlOrNull(v.logo_url), picture_url: urlOrNull(v.picture_url), description: orNull(v.description),
    category: v.category.trim(), kind: v.kind, platforms: v.platforms, ...toFacts(v),
  };
}
export const toSubmit = (v: FormValues) => ({ listing: toListing(v), day: v.day });

/** Every field that needs fixing, each with its reason, in one pass (AC-08). Keys follow the API: `plans[0].amount_minor`, `offer.ends_on`, `day`. */
export function validateForm(v: FormValues, today: string, opts: { withDay?: boolean } = { withDay: true }): FieldProblems {
  const l = toListing(v);
  const problems = validateListing({ ...(l as unknown as ListingInput), pricing_model: (v.pricing_model || "free") as PricingModel }, today);
  if (!v.pricing_model) problems.pricing_model = "Pick how the product is priced.";
  if (!v.category.trim()) problems.category = "Pick a category.";
  if (!v.platforms.length) problems.platforms = "Pick at least one platform.";
  v.plans.forEach((p, i) => {
    if (Number.isNaN(parseAmount(p.amount))) problems[`plans[${i}].amount_minor`] = "Enter a price such as 9 or 9.99.";
    else if (isPaid(v.pricing_model) && parseAmount(p.amount) === 0) problems[`plans[${i}].amount_minor`] = "A paid plan needs a price above zero.";
  });
  if (isPaid(v.pricing_model) && !v.plans.length) problems.plans = "A paid product needs at least one plan with a price.";
  if (v.offer_text.trim() && !v.offer_ends_on) problems["offer.ends_on"] = "A launch offer needs an end date.";
  if (!v.offer_text.trim() && v.offer_ends_on) problems["offer.text"] = "Say what the offer is, or clear its end date.";
  if (opts.withDay !== false && !validLaunchDay(today, v.day)) problems.day = `Pick a launch day from ${MIN_DAYS_AHEAD} to ${MAX_DAYS_AHEAD} days ahead.`;
  return problems;
}

export const dayRange = (today: string) => ({ min: addDays(today, MIN_DAYS_AHEAD), max: addDays(today, MAX_DAYS_AHEAD) });

/** What a person reads after a successful submit (AC-07). */
export const submittedMessage = (dayLabel: string, held = false) => held
  ? `Submitted. A Moderator checks this launch first. If it is approved before ${dayLabel}, it goes live that day.`
  : `Submitted. Your launch is on ${dayLabel} and goes live at 00:01 Pacific Time that day.`;

/** Is this text a link a person could have pasted (SCR-05 invalid state)? */
export function isPastedLink(text: string): boolean {
  try {
    const u = new URL(asUrl(text));
    return (u.protocol === "http:" || u.protocol === "https:") && u.hostname.includes(".");
  } catch {
    return false;
  }
}

export type ImportResult =
  | { kind: "ok"; values: FormValues; imported: string[] }
  | { kind: "failed"; website_url: string }
  | { kind: "limited" }
  | { kind: "error" };

/**
 * Reads the pasted page through the import endpoint (AC-25). It is a POST made by the page, not by opening an address: a GET that
 * imports would spend the person's and the site's limits and make an outside fetch on every reload (review lap 2, R14).
 */
const IMPORT_ASKED = "voto-import-asked";
/** The link page records, in this tab, that the person asked to read this link; an address someone else made up has no such record (N11). */
export function markImportAsked(link: string, store: Pick<Storage, "setItem"> | undefined = (globalThis as { sessionStorage?: Storage }).sessionStorage): void {
  try { store?.setItem(IMPORT_ASKED, link.trim()); } catch { /* no storage: the person presses the button on the next page */ }
}
/** True once for a link the person asked to read on the link page; a reload or a crafted address gets false and shows a button instead. */
export function takeImportAsked(link: string, store: Pick<Storage, "getItem" | "removeItem"> | undefined = (globalThis as { sessionStorage?: Storage }).sessionStorage): boolean {
  try {
    const asked = store?.getItem(IMPORT_ASKED) === link.trim();
    if (asked) store?.removeItem(IMPORT_ASKED);
    return asked;
  } catch {
    return false;
  }
}

export async function importListing(link: string, f: typeof fetch = fetch): Promise<ImportResult> {
  try {
    const res = await f("/api/v1/imports", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: link.trim() }) });
    const body = (await res.json().catch(() => ({}))) as { fields?: FieldsIn; imported?: string[]; code?: string; details?: { website_url?: string } };
    if (res.ok && body.fields) return { kind: "ok", values: formFromFields(body.fields), imported: body.imported ?? [] };
    if (res.status === 429) return { kind: "limited" };
    if (res.status === 422 || res.status === 400) return { kind: "failed", website_url: String(body.details?.website_url ?? link.trim()) };
    return { kind: "error" };
  } catch {
    return { kind: "error" };
  }
}
