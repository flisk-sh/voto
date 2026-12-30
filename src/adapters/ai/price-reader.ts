// Prices from structured data first, then Workers AI within its free allowance (ADR-0010).
// The Maker always confirms, so a misread never becomes a fact on its own.
export interface Plan { name: string; amount_minor: number; currency: string; billing_period: "once" | "month" | "year" }
export interface AiLike { run(model: string, input: { prompt: string; max_tokens?: number; temperature?: number }): Promise<{ response?: string; choices?: { message?: { content?: string }; text?: string }[] }> }
// Cloudflare retires models: llama-3.1-8b-instruct, used before, was withdrawn on 2026-05-30. The current list:
// https://developers.cloudflare.com/workers-ai/models/
export const MODEL = "@cf/ibm-granite/granite-4.0-h-micro";
// The model stops at 256 tokens unless told otherwise, which cut a list of five or more plans in the middle. Ten plans fit in this.
const MAX_TOKENS = 1200;
const PERIODS = ["once", "month", "year"];

function minor(price: unknown): number | null {
  const n = typeof price === "number" ? price : typeof price === "string" ? Number(price.replace(/[^0-9.]/g, "")) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

function collectOffers(node: any, out: any[]) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const n of node) collectOffers(n, out);
    return;
  }
  const t = node["@type"];
  if ((t === "Offer" || t === "AggregateOffer" || (Array.isArray(t) && t.includes("Offer"))) && (node.price !== undefined || node.lowPrice !== undefined)) out.push(node);
  for (const k of ["@graph", "offers", "hasPart", "itemListElement"]) collectOffers(node[k], out);
}

/** Plans from JSON-LD offers in the page. Never throws. */
export function structuredPlans(html: string): Plan[] {
  const plans: Plan[] = [];
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let json: unknown;
    try {
      json = JSON.parse(m[1]);
    } catch {
      continue;
    }
    const offers: any[] = [];
    collectOffers(json, offers);
    for (const o of offers) {
      const amount = minor(o.price ?? o.lowPrice);
      const currency = String(o.priceCurrency ?? "").toUpperCase();
      if (amount === null || !/^[A-Z]{3}$/.test(currency)) continue;
      plans.push({ name: String(o.name ?? "Standard").slice(0, 40) || "Standard", amount_minor: amount, currency, billing_period: "month" });
    }
  }
  return plans;
}

function validatePlans(v: any): Plan[] | null {
  if (!v || !Array.isArray(v.plans) || v.plans.length === 0 || v.plans.length > 10) return null;
  const out: Plan[] = [];
  for (const p of v.plans) {
    if (typeof p?.name !== "string" || p.name.length < 1 || p.name.length > 40) return null;
    if (!Number.isInteger(p.amount_minor) || p.amount_minor < 0) return null;
    if (typeof p.currency !== "string" || !/^[A-Z]{3}$/.test(p.currency)) return null;
    if (!PERIODS.includes(p.billing_period)) return null;
    out.push({ name: p.name, amount_minor: p.amount_minor, currency: p.currency, billing_period: p.billing_period });
  }
  return out;
}

const stripTags = (html: string) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

/** Page text in, `{plans}` or nothing out. A bad answer or a quota error is nothing, never a throw. */
export async function readPrices(html: string, ai: AiLike): Promise<{ source: "structured" | "ai"; plans: Plan[] } | null> {
  const structured = structuredPlans(html);
  if (structured.length) return { source: "structured", plans: structured };
  try {
    const prompt = `Read the pricing text and answer with only JSON: {"plans":[{"name":string,"amount_minor":integer,"currency":"ISO 4217","billing_period":"once"|"month"|"year"}]}. Use {"plans":[]} when no price is stated.\n\n${stripTags(html).slice(0, 8000)}`;
    const res = await ai.run(MODEL, { prompt, max_tokens: MAX_TOKENS, temperature: 0 });
    const text = res.response ?? res.choices?.[0]?.message?.content ?? res.choices?.[0]?.text ?? ""; // newer models answer in `choices`
    const json = text.slice(Math.max(0, text.indexOf("{")), text.lastIndexOf("}") + 1);
    if (!json.startsWith("{")) {
      // Words instead of JSON mean that it found no price. An answer that is empty or stops inside the JSON is the model's fault.
      if (text.trim() && !text.includes("{")) return null;
      throw new Error(text.trim() ? "the answer stopped inside its JSON" : "the answer was empty");
    }
    const plans = validatePlans(JSON.parse(json));
    return plans ? { source: "ai", plans } : null;
  } catch (e) {
    console.error("prices were not read by Workers AI:", e instanceof Error ? e.message.slice(0, 200) : "unknown error");
    return null;
  }
}
