/** AC-09: product identity is the normalized website host, else the app store page. */
/** Hosts that hold many products. A page on one of these is never a product's own website (review blocker 4). */
/**
 * Hosts where the page of ONE product sits under a path, so the host alone is never a product (a Google Site, a store listing, a
 * shop page). Only the host itself counts: `alice.gumroad.com` is its own address and is a fine key (review lap 2, R12).
 */
export const PATH_HOSTS = ["github.io", "gitlab.io", "bitbucket.io", "codeberg.page", "sites.google.com", "docs.google.com", "drive.google.com", "chromewebstore.google.com", "chrome.google.com", "addons.mozilla.org", "marketplace.visualstudio.com", "gumroad.com", "linktr.ee", "notion.so", "medium.com", "itch.io", "youtube.com", "x.com", "twitter.com", "facebook.com", "linkedin.com", "instagram.com", "t.me"];
/**
 * Hosts that give every owner a subdomain and let one owner hold many products there, each under a path:
 * alice.github.io/one and alice.github.io/two are two products (review lap 3, N4). Their key is the subdomain and the first path
 * segment; Gumroad's product pages live under /l/<name>, so the key takes both segments there.
 */
export const SUBDOMAIN_PATH_HOSTS = ["github.io", "gitlab.io", "bitbucket.io", "codeberg.page", "gumroad.com", "itch.io"];
export const SHARED_HOSTS = ["github.com", "gitlab.com", "bitbucket.org", "codeberg.org", "npmjs.com", "pypi.org", "crates.io", "rubygems.org", "pkg.go.dev", "producthunt.com", "apps.apple.com", "play.google.com", "itunes.apple.com"];
export function isSharedHost(url: string | null | undefined): boolean {
  const u = parse(url);
  if (!u) return false;
  const h = u.hostname.toLowerCase().replace(/^www\./, "");
  return PATH_HOSTS.includes(h) || SHARED_HOSTS.some((s) => h === s || h.endsWith(`.${s}`));
}

export function productKey(websiteUrl: string | null | undefined, appStoreUrl: string | null | undefined): string | null {
  const site = parse(websiteUrl);
  if (site) return siteKey(site);
  return appStoreKey(appStoreUrl);
}

function siteKey(site: URL): string {
  const host = site.hostname.toLowerCase().replace(/^www\./, "");
  const segments = site.pathname.split("/").filter(Boolean);
  if (!SUBDOMAIN_PATH_HOSTS.some((h) => host.endsWith(`.${h}`)) || segments.length === 0) return host;
  const take = host.endsWith(".gumroad.com") && segments[0] === "l" ? 2 : 1;
  return [host, ...segments.slice(0, take).map((s) => s.toLowerCase())].join("/");
}

/** The app store page as an identity: the host and path (Google Play: the ?id= too). Null when there is no valid store link. */
export function appStoreKey(appStoreUrl: string | null | undefined): string | null {
  const store = parse(appStoreUrl);
  if (!store) return null;
  const host = store.hostname.toLowerCase().replace(/^www\./, "");
  const path = store.pathname.replace(/\/+$/, "");
  // The Apple page of one app is the same app in every country and under any name slug: the id is the identity (review lap 2, R13).
  if (host === "apps.apple.com" || host === "itunes.apple.com") {
    const id = /\/id(\d+)(?:\/|$)/.exec(path)?.[1] ?? /\/id(\d+)/.exec(path)?.[1];
    if (id) return `apps.apple.com/id${id}`;
  }
  // Google Play identifies the app by ?id=; every other store by its path.
  if (host === "play.google.com") {
    const id = store.searchParams.get("id");
    return id ? `${host}${path}?id=${id}` : `${host}${path}`;
  }
  return `${host}${path}`;
}

function parse(u: string | null | undefined): URL | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}
