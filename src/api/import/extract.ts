// Reads listing facts out of a page the guarded fetcher returned. Pure: no network, no throws.
export interface Extracted { name?: string; tagline?: string; logo_url?: string; picture_url?: string; description?: string; pricing_link?: string }

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " " };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (m) => ENTITIES[m] ?? m).replace(/\s+/g, " ").trim();

function metaContent(html: string, key: string): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const k = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    if (k !== key) continue;
    const c = tag.match(/\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i);
    const v = c ? decode(c[1] ?? c[2] ?? "") : "";
    if (v) return v;
  }
  return null;
}
function absolute(href: string | null | undefined, base: string): string | null {
  if (!href) return null;
  try {
    const u = new URL(href, base);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** The host's own name at the end of a page title ("Acme | Product Hunt", "x - GitHub"): not part of the product's name. */
const HOST_BRAND = /\s*[|·–—-]\s*(Product Hunt|GitHub|GitLab|Bitbucket|Codeberg|npm|npmjs|PyPI|crates\.io|RubyGems|App Store|Google Play)\s*$/i;

const HOST_PREFIX = /^(Product Hunt|GitHub|GitLab|Bitbucket|Codeberg|npm|PyPI|crates\.io|RubyGems)\s*[|·–—:-]\s*/i;
/** "GitHub - alice/one: a description" and "alice / one · GitLab" are the repo's `alice/one`, not the host's name or a sentence. */
function cleanName(raw: string, sharedHost: boolean): string | null {
  let name = raw.replace(HOST_BRAND, "").trim();
  if (sharedHost) {
    name = name.replace(HOST_PREFIX, "").trim();
    const repo = /^([\w.-]+)\s*\/\s*([\w.-]+)\s*(?:[:·|].*)?$/.exec(name);
    if (repo) name = `${repo[1]}/${repo[2]}`;
  }
  return name || null;
}

/**
 * `sharedHost`: the page is on a host that holds many products (a code host, a package index, Product Hunt, a store). Its
 * `og:site_name` is the host's own name, not the product's, so it is skipped (review lap 2, R7).
 */
export function extractFacts(html: string, pageUrl: string, sharedHost = false): Extracted {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const raw = (sharedHost ? null : metaContent(html, "og:site_name")) ?? metaContent(html, "og:title") ?? (title ? decode(title) : null);
  const name = raw ? cleanName(raw, sharedHost) : null;
  const tagline = metaContent(html, "og:description") ?? metaContent(html, "description");
  // the icon is the logo, the share image is the picture of the product; a page with no icon keeps the share image as its logo
  const links = (html.match(/<link\b[^>]*rel\s*=\s*["'][^"']*icon[^"']*["'][^>]*>/gi) ?? []).filter((l) => !/mask-icon/i.test(l));
  const icon = (links.find((l) => /apple-touch-icon/i.test(l)) ?? links[0])?.match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
  const picture = absolute(metaContent(html, "og:image"), pageUrl);
  const logo = absolute(icon, pageUrl) ?? picture;
  let pricing: string | null = null;
  for (const a of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    if (/pricing/i.test(a[1])) {
      pricing = absolute(a[1], pageUrl);
      if (pricing) break;
    }
  }
  return {
    ...(name ? { name: name.slice(0, 60) } : {}),
    ...(tagline ? { tagline: fitTagline(tagline) } : {}),
    ...(logo ? { logo_url: logo } : {}),
    ...(picture && picture !== logo ? { picture_url: picture } : {}),
    ...(tagline && tagline.length > 70 ? { description: fitTagline(tagline, 600) } : {}),
    ...(pricing ? { pricing_link: pricing } : {}),
  };
}

/** On a Product Hunt page: the link that leads to the product's own website ("Visit website", Product Hunt's /r/ redirect). */
export function productSiteLink(html: string, pageUrl: string): string | null {
  for (const a of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    if (/^\/r\/[A-Za-z0-9]+/.test(a[1]) || /visit\s+(the\s+)?website|^\s*website\s*$/i.test(decode(a[2].replace(/<[^>]*>/g, " ")))) {
      const u = absolute(a[1], pageUrl);
      if (u) return u;
    }
  }
  return null;
}

export type Source = { kind: "app_store" | "play_store" | "package" | "repo" | "product_hunt" | "website"; platforms: string[]; listingKind: string };
export function classifyLink(raw: string): Source {
  const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
  if (host === "apps.apple.com") return { kind: "app_store", platforms: ["ios"], listingKind: "app" };
  if (host === "play.google.com") return { kind: "play_store", platforms: ["android"], listingKind: "app" };
  if (host === "producthunt.com") return { kind: "product_hunt", platforms: ["web"], listingKind: "software" };
  if (/^(npmjs\.com|pypi\.org|crates\.io|rubygems\.org|pkg\.go\.dev)$/.test(host)) return { kind: "package", platforms: ["library"], listingKind: "software" };
  if (/^(github\.com|gitlab\.com|bitbucket\.org|codeberg\.org)$/.test(host)) return { kind: "repo", platforms: ["library"], listingKind: "software" };
  return { kind: "website", platforms: ["web"], listingKind: "software" };
}

/** A page description fitted to the 70-character tagline: cut at the last whole word, with an ellipsis, never in the middle of one. */
export function fitTagline(text: string, max = 70): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "")}…`;
}
