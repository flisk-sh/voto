import { parseTrustRules, type TrustRules } from "./rules";

/** Rules come only from the deploy-time secret (ADR-0011). Throws TrustRulesUnavailable; never guesses. */
export function loadTrustRules(env: { TRUST_RULES?: string | undefined }): TrustRules {
  return parseTrustRules(env.TRUST_RULES);
}
