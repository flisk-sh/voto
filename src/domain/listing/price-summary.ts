const PERIOD: Record<string, string> = { month: " a month", year: " a year", once: "" };

/** One line for a board row, from the lowest plan (spec section 5, AC-01). */
export function priceSummary(l: { pricing_model: string; plans: { amount_minor: number; currency: string; billing_period: string }[] }): string {
  if (l.pricing_model === "free") return "Free";
  if (l.pricing_model === "quote") return "Price on request";
  const lowest = [...l.plans].sort((a, b) => a.amount_minor - b.amount_minor)[0];
  if (!lowest) return l.pricing_model === "freemium" ? "Free plan available" : "Price on request";
  const amount = lowest.amount_minor % 100 === 0 ? String(lowest.amount_minor / 100) : (lowest.amount_minor / 100).toFixed(2);
  const base = lowest.amount_minor === 0 ? "Free" : `From ${amount} ${lowest.currency}${PERIOD[lowest.billing_period] ?? ""}`;
  return l.pricing_model === "freemium" && lowest.amount_minor > 0 ? `Free plan, paid ${base.charAt(0).toLowerCase()}${base.slice(1)}` : base;
}
