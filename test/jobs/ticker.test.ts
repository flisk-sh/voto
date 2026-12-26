// Voto's own 5-minute clock (ADR-0017).
import { describe, expect, test } from "bun:test";
import { TICK_MS, TickerClock } from "../../src/jobs/ticker";
import worker, { Ticker } from "../../src/worker";

function clock(tick: () => Promise<unknown>) {
  const s = { at: null as number | null, now: 1_000_000 };
  const storage = { getAlarm: async () => s.at, setAlarm: async (at: number) => { s.at = at; } };
  return { s, c: new TickerClock({ storage }, tick, () => s.now) };
}

describe("the clock", () => {
  test("a request runs a tick and starts the clock; a second one does not push the next tick back", async () => {
    let n = 0;
    const { s, c } = clock(async () => ({ n: ++n }));
    expect(await (await c.fetch()).json()).toEqual({ n: 1 });
    expect(s.at).toBe(s.now + TICK_MS);
    const first = s.at;
    s.now += 60_000;
    await c.fetch();
    expect(s.at).toBe(first);
  });
  test("each alarm sets the next one, also when its tick fails", async () => {
    const real = console.error; const logged: unknown[] = [];
    console.error = (...a: unknown[]) => { logged.push(...a); };
    try {
      const { s, c } = clock(async () => { throw new Error("D1 is down"); });
      await c.alarm();
      expect(s.at).toBe(s.now + TICK_MS);
      expect(String(logged)).toContain("D1 is down");
    } finally { console.error = real; }
  });
  test("a request during a tick waits for that tick instead of running a second one", async () => {
    let n = 0; let finish = () => {};
    const { c } = clock(() => new Promise((r) => { n++; finish = () => r({ n }); }));
    const alarm = c.alarm();
    const asked = c.fetch();
    await Bun.sleep(1);
    finish();
    await alarm;
    expect(await (await asked).json()).toEqual({ n: 1 });
  });
  test("POST /internal/tick goes to the clock when it is bound, with the right token only", async () => {
    const names: string[] = [];
    const TICKER = { idFromName: (n: string) => n, get: (n: unknown) => ({ fetch: async () => { names.push(String(n)); return Response.json({ failed: 0 }); } }) };
    const e = { TICK_TOKEN: "t".repeat(32), TICKER };
    const post = (token: string) => worker.fetch(new Request("https://voto.test/internal/tick", { method: "POST", headers: { authorization: `Bearer ${token}` } }), e);
    expect((await post("wrong")).status).toBe(404);
    expect(names).toEqual([]);
    expect(await (await post("t".repeat(32))).json()).toEqual({ failed: 0 });
    expect(names).toEqual(["clock"]);
    expect(typeof Ticker).toBe("function");
  });
  test("every Durable Object the settings name is exported and created by a migration", async () => {
    const toml = Bun.TOML.parse(await Bun.file("wrangler.toml").text()) as { durable_objects: { bindings: { class_name: string }[] }; migrations: { new_sqlite_classes: string[] }[] };
    const mod = (await import("../../src/worker")) as unknown as Record<string, unknown>;
    const made = toml.migrations.flatMap((m) => m.new_sqlite_classes);
    for (const { class_name } of toml.durable_objects.bindings) { expect(typeof mod[class_name]).toBe("function"); expect(made).toContain(class_name); }
  });
});
