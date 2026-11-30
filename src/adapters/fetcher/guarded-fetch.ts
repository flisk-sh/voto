// One guarded fetcher for every outside page (ADR-0014): public web addresses only, size and time limits,
// no cookies, identifies as Voto, redirects re-checked at every hop, and a per-run outside-call budget.
export const MAX_BYTES = 1_000_000; // not set by any document: named constant, start at 1 MB
export const TIMEOUT_MS = 4000; // not set by any document: named constant, start at 4 s
export const OUTSIDE_CALL_BUDGET = 40; // free plan allows 50 per request; keep headroom
export const MAX_REDIRECTS = 5;
export const USER_AGENT = "Voto/1.0 (+https://voto.flisk.si)";

export type FetchFailure = "blocked" | "too_large" | "timeout" | "budget" | "network" | "not_text" | "too_many_redirects" | `http_${number}`;
export type FetchResult = { ok: true; url: string; status: number; text: string; contentType: string } | { ok: false; reason: FetchFailure };
export type FetchFn = (input: string | URL, init?: RequestInit) => Promise<Response>;

function ipv4(host: string): number[] | null {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  return m ? m.slice(1).map(Number) : null;
}
function privateV4([a, b, c]: number[]): boolean {
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && c === 0) || (a === 198 && (b === 18 || b === 19))
  );
}
/** The eight 16-bit groups of an IPv6 address (the URL parser already writes it in its short form), or null when it is not one. */
function hextets(host: string): number[] | null {
  let h = host.toLowerCase();
  const tail = h.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (tail) {
    const v4 = ipv4(tail[1]);
    if (!v4 || v4.some((n) => n > 255)) return null;
    h = `${h.slice(0, -tail[1].length)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = h.split("::");
  if (halves.length > 2) return null;
  const part = (x: string) => (x === "" ? [] : x.split(":"));
  const head = part(halves[0]);
  const rest = halves.length === 2 ? part(halves[1]) : [];
  const fill = 8 - head.length - rest.length;
  if (halves.length === 1 ? head.length !== 8 : fill < 1) return null;
  const groups = [...head, ...Array(halves.length === 2 ? fill : 0).fill("0"), ...rest];
  const nums = groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : Number.NaN));
  return nums.length === 8 && nums.every((n) => !Number.isNaN(n)) ? nums : null;
}
const v4Of = (hi: number, lo: number) => [hi >>> 8, hi & 255, lo >>> 8, lo & 255];

/**
 * An IPv6 address that is not a public host: loopback and unspecified, IPv4-compatible and IPv4-mapped, NAT64 and 6to4 and Teredo
 * (the IPv4 inside is judged), unique-local, link-local, site-local, multicast and documentation ranges. Anything not understood is refused.
 */
function privateV6(host: string): boolean {
  const g = hextets(host);
  if (!g) return true;
  const [a, b, c, d, e, f, x, y] = g;
  if (g.slice(0, 7).every((n) => n === 0)) return true; // :: and ::1
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && f === 0) return true; // ::/96 (IPv4-compatible, ::127.0.0.1)
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && f === 0xffff) return privateV4(v4Of(x, y)); // ::ffff:0:0/96 (IPv4-mapped)
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0xffff && f === 0) return true; // ::ffff:0:0:0/96 (IPv4-translated, SIIT): refused whole
  if (a === 0x100 && b === 0 && c === 0 && d === 0) return true; // 100::/64 discard-only
  if (a === 0x64 && b === 0xff9b) return c === 0 && d === 0 && e === 0 && f === 0 ? privateV4(v4Of(x, y)) : true; // NAT64 (64:ff9b::/96 judges the IPv4; the local-use /48 is refused)
  if (a === 0x2002) return privateV4(v4Of(b, c)); // 6to4 carries the IPv4 in the next 32 bits
  if (a === 0x2001 && b === 0) return true; // Teredo
  if (a === 0x2001 && b === 0xdb8) return true; // documentation
  if ((a & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((a & 0xffc0) === 0xfe80 || (a & 0xffc0) === 0xfec0) return true; // fe80::/10 link local, fec0::/10 site local
  if ((a & 0xff00) === 0xff00) return true; // multicast
  return false;
}

/** True only for a public http(s) address. The WHATWG URL parser normalizes decimal and hex IPv4 forms first. */
export function isPublicUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  if (u.username || u.password) return false;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[")) return !privateV6(host.slice(1, -1));
  const v4 = ipv4(host);
  if (v4) return !privateV4(v4);
  if (!host.includes(".")) return false; // single-label and internal names
  if (host === "localhost" || /\.(localhost|local|internal|lan|home|corp|intranet|arpa)$/.test(host)) return false;
  return true;
}

export interface FetcherOptions { fetch?: FetchFn; budget?: number; maxBytes?: number; timeoutMs?: number; /** Shared per-invocation quota: every outside call also spends one of the 50 subrequests. */ meter?: { hit(): void; left(): number } }

export function createGuardedFetcher(opts: FetcherOptions = {}) {
  const doFetch: FetchFn = opts.fetch ?? ((i, init) => fetch(i, init));
  const budget = opts.budget ?? OUTSIDE_CALL_BUDGET;
  const maxBytes = opts.maxBytes ?? MAX_BYTES;
  const timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  let used = 0;

  async function readCapped(res: Response): Promise<string | null> {
    const declared = Number(res.headers.get("content-length"));
    if (declared > maxBytes) return null;
    if (!res.body) return "";
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) {
      all.set(c, at);
      at += c.byteLength;
    }
    return new TextDecoder().decode(all);
  }

  async function fetchPublic(start: string): Promise<FetchResult> {
    let url = start;
    const deadline = Date.now() + timeoutMs; // one deadline for the whole chain of redirects, not a fresh one per hop
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!isPublicUrl(url)) return { ok: false, reason: "blocked" };
      if (used >= budget || (opts.meter && opts.meter.left() < 1)) return { ok: false, reason: "budget" };
      used++;
      opts.meter?.hit();
      const ctl = new AbortController();
      const left = deadline - Date.now();
      if (left <= 0) return { ok: false, reason: "timeout" };
      const timer = setTimeout(() => ctl.abort(), left);
      try {
        const res = await doFetch(url, {
          method: "GET", redirect: "manual", credentials: "omit", signal: ctl.signal,
          headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml,application/json;q=0.8,text/*;q=0.5" },
        });
        if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
          url = new URL(res.headers.get("location")!, url).toString();
          continue;
        }
        if (!res.ok) return { ok: false, reason: `http_${res.status}` };
        const contentType = res.headers.get("content-type") ?? "";
        if (!/^(text\/|application\/(json|xhtml|xml|ld\+json))/i.test(contentType)) return { ok: false, reason: "not_text" };
        const text = await readCapped(res);
        if (text === null) return { ok: false, reason: "too_large" };
        return { ok: true, url, status: res.status, text, contentType };
      } catch {
        return { ok: false, reason: ctl.signal.aborted ? "timeout" : "network" };
      } finally {
        clearTimeout(timer);
      }
    }
    return { ok: false, reason: "too_many_redirects" };
  }

  return { fetchPublic, used: () => used, remaining: () => Math.max(0, Math.min(budget - used, opts.meter ? opts.meter.left() : Number.POSITIVE_INFINITY)) };
}
export type GuardedFetcher = ReturnType<typeof createGuardedFetcher>;
