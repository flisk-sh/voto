// Automatic spam check: a list of small rules, each returning a reason or null. The list can grow.
// The only rules written down anywhere are the screens' examples (docs/features/voto/screens.md): a link
// shortener host, and the same site as a rejected launch.
import type { Deps } from "../app/deps";

export interface SpamInput { website_url?: string | null; app_store_url?: string | null }
export type SpamRule = (input: SpamInput, deps: Deps) => Promise<string | null> | string | null;

export const SHORTENER_HOSTS = ["bit.ly", "t.co", "tinyurl.com", "goo.gl", "is.gd", "ow.ly", "buff.ly", "rebrand.ly", "cutt.ly", "shorturl.at"];

const hostOf = (u?: string | null) => {
  try {
    return u ? new URL(u).hostname.toLowerCase().replace(/^www\./, "") : null;
  } catch {
    return null;
  }
};

export const SPAM_RULES: SpamRule[] = [
  (i) => {
    const h = hostOf(i.website_url);
    return h && SHORTENER_HOSTS.includes(h) ? "The website is a link shortener host." : null;
  },
  async (i, deps) => {
    const h = hostOf(i.website_url);
    return h && (await deps.repos.listings.rejectedHostExists(h)) ? "The same site as a rejected launch." : null;
  },
];

export async function spamReason(input: SpamInput, deps: Deps): Promise<string | null> {
  for (const rule of SPAM_RULES) {
    const r = await rule(input, deps);
    if (r) return r;
  }
  return null;
}
