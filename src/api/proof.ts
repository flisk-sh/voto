import type { ListingRow } from "../adapters/d1/types";
import type { Deps } from "../app/deps";

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

/**
 * The text of the listing's own website, for a claim or a badge check. The proof counts only when the page that answers (after any
 * redirects) is on the same site as the listing's website, so a redirect to someone else's page proves nothing. An app store page
 * is never used: it shows reviews anyone can write (review 27).
 */
export async function ownSitePage(deps: Deps, listing: Pick<ListingRow, "website_url">, path?: string): Promise<string | null> {
  if (!listing.website_url) return null;
  let expected: string;
  let target: string;
  try {
    const site = new URL(listing.website_url);
    expected = bare(site.hostname);
    target = path ? new URL(path, site.origin).toString() : listing.website_url;
  } catch {
    return null;
  }
  const page = await deps.fetcher().fetchPublic(target);
  if (!page.ok) return null;
  try {
    return bare(new URL(page.url).hostname) === expected ? page.text : null;
  } catch {
    return null;
  }
}

const attr = (tag: string, name: string) => new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag)?.slice(1).find((v) => v !== undefined);

/**
 * A claim code counts only where the site's owner put it on purpose: a <meta name="voto-claim" content="CODE"> tag on the home page, or
 * a line of /.well-known/voto.txt. Code that merely appears in the page text proves nothing, because a comment or a reflected search
 * result can print anything (review lap 2, R28; AC-30).
 */
export async function claimProof(deps: Deps, listing: Pick<ListingRow, "website_url">, code: string): Promise<"found" | "missing" | "unreadable"> {
  const home = await ownSitePage(deps, listing);
  if (home !== null && (home.match(/<meta\b[^>]*>/gi) ?? []).some((tag) => attr(tag, "name")?.toLowerCase() === "voto-claim" && attr(tag, "content") === code)) return "found";
  const file = await ownSitePage(deps, listing, "/.well-known/voto.txt");
  if (file?.split(/\r?\n/).some((line) => line.trim() === code)) return "found";
  return home === null ? "unreadable" : "missing"; // a home page nobody could read is not a home page without the code
}
