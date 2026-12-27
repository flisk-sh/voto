import { describe, expect, spyOn, test } from "bun:test";
import worker from "../../src/worker";

/** A script that posts to an address without a page must get our own page, and nothing in the error log. */
describe("a request that is not a GET", () => {
  for (const [path, status] of [["/no/such/page", 404], ["/mcp", 404], ["/claim", 405], ["/", 405]] as const) {
    test(`POST ${path} shows voto's own page with ${status} and logs no error`, async () => {
      const log = spyOn(console, "error").mockImplementation(() => {});
      try {
        const res = await worker.fetch(new Request(`https://voto.test${path}`, { method: "POST" }), {} as any, {} as any);
        const html = await res.text();
        expect(res.status).toBe(status);
        expect({ own: html.includes("Back to today"), routers: html.includes("Unexpected Application Error") }).toEqual({ own: true, routers: false });
        expect(log.mock.calls.map((c) => c.join(" ").slice(0, 120))).toEqual([]);
      } finally {
        log.mockRestore();
      }
    });
  }
});
