import type { TrustRules } from "./rules";

export type Reason = "counted" | "self" | "automated" | "coordinated" | "low_trust";

export interface VoteInput {
  voter_id: string;
  launch_id: string;
  cast_at: number;
  is_self: boolean;
  turnstile_ok: boolean;
  provider: "github" | "google";
  provider_age_days: number;
  voto_active_days: number;
  signals: Record<string, unknown>;
}
export interface VoteScore {
  voter_id: string;
  launch_id: string;
  trust: number;
  reason: Reason;
  cluster_id: string | null;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Trust of an honest account from its age and activity: a floor above 0 up to 1. */
export function baseTrust(v: Pick<VoteInput, "provider_age_days" | "voto_active_days">, r: TrustRules): number {
  const t = r.trust;
  const age = clamp01(v.provider_age_days / t.age_full_days);
  const act = clamp01(v.voto_active_days / t.activity_full_days);
  const earned = clamp01(t.age_weight * age + t.activity_weight * act);
  return clamp01(t.floor + (1 - t.floor) * earned);
}

function isAutomated(v: VoteInput, r: TrustRules): boolean {
  // Only proven automation is zero. A failed or missing browser check is not proof (ADR-0006): it lowers trust, see scoreVotes.
  return r.automation_signal_fields.some((f) => v.signals[f] === true);
}

/** Votes sharing a signal key that land inside one window, in a group of at least the minimum size. */
function coordinatedClusters(votes: VoteInput[], r: TrustRules): Map<string, string> {
  const out = new Map<string, string>(); // voter_id|launch_id -> cluster id
  const groups = new Map<string, VoteInput[]>();
  for (const v of votes) {
    for (const f of r.coordination.key_fields) {
      const key = v.signals[f];
      if (typeof key !== "string" || key === "") continue;
      const g = `${v.launch_id}|${f}|${key}`;
      (groups.get(g) ?? groups.set(g, []).get(g)!).push(v);
    }
  }
  for (const [g, vs] of groups) {
    vs.sort((a, b) => a.cast_at - b.cast_at);
    const n = r.coordination.min_cluster_size;
    for (let i = 0; i + n <= vs.length; i++) {
      if (vs[i + n - 1].cast_at - vs[i].cast_at <= r.coordination.window_ms)
        for (let j = i; j < vs.length && vs[j].cast_at - vs[i].cast_at <= r.coordination.window_ms; j++)
          out.set(`${vs[j].voter_id}|${vs[j].launch_id}`, g);
    }
  }
  return out;
}

/** Score every vote of a day. One main reason per vote, in the order self, automated, coordinated, low trust. */
export function scoreVotes(votes: VoteInput[], rules: TrustRules): VoteScore[] {
  const clusters = coordinatedClusters(votes, rules);
  return votes.map((v) => {
    const base = { voter_id: v.voter_id, launch_id: v.launch_id };
    if (v.is_self) return { ...base, trust: 0, reason: "self" as const, cluster_id: null };
    if (isAutomated(v, rules)) return { ...base, trust: 0, reason: "automated" as const, cluster_id: null };
    const cluster = clusters.get(`${v.voter_id}|${v.launch_id}`);
    if (cluster) return { ...base, trust: 0, reason: "coordinated" as const, cluster_id: cluster };
    const trust = baseTrust(v, rules) * (v.turnstile_ok ? 1 : (rules.trust.unverified_factor ?? 0.5));
    return { ...base, trust, reason: trust >= rules.trust.full_trust_at ? ("counted" as const) : ("low_trust" as const), cluster_id: null };
  });
}
