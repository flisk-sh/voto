import { matchRoute } from "../api/routes";
import type { Deps } from "./deps";

/** What a page loader may use: the deps (never D1 directly) and the visitor's cookie. Reads go through the same API handlers as the JSON API. */
export interface AppContext { deps: Deps; cookie: string | null }

export interface ApiResult<T = any> { status: number; body: T; headers: Headers }

export async function api<T = any>(ctx: AppContext, method: string, path: string, body?: unknown): Promise<ApiResult<T>> {
  const url = new URL(`https://voto.internal${path}`);
  const hit = matchRoute(method, url.pathname);
  if (!hit) return { status: 404, body: null as T, headers: new Headers() };
  const headers: Record<string, string> = {};
  if (ctx.cookie) headers.cookie = ctx.cookie;
  if (body !== undefined) headers["content-type"] = "application/json";
  if (method !== "GET") headers.origin = url.origin; // an in-process call is Voto itself
  const request = new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await hit.route.handler({ request, url, params: hit.params, deps: ctx.deps });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T, headers: res.headers };
}

export interface Me { account: { id: string; provider: string; display_name: string; avatar_url: string | null; state: "active" | "banned" }; unread_notices: number; is_moderator: boolean }

/** The signed-in person, or null. */
export async function loadMe(ctx: AppContext): Promise<Me | null> {
  const r = await api<Me>(ctx, "GET", "/api/v1/me");
  return r.status === 200 ? r.body : null;
}

/** The loader context type used by every page route. */
export type LoaderArgs = { request: Request; params: Record<string, string | undefined>; context: AppContext };
export const cookieOf = (request: Request) => request.headers.get("cookie");
