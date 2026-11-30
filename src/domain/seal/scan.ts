/**
 * The seal rule as a check: nothing a person or a crawler can fetch for a sealed day may carry a vote count, a rank, a score or a
 * change in stars (spec section 6, Seal integrity). Used by the daily probe and by the end-to-end tests.
 */
export interface Leak { where: string; what: string }

/** Field names that mean a tally. A sealed-day response must hold none of them at any depth. */
export const TALLY_KEYS = new Set(["rank", "score", "vote_count", "votes_count", "votes_received", "total_votes", "tally", "not_counted", "maker_view", "trust", "stars_delta", "stars_change", "count", "votes"]);

export function scanJson(value: unknown, where: string, path = "$"): Leak[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => scanJson(v, where, `${path}[${i}]`));
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, v]) => [...(TALLY_KEYS.has(k.toLowerCase()) ? [{ where, what: `field ${path}.${k}` }] : []), ...scanJson(v, where, `${path}.${k}`)]);
  return [];
}

const TEXT_PATTERNS: [RegExp, string][] = [
  [/\b\d[\d,.]*\s*[km]?\s+votes?\b(?!\s+(?:are|is|open|will|opens))/i, "a vote count"],
  [/\bvotes?\s*[:=]\s*\d/i, "a vote count"],
  [/\brank\s*[:#]?\s*\d/i, "a rank"],
  [/(^|\s)#\d+\b/, "a rank"],
  [/\bscore\s*[:=]?\s*\d/i, "a score"],
];
const SCRIPT_KEY = /"(rank|score|vote_count|votes_count|votes_received|total_votes|tally|not_counted|maker_view)"\s*:/i;

/** Visible text of an HTML or SVG body: scripts and styles dropped, tags removed, entities decoded. */
export function visibleText(markup: string): string {
  return markup
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\s+/g, " ");
}

export function scanMarkup(markup: string, where: string): Leak[] {
  const text = visibleText(markup);
  const aria = [...markup.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]).join(" ");
  const found: Leak[] = [];
  for (const [re, what] of TEXT_PATTERNS) if (re.test(text) || re.test(aria)) found.push({ where, what });
  for (const m of markup.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) if (SCRIPT_KEY.test(m[1] ?? "")) found.push({ where, what: "a tally field inside a script" });
  return found;
}

/** Scan a response body by its content type. */
export function scanBody(body: string, contentType: string, where: string): Leak[] {
  if (contentType.includes("json")) {
    try {
      return scanJson(JSON.parse(body), where);
    } catch {
      return [{ where, what: "unreadable JSON" }];
    }
  }
  return scanMarkup(body, where);
}
