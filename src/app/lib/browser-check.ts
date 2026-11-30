// The browser check (Cloudflare Turnstile, invisible) token sent with a vote. The site key is public page config, not a secret:
// the server puts it in <meta name="voto-turnstile-key">. A page without a key, a blocked script or a slow check gives "" and the
// vote still goes through with lowered trust, never blocked (ADR-0006).
interface TurnstileApi {
  render(el: HTMLElement, o: Record<string, unknown>): string;
  execute(id: string): void;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
export const CHECK_TIMEOUT_MS = 6000;

const siteKey = (): string => document.querySelector<HTMLMetaElement>('meta[name="voto-turnstile-key"]')?.content ?? "";
let loading: Promise<TurnstileApi | null> | null = null;
function loadScript(): Promise<TurnstileApi | null> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = TURNSTILE_SCRIPT;
    s.async = true;
    s.onload = () => resolve(window.turnstile ?? null);
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
    setTimeout(() => resolve(window.turnstile ?? null), CHECK_TIMEOUT_MS);
  });
  return loading;
}

/** The token the invisible check produced for this vote, or "" when none could be had. Never throws. */
export async function browserCheckToken(): Promise<string> {
  try {
    const key = siteKey();
    if (!key) return "";
    const api = await loadScript();
    if (!api) return "";
    const holder = document.createElement("div");
    holder.hidden = true;
    document.body.appendChild(holder);
    return await new Promise<string>((resolve) => {
      const done = (t: string) => {
        clearTimeout(timer);
        try {
          api.remove(id);
        } catch {}
        holder.remove();
        resolve(t);
      };
      const timer = setTimeout(() => done(""), CHECK_TIMEOUT_MS);
      const id = api.render(holder, { sitekey: key, execution: "execute", appearance: "interaction-only", callback: (t: string) => done(t), "error-callback": () => done(""), "timeout-callback": () => done("") });
      api.execute(id);
    });
  } catch {
    return "";
  }
}
