// The job events of contracts/events.md as TypeScript types. Additive changes only; handlers ignore unknown fields.
export interface EventEnvelope<T extends string, D> {
  event_id: string;
  event_type: T;
  version: 1;
  occurred_at: string;
  run_key: string;
  data: D;
}
export type DayStarted = EventEnvelope<"day.started", { day: string }>;
export type DayRevealed = EventEnvelope<"day.revealed", { day: string; rules_version?: string; launch_count?: number }>;
export type DayFinalized = EventEnvelope<"day.finalized", { day: string }>;
export type SeedBatch = EventEnvelope<"catalog.seed_batch", { cursor: string | null; batch_size: number }>;
export type PriceCheckDue = EventEnvelope<"listing.price_check_due", { listing_id: string; pricing_url: string; week: string }>;
export type MentionsDue = EventEnvelope<"listing.mentions_due", { listing_id: string; name: string; website_url: string | null; slot: string }>;
export type BadgeRecheckDue = EventEnvelope<"listing.badge_recheck_due", { listing_id: string; website_url: string }>;
export type VotoEvent = DayStarted | DayRevealed | DayFinalized | SeedBatch | PriceCheckDue | MentionsDue | BadgeRecheckDue;

export function makeEvent<E extends VotoEvent>(type: E["event_type"], runKey: string, data: E["data"], now: number, id: string): E {
  return { event_id: id, event_type: type, version: 1, occurred_at: new Date(now).toISOString(), run_key: runKey, data } as E;
}

const TYPES = ["day.started", "day.revealed", "day.finalized", "catalog.seed_batch", "listing.price_check_due", "listing.mentions_due", "listing.badge_recheck_due"];
/** Required envelope fields present and a known type; anything else is ignored by handlers. */
export function isEvent(v: unknown): v is VotoEvent {
  const e = v as Partial<VotoEvent> | null;
  return !!e && typeof e === "object" && typeof e.event_id === "string" && typeof e.event_type === "string" && TYPES.includes(e.event_type) && e.version === 1
    && typeof e.occurred_at === "string" && typeof e.run_key === "string" && !!e.data && typeof e.data === "object";
}
