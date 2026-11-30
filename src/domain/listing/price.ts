export type PriceStatus = "unchecked" | "ok" | "changed" | "not_checked";
export interface PriceState { price_status: PriceStatus; failed_price_reads: number; price_changed_on: string | null }
export const FAILED_READS_BEFORE_NOT_CHECKED = 2;

/** AC-19 and the US-07 flow: match, changed, or a failed read. */
export function nextPriceState(s: PriceState, check: { outcome: "match" | "changed" | "failed" }, today: string): PriceState {
  if (check.outcome === "match") return { price_status: "ok", failed_price_reads: 0, price_changed_on: null };
  if (check.outcome === "changed")
    return {
      price_status: "changed",
      failed_price_reads: 0,
      price_changed_on: s.price_status === "changed" && s.price_changed_on ? s.price_changed_on : today,
    };
  const failed = s.failed_price_reads + 1;
  return {
    price_status: failed >= FAILED_READS_BEFORE_NOT_CHECKED ? "not_checked" : s.price_status,
    failed_price_reads: failed,
    price_changed_on: s.price_changed_on,
  };
}
