// One card from the free exchange ads.flisk.si (ADR-0015). The answer is the same for everybody and is kept in the Cache API: an hour, or
// ten minutes when it was no good, so a page never waits for it twice in a row. It never blocks the board: any failure means no card.
import type { Snapshots } from "../cache/snapshots";

export interface PartnerCard { title: string; text: string; link: string; image: string; by: string; label: string; report: string | null }
export interface PartnerCards { cards: PartnerCard[]; own: PartnerCard | null }

const WAIT_MS = 1000;
const KEEP_SECONDS = 3600;
const KEEP_NOTHING_SECONDS = 600;

const words = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
function https(v: unknown): URL | null {
  try {
    const u = new URL(String(v));
    return u.protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

/** Another server wrote this, so every field is checked. The picture must come from the exchange itself: a partner's server never sees our visitors. */
function parse(c: any, origin: string): PartnerCard | null {
  const link = https(c?.link);
  const image = https(c?.image);
  const report = https(c?.report);
  const card = { title: words(c?.title, 60), text: words(c?.text, 140), by: words(c?.by, 100), label: words(c?.label, 20) };
  if (!link || image?.origin !== origin || !card.title || !card.text || !card.by || !card.label) return null;
  return { ...card, link: link.href, image: image.href, report: report?.origin === origin ? report.href : null };
}

export async function readPartnerCards(url: string, snapshots: Snapshots, doFetch: (url: string, init: RequestInit) => Promise<Response>): Promise<PartnerCards> {
  const kept = await snapshots.get("ad", "board", "revealed").catch(() => null);
  if (kept) return JSON.parse(kept) as PartnerCards;
  let answer: PartnerCards = { cards: [], own: null };
  let good = false;
  try {
    const res = await doFetch(url, { headers: { accept: "application/json", "user-agent": "flisk-voto/1.0" }, signal: AbortSignal.timeout(WAIT_MS) });
    if (res.ok) {
      const { origin } = new URL(url);
      const body = (await res.json()) as { cards?: unknown; own?: unknown };
      answer = { cards: (Array.isArray(body.cards) ? body.cards : []).slice(0, 20).map((c) => parse(c, origin)).filter((c) => c !== null), own: parse(body.own, origin) };
      good = true;
    }
  } catch {
    // no card
  }
  await snapshots.put("ad", "board", "revealed", JSON.stringify(answer), undefined, good ? KEEP_SECONDS : KEEP_NOTHING_SECONDS).catch(() => {});
  return answer;
}

const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, "");

/** Every partner has the same chance, except one whose product launches today: a card would be a second place on the board. Ours when nobody is left. */
export function choosePartner(answer: PartnerCards, launchingHosts: string[], random: () => number = Math.random): PartnerCard | null {
  const today = new Set(launchingHosts.map(bareHost));
  const cards = answer.cards.filter((c) => !today.has(bareHost(new URL(c.link).hostname)));
  return cards[Math.floor(random() * cards.length)] ?? answer.own;
}
