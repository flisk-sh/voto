// A browser for tests: the server's own HTML for a route is put in a happy-dom window and taken over by the same client code the bundle
// runs (src/client/hydrate.tsx), against the real handlers of a world. Review lap 3 (ASK 14): the client was only tested through its
// functions, never as a page, and a hydration mismatch (React #418) shipped once because nothing ran the page in a DOM.

import { Window } from "happy-dom";
import { act } from "react";
import { page } from "./render";
import type { World } from "./world";

const BORROWED = ["window", "document", "navigator", "location", "history", "localStorage", "sessionStorage", "HTMLElement", "HTMLInputElement", "HTMLButtonElement", "HTMLFormElement", "HTMLAnchorElement", "HTMLSelectElement", "HTMLTextAreaElement", "HTMLIFrameElement", "SVGElement", "Element", "Node", "NodeList", "Event", "CustomEvent", "MouseEvent", "KeyboardEvent", "FocusEvent", "InputEvent", "PointerEvent", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "MutationObserver", "ResizeObserver", "IntersectionObserver", "matchMedia", "DOMParser", "DocumentFragment", "Text", "Comment", "AbortController", "AbortSignal", "FormData", "File", "Blob", "URLSearchParams", "CSS", "screen", "performance", "fetch", "crypto"];

export interface DomPage {
  win: Window;
  doc: Document;
  html: string;
  status: number;
  /** React's recoverable errors and console errors during hydration and use (a hydration mismatch is one of them). */
  errors: string[];
  /** Calls the page made to the API after it opened. */
  fetches: { method: string; url: string }[];
  /** Places the page tried to go to (location.assign / replace). */
  navigations: string[];
  text(): string;
  settle(): Promise<void>;
  /** Takes the page over now (for a test that opened it with `hydrate: false` to set something up first). */
  hydrate(): Promise<void>;
  click(target: string | Element): Promise<void>;
  type(target: string | Element, value: string): Promise<void>;
  close(): void;
}

const restore: (() => void)[] = [];
function borrow(win: Window, extra: Record<string, unknown>) {
  const g = globalThis as Record<string, unknown>;
  const all = { ...Object.fromEntries(BORROWED.filter((k) => k in win && !["fetch", "crypto", "performance", "AbortController", "AbortSignal", "FormData", "File", "Blob", "URLSearchParams"].includes(k)).map((k) => [k, (win as unknown as Record<string, unknown>)[k]])), window: win, ...extra };
  for (const [k, v] of Object.entries(all)) {
    const had = Object.getOwnPropertyDescriptor(g, k);
    Object.defineProperty(g, k, { value: v, configurable: true, writable: true });
    restore.push(() => (had ? Object.defineProperty(g, k, had) : delete g[k]));
  }
}

/** Opens `path` as a browser would: the server HTML, then the client code takes it over. `cookie` is the signed-in person. */
export async function openPage(w: World, path: string, o: { cookie?: string; hydrate?: boolean; userAgent?: string } = {}): Promise<DomPage> {
  const served = await page(w, path, o.cookie);
  const win = new Window({ url: `https://voto.test${path}`, settings: { disableJavaScriptFileLoading: true, disableJavaScriptEvaluation: true, disableCSSFileLoading: true, navigation: { disableMainFrameNavigation: true, disableChildFrameNavigation: true, disableChildPageNavigation: true, disableFallbackToSetURL: true } } });
  win.document.write(served.html);
  Object.defineProperty(win.document, "oninput", { value: null, configurable: true, writable: true }); // see dom-env.ts
  const errors: string[] = [];
  const fetches: DomPage["fetches"] = [];
  const navigations: string[] = [];
  const fetchLike = (async (input: unknown, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    fetches.push({ method, url });
    if (url.startsWith("https://challenges.cloudflare.com")) return new Response("", { status: 404 });
    return w.call(method, url.replace("https://voto.test", ""), { cookie: o.cookie, headers: (init.headers ?? {}) as Record<string, string>, body: init.body ? JSON.parse(init.body as string) : undefined });
  }) as unknown as typeof fetch;
  const loc = win.location as unknown as { assign(u: string): void; replace(u: string): void };
  loc.assign = (u) => { navigations.push(String(u)); };
  loc.replace = (u) => { navigations.push(String(u)); };
  borrow(win, { fetch: fetchLike });
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const realError = console.error;
  console.error = (...a: unknown[]) => { errors.push(a.map(String).join(" ").slice(0, 400)); };
  restore.push(() => { console.error = realError; });
  const { hydrateApp } = await import("../../src/client/hydrate"); // not at the top: the idle DOM of dom-env.ts must exist first
  let root: ReturnType<typeof hydrateApp> = null;
  const hydrate = async () => { await act(async () => { root = hydrateApp(win.document as unknown as Document, (e) => errors.push(`recoverable: ${String((e as Error)?.message ?? e).slice(0, 300)}`)); }); };
  if (o.hydrate !== false) await hydrate();
  const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
  const find = (t: string | Element) => (typeof t === "string" ? (win.document.querySelector(t) as unknown as Element | null) : t);
  const dom: DomPage = {
    win, doc: win.document as unknown as Document, html: served.html, status: served.status, errors, fetches, navigations,
    text: () => {
      const copy = win.document.body.cloneNode(true) as unknown as Element;
      for (const x of copy.querySelectorAll("script, style, noscript")) x.remove(); // what a person reads, not the data the page carries
      return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
    },
    settle,
    hydrate,
    async click(target) {
      const el = find(target);
      if (!el) throw new Error(`nothing to click: ${String(target)}`);
      await act(async () => {
        (el as unknown as HTMLElement).dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event); // a submit button submits its form by itself
      });
      await settle();
    },
    async type(target, value) {
      const el = find(target) as unknown as HTMLInputElement | null;
      if (!el) throw new Error(`nothing to type in: ${String(target)}`);
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set;
        setter?.call(el, value);
        el.dispatchEvent(new win.Event("input", { bubbles: true }) as unknown as Event);
        el.dispatchEvent(new win.Event("change", { bubbles: true }) as unknown as Event);
      });
    },
    close() {
      act(() => { (root as { unmount(): void } | null)?.unmount(); });
      while (restore.length) restore.pop()!();
      win.close();
    },
  };
  return dom;
}
