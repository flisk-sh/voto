// Trust rules: code is open, thresholds are a deploy-time secret (ADR-0011).
export interface TrustRules {
  version: string;
  trust: {
    floor: number; // trust of a brand-new account with no activity, above 0
    age_full_days: number;
    activity_full_days: number;
    age_weight: number;
    activity_weight: number;
    full_trust_at: number; // trust at or above this counts as "counted", below is "low_trust"
    /** A vote whose browser check failed or did not run keeps this share of its trust (ADR-0006: lowers trust, never zero). Default 0.5. */
    unverified_factor?: number;
  };
  coordination: { window_ms: number; min_cluster_size: number; key_fields: string[] };
  automation_signal_fields: string[];
}

export class TrustRulesUnavailable extends Error {
  constructor(reason: string) {
    super(`trust rules unavailable: ${reason}`);
    this.name = "TrustRulesUnavailable";
  }
}

/** Parse the secret. Never falls back to guessed numbers. The message never echoes the secret. */
export function parseTrustRules(secret: string | undefined | null): TrustRules {
  if (!secret) throw new TrustRulesUnavailable("not set");
  let v: any;
  try {
    v = JSON.parse(secret);
  } catch {
    throw new TrustRulesUnavailable("not valid JSON");
  }
  const t = v?.trust;
  const c = v?.coordination;
  const nums = [t?.floor, t?.age_full_days, t?.activity_full_days, t?.age_weight, t?.activity_weight, t?.full_trust_at, c?.window_ms, c?.min_cluster_size];
  if (typeof v?.version !== "string" || nums.some((n) => typeof n !== "number") || !Array.isArray(c?.key_fields) || !Array.isArray(v?.automation_signal_fields))
    throw new TrustRulesUnavailable("missing fields");
  if (t.floor <= 0 || t.floor > 1) throw new TrustRulesUnavailable("floor must be above 0 and at most 1"); // a new account still counts a little (AC-13)
  if (t.unverified_factor !== undefined && (typeof t.unverified_factor !== "number" || t.unverified_factor <= 0 || t.unverified_factor > 1)) throw new TrustRulesUnavailable("unverified_factor must be above 0 and at most 1");
  return v as TrustRules;
}
