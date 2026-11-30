import { describe, expect, test } from "bun:test";
import { type CacheLike, Snapshots } from "../../../src/adapters/cache/snapshots";

function fakeCache(): CacheLike & { keys: () => string[] } {
  const m = new Map<string, string>();
  return {
    async match(req) { const v = m.get(req.url); return v === undefined ? undefined : new Response(v); },
    async put(req, res) { m.set(req.url, await res.text()); },
    async delete(req) { return m.delete(req.url); },
    keys: () => [...m.keys()],
  };
}

describe("snapshot cache (ADR-0008)", () => {
  test("get after put returns the html; a miss returns null", async () => {
    const s = new Snapshots(fakeCache());
    expect(await s.get("board", "2026-12-20", "sealed")).toBeNull();
    await s.put("board", "2026-12-20", "sealed", "<p>sealed</p>");
    expect(await s.get("board", "2026-12-20", "sealed")).toBe("<p>sealed</p>");
  });
  test("sealed and revealed renders never share a key", async () => {
    const c = fakeCache(); const s = new Snapshots(c);
    await s.put("board", "2026-12-20", "sealed", "S");
    await s.put("board", "2026-12-20", "revealed", "R");
    expect(await s.get("board", "2026-12-20", "sealed")).toBe("S");
    expect(await s.get("board", "2026-12-20", "revealed")).toBe("R");
    expect(new Set(c.keys()).size).toBe(2);
  });
  test("R32: dropListing removes the badge in both states and costs two deletes, not ten; versioned pages are never deleted", async () => {
    const c = fakeCache();
    const s = new Snapshots(c);
    await s.put("badge", "l1", "sealed", "x");
    await s.put("badge", "l1", "revealed", "y");
    await s.put("page", "l1", "revealed", "z", 5);
    let deletes = 0;
    const del = c.delete.bind(c);
    c.delete = async (r) => { deletes++; return del(r); };
    await s.dropListing("l1");
    expect(deletes).toBe(2);
    expect(await s.get("badge", "l1", "sealed")).toBeNull();
    expect(await s.get("badge", "l1", "revealed")).toBeNull();
    expect(await s.get("page", "l1", "revealed", 5)).toBe("z");
  });
});
