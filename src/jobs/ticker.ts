export const TICK_MS = 5 * 60_000;

/** The part of a Durable Object's state the clock uses. */
export interface TickerState { storage: { getAlarm(): Promise<number | null>; setAlarm(at: number): Promise<void> } }

/**
 * Voto's own clock (ADR-0017): one Durable Object whose alarm runs the tick every 5 minutes. A request to it runs a tick now and starts
 * the clock when it is not running, so the outside scheduler only has to reach it once in a while. Two ticks never overlap: a request
 * that arrives during a tick gets that tick's answer.
 */
export class TickerClock<T> {
  #running: Promise<T> | null = null;
  constructor(private state: TickerState, private tick: () => Promise<T>, private now: () => number = Date.now) {}

  #once(): Promise<T> {
    this.#running ??= this.tick().finally(() => { this.#running = null; });
    return this.#running;
  }

  async fetch(_request?: Request): Promise<Response> {
    const at = await this.state.storage.getAlarm();
    if (at === null || at < this.now() - TICK_MS) await this.state.storage.setAlarm(this.now() + TICK_MS);
    return Response.json(await this.#once());
  }

  async alarm(): Promise<void> {
    await this.state.storage.setAlarm(this.now() + TICK_MS); // first, so a tick that fails or is cut off never stops the clock
    try {
      await this.#once();
    } catch (e) {
      console.error(`voto tick failed: ${e instanceof Error ? e.message : String(e)}`); // not thrown: the platform would repeat this alarm at once
    }
  }
}
