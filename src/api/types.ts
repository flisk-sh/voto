import type { Deps } from "../app/deps";

export interface Ctx {
  request: Request;
  url: URL;
  params: Record<string, string>;
  deps: Deps;
}
export type Handler = (ctx: Ctx) => Promise<Response> | Response;
export interface Route {
  method: string;
  path: string;
  operationId: string;
  handler: Handler;
}
export const notImplemented: Handler = () =>
  Response.json({ code: "resource.not_found", message: "Not built yet." }, { status: 501 });
