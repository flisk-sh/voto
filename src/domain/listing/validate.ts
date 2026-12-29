import { isSharedHost } from "../launch/product-key";
import { scanMarkup } from "../seal/scan";

export type PricingModel = "free" | "freemium" | "subscription" | "one_time" | "quote";
export interface PlanInput { name: string; amount_minor: number; currency: string; billing_period: "once" | "month" | "year" }
export interface ListingInput {
  name: string; tagline?: string | null; website_url?: string | null; app_store_url?: string | null; logo_url?: string | null;
  category: string; kind: string; platforms: string[]; pricing_model: PricingModel; plans?: PlanInput[];
  free_trial_days?: number | null; offer?: { text: string; ends_on: string } | null; pricing_url?: string | null;
  refunds?: string | null; source_repo?: string | null;
  picture_url?: string | null; description?: string | null;
}
/** field path -> plain-language reason (AC-08: every failing field is named at once). */
export type FieldProblems = Record<string, string>;

const PAID: PricingModel[] = ["subscription", "one_time"];
export const KINDS = ["software", "app", "hardware", "service"];
export const PRICING_MODELS: PricingModel[] = ["free", "freemium", "subscription", "one_time", "quote"];
const PERIODS = ["once", "month", "year"];

const isStr = (v: unknown): v is string => typeof v === "string";
const httpUrl = (v: unknown): boolean => {
  if (!isStr(v) || v.length > 2048) return false;
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
};

export const MAX_DESCRIPTION = 600;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** Ten million in a currency with cents: above it a price is a slip of the keyboard. */
export const MAX_AMOUNT_MINOR = 1_000_000_000;

/**
 * Every field is checked for its type first, so a wrong type is a named field problem and never a throw (AC-08).
 * `today` (a PT day): also refuse an offer that has already ended, which no page would ever show (AC-20).
 */
export function validateListing(input: ListingInput, today?: string): FieldProblems {
  const p: FieldProblems = {};
  const i = (input ?? {}) as Record<string, any>;
  const len = (v: unknown) => (isStr(v) ? v.trim().length : 0);
  if (!isStr(i.name) || len(i.name) < 1 || i.name.length > 60) p.name = "Give the product a name of 1 to 60 characters.";
  if (i.tagline != null && (!isStr(i.tagline) || i.tagline.length > 70)) p.tagline = "The tagline can be at most 70 characters.";
  if (!isStr(i.category) || len(i.category) < 1 || i.category.length > 40) p.category = "Pick a category of 1 to 40 characters.";
  if (i.description != null && (!isStr(i.description) || i.description.length > MAX_DESCRIPTION)) p.description = `The description can be at most ${MAX_DESCRIPTION} characters.`;
  // a page shown on a sealed day may carry no tally: the daily probe would read "#1" or "500 votes" in it as a leak
  else if (i.description && scanMarkup(esc(i.description), "description").length) p.description = 'Leave out vote counts, ranks and scores, such as "#1".';
  if (!KINDS.includes(i.kind)) p.kind = "Pick what you are launching: software, app, hardware or service.";
  if (!PRICING_MODELS.includes(i.pricing_model)) p.pricing_model = "Pick how it is priced: free, freemium, subscription, one time or quote.";
  if (i.refunds != null && (!isStr(i.refunds) || i.refunds.length > 200)) p.refunds = "The refund note can be at most 200 characters.";
  if (!Array.isArray(i.platforms) || i.platforms.length < 1 || i.platforms.length > 10 || i.platforms.some((x: unknown) => !isStr(x) || x.trim() === "" || x.length > 30))
    p.platforms = "Pick 1 to 10 platforms.";
  for (const f of ["website_url", "app_store_url", "logo_url", "picture_url", "pricing_url", "source_repo"] as const)
    if (i[f] != null && i[f] !== "" && !httpUrl(i[f])) p[f] = "Use a full link that starts with https://.";
  if (!p.website_url && isSharedHost(i.website_url)) p.website_url = "Use your product's own website, not a page on a code host or store.";
  if (!i.website_url && !i.app_store_url) p.website_url = "Give a website or an app store page.";
  if (i.free_trial_days != null && !(typeof i.free_trial_days === "number" && Number.isInteger(i.free_trial_days) && i.free_trial_days >= 1)) p.free_trial_days = "A free trial is a whole number of days, at least 1.";
  const plans: unknown = i.plans ?? [];
  if (!Array.isArray(plans)) p.plans = "Plans must be a list.";
  else if (plans.length > 10) p.plans = "Add at most 10 plans.";
  else {
    if (PAID.includes(i.pricing_model) && plans.length === 0) p.plans = "A paid product needs at least one plan with a price.";
    const seen = new Set<string>();
    plans.forEach((raw, n) => {
      const pl = (raw ?? {}) as Record<string, any>;
      if (!isStr(pl.name) || len(pl.name) < 1 || pl.name.length > 40) p[`plans[${n}].name`] = "A plan name must be 1 to 40 characters.";
      else {
        // the database keeps one plan per name and currency: the common case is a monthly and a yearly "Pro"
        const key = `${pl.name.trim()}|${pl.currency}`;
        if (seen.has(key)) p[`plans[${n}].name`] = "Two plans have this name. Name them apart, such as Pro monthly and Pro yearly.";
        seen.add(key);
      }
      if (!Number.isInteger(pl.amount_minor) || pl.amount_minor < 0) p[`plans[${n}].amount_minor`] = "A price cannot be negative.";
      else if (pl.amount_minor > MAX_AMOUNT_MINOR) p[`plans[${n}].amount_minor`] = "That price is too high. Check the number.";
      else if (PAID.includes(i.pricing_model) && pl.amount_minor === 0) p[`plans[${n}].amount_minor`] = "A paid plan needs a price above 0.";
      if (!isStr(pl.currency) || !/^[A-Z]{3}$/.test(pl.currency)) p[`plans[${n}].currency`] = "Use a 3-letter currency code such as USD.";
      if (!PERIODS.includes(pl.billing_period)) p[`plans[${n}].billing_period`] = "Pick once, per month or per year.";
    });
  }
  if (i.offer != null) {
    const o = i.offer as Record<string, any>;
    if (typeof o !== "object" || !isStr(o.text) || o.text.length > 140) p["offer.text"] = "The offer text can be at most 140 characters.";
    if (typeof o !== "object" || !isStr(o.ends_on) || !/^\d{4}-\d{2}-\d{2}$/.test(o.ends_on) || Number.isNaN(Date.parse(o.ends_on)))
      p["offer.ends_on"] = "A launch offer needs an end date.";
    else if (today && o.ends_on < today) p["offer.ends_on"] = "This offer has already ended. Pick a later end date.";
  }
  return p;
}
