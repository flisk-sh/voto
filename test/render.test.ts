import { describe, expect, test } from "bun:test";
import { pageRoutes } from "../src/app/routes";
import worker from "../src/worker";

describe("page shell", () => {
  test("GET / serves 200 HTML with the SCR-01 frame in theme-voto", async () => {
    const res = await worker.fetch(new Request("https://voto.test/"), {} as any, {} as any);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("astryx-app-shell");
    expect(html).toContain("voto");
    expect(html.toLowerCase()).toContain("#c93a12");
  });
  test("every screen has a route module", async () => {
    expect(pageRoutes.length).toBe(15);
    const ids = pageRoutes.map((r) => r.id).sort();
    expect(ids[0]).toBe("SCR-01");
    expect(ids[14]).toBe("SCR-15");
  });
  test("an unknown page is 404 HTML", async () => {
    const res = await worker.fetch(new Request("https://voto.test/no/such/page"), {} as any, {} as any);
    expect(res.status).toBe(404);
  });
});

describe("framing policy", () => {
  test("the analytics dashboard may frame voto, and no other site may", async () => {
    const res = await worker.fetch(new Request("https://voto.test/"), {} as any, {} as any);
    const csp = res.headers.get("content-security-policy") ?? "";
    const ancestors = csp.match(/frame-ancestors[^;]*/)![0];
    expect(ancestors).toBe("frame-ancestors 'self' https://analytics.flisk.si");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("base-uri 'none'");
  });
});
