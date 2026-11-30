import { errorResponse, Outcome } from "../domain/errors";
import type { Ctx, Handler } from "./types";

export const iso = (ms: number | null | undefined) => (ms == null ? null : new Date(ms).toISOString());
export const ok = (body: unknown, status = 200) => Response.json(body, { status });
export const noContent = () => new Response(null, { status: 204 });

/** Parse a JSON body or fail with validation.failed (never a stack trace). */
/** Where a page starts: right after the item the marker names. A marker that names nothing is a validation error, not page 1 (review 48). */
export function startAfter<T>(all: T[], after: string | null, key: (item: T) => string): number {
  if (!after) return 0;
  const at = all.findIndex((x) => key(x) === after);
  if (at < 0) throw new Outcome("validation.failed", { fields: { after: "That page marker is not valid." } });
  return at + 1;
}

export async function readJson<T = any>(ctx: Ctx): Promise<T> {
  // A page form or a cross-site "simple" request cannot send application/json without a preflight, so requiring it closes that path.
  if (!/^application\/json\b/i.test(ctx.request.headers.get("content-type") ?? "")) throw new Outcome("validation.failed", { fields: { body: "Send a JSON object with content type application/json." } });
  try {
    const v = await ctx.request.json();
    if (v && typeof v === "object") return v as T;
  } catch {}
  throw new Outcome("validation.failed", { fields: { body: "Send a JSON object." } });
}

/** Wrap a handler so a domain outcome becomes its plain-language response. */
export function handle(fn: Handler): Handler {
  return async (ctx) => {
    try {
      return await fn(ctx);
    } catch (e) {
      if (e instanceof Outcome) return errorResponse(e.code, e.details, e.status);
      console.error("unhandled error", (e as Error)?.message);
      return errorResponse("internal.error");
    }
  };
}

export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export const isPtDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
