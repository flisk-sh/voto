import { type Plan, readPrices, structuredPlans } from "../adapters/ai/price-reader";
import { scanMarkup } from "../domain/seal/scan";
import { Outcome } from "../domain/errors";
import { isSharedHost } from "../domain/launch/product-key";
import { requireAccount } from "./auth";
import { ok, readJson } from "./http";
import { classifyLink, extractFacts, productSiteLink } from "./import/extract";
import type { Handler } from "./types";

/**
 * Not set by any document (review ASK 11): named limits, start at 20 an hour and 40 a day per person and 300 a day for the site.
 * The per-person day cap is well below the site's, so one account cannot use up the site's allowance for everyone.
 */
export const IMPORTS_PER_HOUR = 20;
export const IMPORTS_PER_ACCOUNT_PER_DAY = 40;
export const IMPORTS_PER_DAY = 300;

const isFetchableLink = (url: string): boolean => {
  try {
    const u = new URL(url.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
};
const PERIOD_WORD = { month: "monthly", year: "yearly", once: "one-time" } as const;
/** A listing holds one plan per name and currency, and many pages call the monthly and the yearly plan the same: name them apart. */
export function distinctPlans(plans: Plan[]): Plan[] {
  const unique = plans.filter((p, i) => plans.findIndex((q) => q.name === p.name && q.currency === p.currency && q.amount_minor === p.amount_minor && q.billing_period === p.billing_period) === i);
  const taken = new Set<string>();
  return unique.map((p) => {
    const twins = unique.filter((q) => q.name === p.name && q.currency === p.currency);
    const word = new Set(twins.map((q) => q.billing_period)).size === twins.length && twins.length > 1 ? ` ${PERIOD_WORD[p.billing_period]}` : "";
    let name = word ? `${p.name.slice(0, 40 - word.length)}${word}` : p.name;
    for (let n = 2; taken.has(`${name}|${p.currency}`); n++) name = `${p.name.slice(0, 37)} ${n}`;
    taken.add(`${name}|${p.currency}`);
    return { ...p, name };
  });
}
const unreadable = (url: string) => new Outcome("import.unreadable", { website_url: url });

export const handlers: Record<string, Handler> = {
  // Saves nothing: the Maker checks every field and submits through submitListing (AC-25, AC-26).
  importFromLink: async (ctx) => {
    const account = await requireAccount(ctx);
    // validated first: a request that is not an import does not use up anyone's allowance
    const { url } = await readJson<{ url?: unknown }>(ctx);
    if (typeof url !== "string" || url.length > 2048) throw new Outcome("validation.failed", { fields: { url: "Paste a link to your product." } });
    if (!isFetchableLink(url)) throw new Outcome("validation.failed", { fields: { url: "Paste a link to your product that starts with http:// or https://." } }); // a junk link uses no allowance (N14)
    if (!(await ctx.deps.repos.imports.allow(ctx.deps.newId(), account.id, ctx.deps.now(), { perAccountPerHour: IMPORTS_PER_HOUR, perAccountPerDay: IMPORTS_PER_ACCOUNT_PER_DAY, perDay: IMPORTS_PER_DAY })))
      throw new Outcome("rate.limited"); // before any outside call
    const fetcher = ctx.deps.fetcher();
    const page = await fetcher.fetchPublic(url); // an address that is not public is refused here too
    if (!page.ok) throw unreadable(url);
    const src = classifyLink(page.url);
    // A Product Hunt page only points at the product: its facts and price are read from the product's own website, when that can be read.
    let own: typeof page | null = null;
    if (src.kind === "product_hunt") {
      const link = productSiteLink(page.text, page.url);
      const site = link ? await fetcher.fetchPublic(link) : null;
      if (site?.ok && !isSharedHost(site.url)) own = site;
    }
    const factsPage = own ?? page;
    const facts = extractFacts(factsPage.text, factsPage.url, isSharedHost(factsPage.url));
    const fields: Record<string, unknown> = {};
    const imported: string[] = [];
    const put = (k: string, v: unknown) => { fields[k] = v; imported.push(k); };
    if (facts.name) put("name", facts.name);
    if (facts.tagline) put("tagline", facts.tagline);
    if (facts.logo_url) put("logo_url", facts.logo_url);
    if (facts.picture_url) put("picture_url", facts.picture_url);
    // a description with a rank or a count in it would only come back as a field to fix
    if (facts.description && !scanMarkup(facts.description.replace(/</g, "&lt;"), "import").length) put("description", facts.description);
    put("platforms", src.platforms);
    put("kind", src.listingKind);
    if (src.kind === "app_store" || src.kind === "play_store") put("app_store_url", page.url);
    else if (src.kind === "website") put("website_url", page.url);
    // A code host, package index or Product Hunt page holds many products: it is never the product's own website (AC-09, AC-25).
    // The Maker gives the real website; the link only fills the facts.
    if (src.kind === "repo") put("source_repo", page.url);
    if (own) put("website_url", own.url);

    let price_source: "structured" | "ai" | null = null;
    // never a pricing page on a host that holds many products (GitHub's, Product Hunt's): it is the host's price, not the product's
    if (facts.pricing_link && !isSharedHost(facts.pricing_link)) {
      const pricing = await fetcher.fetchPublic(facts.pricing_link);
      if (pricing.ok) {
        const read: { source: "structured" | "ai"; plans: Plan[] } | null = ctx.deps.ai
          ? await readPrices(pricing.text, ctx.deps.ai)
          : (() => { const p = structuredPlans(pricing.text); return p.length ? { source: "structured" as const, plans: p } : null; })();
        if (read?.plans.length) {
          price_source = read.source;
          put("plans", distinctPlans(read.plans).slice(0, 10));
          put("pricing_model", read.plans.some((p) => p.billing_period !== "once") ? "subscription" : "one_time");
          put("pricing_url", pricing.url);
        }
      }
    }
    return ok({ fields, imported, price_source });
  },
};
