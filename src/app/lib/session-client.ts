// The board is one page for everybody (ADR-0004). A signed-in person's own name and votes are added in the browser from two
// small reads, so the server never renders anything per person on it (review ASK 2, the 10 ms CPU budget).
import type { Me } from "../context";

export interface Overlay { me: Me | null; voted: string[] }

export async function loadOverlay(day: string, f: typeof fetch = fetch): Promise<Overlay> {
  try {
    const [me, votes] = await Promise.all([f("/api/v1/me", { credentials: "same-origin" }), f(`/api/v1/days/${day}/my-votes`, { credentials: "same-origin" })]);
    if (!me.ok) return { me: null, voted: [] };
    return { me: (await me.json()) as Me, voted: votes.ok ? (((await votes.json()) as { launch_ids?: string[] }).launch_ids ?? []) : [] };
  } catch {
    return { me: null, voted: [] }; // the page still works for a visitor
  }
}
