import type { TrustRules } from "../../src/domain/trust/rules";

// SAMPLE numbers for tests only. The live thresholds are a deploy-time secret (ADR-0011).
export const sampleRules: TrustRules = {
  version: "sample-1",
  trust: { floor: 0.2, age_full_days: 100, activity_full_days: 10, age_weight: 0.5, activity_weight: 0.5, full_trust_at: 0.95 },
  coordination: { window_ms: 60_000, min_cluster_size: 3, key_fields: ["network"] },
  automation_signal_fields: ["automation"],
};
