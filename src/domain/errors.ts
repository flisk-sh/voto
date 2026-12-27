// Named domain outcomes (sad.md section 8, Errors). Routes turn these into plain-language bodies.
export const ERROR_MESSAGES = {
  "account.banned": "This account is banned. See your notices to appeal.",
  "account.switched": "You switched to another account in another tab, so nothing was changed. Reload this page.",
  "auth.required": "Sign in with GitHub or Google to continue.",
  "badge.not_found": "We could not find the Voto badge on the site yet. Try again after publishing it.",
  "ban.appeal_open": "An appeal for this ban is already waiting for a Moderator.",
  "ban.evidence_required": "A ban needs recorded evidence that the Maker organized the votes.",
  "ban.not_found": "This account has no active ban to appeal.",
  "case.already_decided": "This case was already decided.",
  "claim.proof_missing": "We could not find the claim code on the site. Put it in a meta tag on your home page or in /.well-known/voto.txt and check again.",
  "day.final": "This day is final and can no longer be re-scored.",
  "day.sealed": "Results open after the day ends at 24:00 Pacific Time.",
  "internal.error": "Something went wrong on our side. Please try again.",
  "import.unreadable": "We could not read that page. We kept the link as your website; please fill in the rest.",
  "launch.day_move_closed": "The launch day can be moved until 2 days before it.",
  "launch.invalid_state": "Only a rejected launch can be sent for review again.",
  "launch.not_live": "This launch is not live today.",
  "launch.not_owner": "Only this launch's Maker can do that.",
  "listing.already_claimed": "This listing already has a Maker.",
  "listing.locked": "This listing locked when its launch went live. Only listing facts can change until the reveal.",
  "listing.not_owner": "Only this listing's Maker can do that.",
  "listing.unclaimed": "Voto already lists this product. Claim it to launch.",
  "mod.forbidden": "You do not have access to this page.",
  "product.already_launched": "This product has already launched on Voto. After a material change you can ask a Moderator for a relaunch.",
  "rate.limited": "You have done this many times in a short while. Please wait a little and try again.",
  "request.cross_site": "This request did not come from a Voto page. Open Voto and try again.",
  "relaunch.already_requested": "A relaunch request for this product is already waiting for a Moderator.",
  "relaunch.not_ready": "A relaunch can be asked for once the product's last launch has been revealed.",
  "resource.not_found": "We could not find that.",
  "validation.failed": "Some fields need fixing.",
  "vote.already_voted": "You already voted for this launch. You can take it back until 22:00 PT.",
  "vote.detail_expired": "Vote detail is kept for 30 days after the launch day.",
  "vote.locked": "Votes for today locked at 22:00 Pacific Time.",
  "vote.not_found": "You have no vote on this launch.",
  "vote.paused": "Voting is paused for now. Please try again later.",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;
export const ERROR_CODES = Object.keys(ERROR_MESSAGES) as ErrorCode[];

export function errorMessage(code: ErrorCode): string {
  return ERROR_MESSAGES[code];
}

export const ERROR_STATUS: Record<ErrorCode, number> = {
  "account.banned": 403,
  "account.switched": 409,
  "auth.required": 401,
  "badge.not_found": 409,
  "ban.appeal_open": 409,
  "ban.evidence_required": 422,
  "ban.not_found": 404,
  "case.already_decided": 409,
  "claim.proof_missing": 409,
  "day.final": 409,
  "day.sealed": 409,
  "import.unreadable": 422,
  "internal.error": 500,
  "launch.day_move_closed": 409,
  "launch.invalid_state": 409,
  "launch.not_live": 409,
  "launch.not_owner": 403,
  "listing.already_claimed": 409,
  "listing.locked": 409,
  "listing.not_owner": 403,
  "listing.unclaimed": 403,
  "mod.forbidden": 403,
  "product.already_launched": 409,
  "rate.limited": 429,
  "request.cross_site": 403,
  "relaunch.already_requested": 409,
  "relaunch.not_ready": 409,
  "resource.not_found": 404,
  "validation.failed": 422,
  "vote.already_voted": 409,
  "vote.detail_expired": 410,
  "vote.locked": 409,
  "vote.not_found": 404,
  "vote.paused": 503,
};

/** A domain outcome carried as a value, never thrown across a boundary except by routes. */
export class Outcome extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly details?: Record<string, unknown>,
    readonly status: number = ERROR_STATUS[code],
  ) {
    super(code);
  }
}

export function errorBody(code: ErrorCode, details?: Record<string, unknown>, message?: string) {
  return { code, message: message ?? ERROR_MESSAGES[code], ...(details ? { details } : {}) };
}

export function errorResponse(code: ErrorCode, details?: Record<string, unknown>, status?: number): Response {
  return Response.json(errorBody(code, details), { status: status ?? ERROR_STATUS[code] });
}
