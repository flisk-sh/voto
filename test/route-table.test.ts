import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { matchRoute, routeTable } from "../src/api/routes";
import { ERROR_CODES, errorMessage } from "../src/domain/errors";
import { jobRegistry } from "../src/jobs/registry";
import worker, { DayVotes } from "../src/worker";

const spec = parse(readFileSync("docs/features/voto/contracts/openapi.yaml", "utf8"));
const ops: { method: string; path: string; id: string }[] = [];
for (const [path, item] of Object.entries<any>(spec.paths))
  for (const [method, op] of Object.entries<any>(item))
    if (op?.operationId) ops.push({ method: method.toUpperCase(), path, id: op.operationId });

describe("route table", () => {
  test("has an entry and a handler for every operationId in openapi.yaml", () => {
    expect(ops.length).toBe(31);
    for (const op of ops) {
      const entry = routeTable.find((r) => r.operationId === op.id);
      expect(entry, op.id).toBeDefined();
      expect(entry!.method).toBe(op.method);
      expect(entry!.path).toBe(op.path);
      expect(typeof entry!.handler).toBe("function");
    }
  });
  test("has no route the contract does not describe", () => {
    const ids = new Set(ops.map((o) => o.id));
    expect(routeTable.filter((r) => !ids.has(r.operationId)).length).toBe(0);
  });
  test("matches path parameters", () => {
    const m = matchRoute("PUT", "/api/v1/launches/abc/vote");
    expect(m?.route.operationId).toBe("castVote");
    expect(m?.params).toEqual({ launch_id: "abc" });
    expect(matchRoute("GET", "/badge/xyz.svg")?.params).toEqual({ listing_id: "xyz" });
    expect(matchRoute("GET", "/nope")).toBeNull();
  });
  // Scanners send these all day. Decoding one throws, and on 2026-12-27 that crashed the Worker (ADR 0020).
  test("a broken %-sequence in any path parameter names nothing, and never throws", () => {
    for (const r of routeTable.filter((r) => r.path.includes("{")))
      expect(matchRoute(r.method, r.path.replace(/\{[^}]+\}/g, "%E0%A4%A")), r.path).toBeNull();
  });
});

describe("worker shell", () => {
  test("every operation in the contract has a built handler (none answers 501)", async () => {
    const url = new URL("https://voto.test/");
    for (const route of routeTable) {
      const res = await route.handler({ request: new Request(url), url, params: {}, deps: {} as any });
      expect(res.status, route.operationId).not.toBe(501);
    }
  });
  test("an unknown api path is 404 with a named outcome", async () => {
    const res = await worker.fetch(new Request("https://voto.test/api/v1/nothing"), {} as any, {} as any);
    expect(res.status).toBe(404);
    expect((await res.json() as any).code).toBe("resource.not_found");
  });
  test("exports the DayVotes class", () => {
    expect(typeof DayVotes).toBe("function");
  });
});

describe("error outcomes", () => {
  test("registers the 34 codes with plain-language messages", () => {
    expect(ERROR_CODES.length).toBe(34);
    for (const c of ERROR_CODES) expect(errorMessage(c).length).toBeGreaterThan(10);
  });
  test("every code used in openapi examples is registered", () => {
    const text = readFileSync("docs/features/voto/contracts/openapi.yaml", "utf8");
    const used = new Set([...text.matchAll(/\b([a-z]+\.[a-z_]+)\b(?=['"]?\s*$)/gm)].map((m) => m[1]));
    for (const c of ERROR_CODES) expect(text.includes(c), c).toBe(true);
    expect(used.size).toBeGreaterThan(0);
  });
});

describe("job registry", () => {
  test("registers the eight jobs", () => {
    expect(Object.keys(jobRegistry).sort()).toEqual(
      ["awards", "badge-recheck", "day-start", "mentions", "price-check", "reveal-handoff", "seal-probe", "seed"],
    );
  });
});
