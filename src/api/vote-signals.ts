// Facts saved with each vote and judged once at reveal (ADR-0005): the arrival link, a hashed network prefix, how long the page
// had been open, and an honest automation marker. Never returned before the reveal.
import type { Ctx } from "./types";

const AUTOMATION_UA = /headless|phantomjs|puppeteer|playwright|selenium|webdriver/i;

/** IPv4 to its /24, IPv6 to its /48: one office or home network is one key, one address is not. */
export function networkPrefix(ip: string): string | null {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/.exec(ip);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.0/24`;
  if (ip.includes(":")) {
    const groups = ip.toLowerCase().split("::")[0].split(":").slice(0, 3);
    while (groups.length < 3) groups.push("0");
    return `${groups.join(":")}::/48`;
  }
  return null;
}

async function hmacHex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret || "voto"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
  return [...sig.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function voteSignals(ctx: Ctx): Promise<Record<string, unknown>> {
  const h = ctx.request.headers;
  const out: Record<string, unknown> = {};
  const ip = h.get("cf-connecting-ip");
  const prefix = ip ? networkPrefix(ip.trim()) : null;
  if (prefix) out.network = await hmacHex(ctx.deps.config.sessionSecret, `net:${prefix}`);
  // The page sends the host it arrived from (its first-load `document.referrer`). The Referer of this request is Voto's own board.
  const arrival = (h.get("x-voto-arrival") ?? "").trim().toLowerCase();
  if (/^[a-z0-9.-]{1,253}(:\d{1,5})?$/.test(arrival) && arrival !== ctx.url.host.toLowerCase()) out.arrival = arrival;
  const age = Number(h.get("x-voto-page-ms"));
  if (Number.isFinite(age) && age >= 0) out.page_ms = Math.min(age, 86_400_000);
  if (AUTOMATION_UA.test(h.get("user-agent") ?? "")) out.automation = true;
  return out;
}
