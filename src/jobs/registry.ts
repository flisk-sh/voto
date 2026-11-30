import { awards } from "./awards";
import { badgeRecheck } from "./badge-recheck";
import { dayStart } from "./day-start";
import type { TickJob } from "./job-run";
import { mentions } from "./mentions";
import { priceCheck } from "./price-check";
import { revealHandoff } from "./reveal-handoff";
import { sealProbe } from "./seal-probe";
import { seed } from "./seed";

/**
 * The jobs in the order a tick runs them. Day jobs come first and always run; the optional jobs come last, so when the outside-call
 * budget runs out mentions are dropped first, then price checks (contracts/events.md, Budget).
 */
export const jobRegistry: Record<string, TickJob> = {
  "day-start": dayStart,
  "reveal-handoff": revealHandoff,
  awards,
  seed,
  "seal-probe": sealProbe,
  "badge-recheck": badgeRecheck,
  "price-check": priceCheck,
  mentions,
};
export type { TickJob };
