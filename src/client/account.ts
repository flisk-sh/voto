// Every call to Voto's own API names the account the page shows, so that after a switch in another tab this one is refused (src/api/auth.ts).
import { ACCOUNT_HEADER } from "../app/lib/account-header";

export function nameAccount(win: { fetch: typeof fetch }, doc: Pick<Document, "querySelector">): void {
  const plain = win.fetch.bind(win);
  win.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const shown = doc.querySelector("[data-flisk-login][data-account]")?.getAttribute("data-account");
    if (!shown || typeof input !== "string" || !input.startsWith("/api/")) return plain(input, init);
    const headers = new Headers(init?.headers);
    headers.set(ACCOUNT_HEADER, shown);
    return plain(input, { ...init, headers });
  }) as typeof fetch;
}
