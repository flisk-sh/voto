// The <title>, description and Open Graph tags of each page (review lap 3). Pure: the route id and what its loader returned in, text out.
export interface Head { title: string; description: string; /** Pages that belong to one person are kept out of search results. */ noindex: boolean }

const SITE = "Voto";
const SHARE_IMAGE = "https://voto.flisk.si/og.png";
const DEFAULT_DESCRIPTION = "Voto is a daily launch board for products: everybody votes in secret and the results open after the day ends.";
const tagline = (s: unknown) => (typeof s === "string" && s.trim() ? s.trim().slice(0, 160) : DEFAULT_DESCRIPTION);

/** `data` is the loader data of the page's route; nothing here reads a vote count (the day is sealed until it ends). */
export function headFor(routeId: string | undefined, data: unknown, found = true): Head {
  const d = (data ?? {}) as { listing?: { name?: string; tagline?: string }; results?: { day?: string } };
  if (!found) return { title: `Page not found | ${SITE}`, description: DEFAULT_DESCRIPTION, noindex: true };
  switch (routeId) {
    case "SCR-01": return { title: `Today's launches | Flisk ${SITE}`, description: "Products launching on Voto today. Votes stay sealed until the day ends.", noindex: false };
    case "SCR-02": return { title: `Results for ${d.results?.day ?? "a past day"} | ${SITE}`, description: "The ranked results of a Voto launch day, opened after the day ended.", noindex: false };
    case "SCR-03": return { title: `${d.listing?.name ?? "A product"} on ${SITE}`, description: tagline(d.listing?.tagline), noindex: false };
    case "SCR-04": return { title: `Sign in | ${SITE}`, description: DEFAULT_DESCRIPTION, noindex: true };
    case "SCR-05": case "SCR-06": return { title: `Launch your product | ${SITE}`, description: "Put your product on a Voto launch day.", noindex: true };
    case "SCR-07": return { title: `My launches | ${SITE}`, description: DEFAULT_DESCRIPTION, noindex: true };
    case "SCR-08": return { title: `My launch results | ${SITE}`, description: DEFAULT_DESCRIPTION, noindex: true };
    case "SCR-09": return { title: `My Voto badge | ${SITE}`, description: DEFAULT_DESCRIPTION, noindex: true };
    case "SCR-10": return { title: `Claim a listing | ${SITE}`, description: DEFAULT_DESCRIPTION, noindex: true };
    case "SCR-11": return { title: `Report a listing | ${SITE}`, description: DEFAULT_DESCRIPTION, noindex: true };
    case "SCR-12": case "SCR-13": return { title: `Review queue | ${SITE}`, description: DEFAULT_DESCRIPTION, noindex: true };
    case "SCR-14": return { title: `Notices | ${SITE}`, description: DEFAULT_DESCRIPTION, noindex: true };
    case "SCR-15": return { title: `How to launch on ${SITE}: the complete guide`, description: "Pick a day, write a clear listing, share it fairly and read your results: how to run a product launch on Voto from start to finish.", noindex: false };
    default: return { title: `Flisk ${SITE}`, description: DEFAULT_DESCRIPTION, noindex: false };
  }
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The head tags as HTML, with every value escaped. */
export function headTags(h: Head, url: string): string {
  return [
    `<title>${esc(h.title)}</title>`,
    `<meta name="description" content="${esc(h.description)}">`,
    // The icon files are the ones delivered from flisk-emoji into public/ (docs/adr/0003 there).
    `<link rel="icon" href="/icon.svg" type="image/svg+xml">`,
    `<link rel="icon" href="/favicon.ico" sizes="48x48">`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`,
    h.noindex ? `<meta name="robots" content="noindex">` : `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:site_name" content="${SITE}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${esc(h.title)}">`,
    `<meta property="og:description" content="${esc(h.description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${SHARE_IMAGE}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
  ].join("");
}
