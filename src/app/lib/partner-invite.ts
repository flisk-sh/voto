// The invitation to the free card swap after a launch (ADR-0021): a link that opens a new card there with the address and name filled in.
const PARTNERS = "https://partners.flisk.si/new";

/** The link, or null when the exchange would refuse the address: no https website, or one of Flisk's own (an app on Ship is fine). */
export function partnerInvite(website: string | null | undefined, name: string): string | null {
  let site: URL;
  try {
    site = new URL(website?.trim() ?? "");
  } catch {
    return null;
  }
  const host = site.hostname;
  if (site.protocol !== "https:" || site.port || site.username || site.password || (/(^|\.)flisk\.(si|sh)$/.test(host) && !/^[a-z0-9-]+\.app\.flisk\.si$/.test(host))) return null;
  // The exchange's sign-in keeps the page to come back to only up to 600 characters. A long name is left out before that.
  const full = new URL(`${PARTNERS}?${new URLSearchParams({ url: site.href, name })}`);
  if (full.pathname.length + full.search.length <= 600) return full.href;
  const short = new URL(`${PARTNERS}?${new URLSearchParams({ url: site.href })}`);
  return short.pathname.length + short.search.length <= 600 ? short.href : null;
}

export const PARTNER_INVITE_LABEL = "Show it on Flisk sites too";
export const PARTNER_INVITE_TEXT = "Free: put our card on your site, and after a check yours shows on Flisk sites such as Games and Videos.";
