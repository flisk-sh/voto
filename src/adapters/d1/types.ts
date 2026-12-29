export interface PlanRow { name: string; amount_minor: number; currency: string; billing_period: "once" | "month" | "year" }
export interface AccountRow {
  id: string; provider: "github" | "google"; provider_user_id: string; provider_created_at: number; display_name: string;
  avatar_url: string | null; email: string | null; active_days: number; last_active_on: string | null; state: "active" | "banned";
  created_at: number; updated_at: number;
}
export interface NoticeRow { id: string; account_id: string; kind: string; subject_id: string | null; body: string; emailed_at: number | null; read_at: number | null; created_at: number }
export interface ListingRow {
  id: string; product_key: string; app_store_key: string | null; maker_id: string | null; origin: "maker" | "seed"; name: string; tagline: string;
  website_url: string | null; app_store_url: string | null; logo_url: string | null; category: string; kind: string; picture_url?: string | null; description?: string | null;
  platforms: string[]; pricing_model: string; plans: PlanRow[]; free_trial_days: number | null; offer_text: string | null;
  offer_ends_on: string | null; pricing_url: string | null; refunds: string | null; source_repo: string | null;
  badge_verified_at: number | null; price_status: "unchecked" | "ok" | "changed" | "not_checked"; price_changed_on: string | null;
  last_price_check_at: number | null; failed_price_reads: number; created_at: number; updated_at: number;
}
export interface LaunchRow {
  id: string; listing_id: string; maker_id: string; day: string; state: string; is_relaunch: number; spam_reason: string | null;
  reject_reason: string | null; stars_frozen: number | null; created_at: number; updated_at: number;
}
export interface LaunchDayRow {
  day: string; state: "scheduled" | "live" | "revealed" | "final"; launch_count: number; stars_frozen_at: number | null;
  revealed_at: number | null; corrected_at: number | null; correction_note: string | null; final_at: number | null; updated_at: number;
}
export interface ResultRow {
  launch_id: string; day: string; rank: number | null; score: number; votes_received: number; nc_automated: number;
  nc_coordinated: number; nc_low_trust: number; rules_version: string; scored_at: number; updated_at: number;
}
export interface CaseRow {
  id: string; kind: string; state: "open" | "decided"; listing_id: string | null; launch_id: string | null; opened_by: string | null;
  report_reason: string | null; note: string | null; decision: string | null; decision_reason: string | null; decided_by: string | null;
  decided_at: number | null; created_at: number; updated_at: number;
}
export interface BanRow { id: string; account_id: string; case_id: string; launch_id: string; evidence: string; state: "active" | "lifted"; lifted_at: number | null; created_at: number }
export interface JobRow { id: string; job: string; run_key: string; state: "running" | "done" | "failed" | "dead"; attempts: number; cursor: string | null; last_error: string | null; created_at: number; updated_at: number }
export interface MentionRow { id: string; listing_id: string; source: string; author: string | null; title: string | null; url: string; posted_at: number }
export interface ClaimRow { created_at: number; id: string; listing_id: string; account_id: string; code: string; state: "pending" | "claimed" | "expired"; checked_at: number | null; claimed_at: number | null }
