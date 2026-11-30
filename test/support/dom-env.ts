// Loaded before every test file (bunfig.toml [test] preload). react-dom/client decides what the browser supports (and so whether the
// `input` event reaches onChange) once, when it is first loaded, and Astryx loads it with its Toast module: so a DOM has to exist before
// any test file imports anything. This is the idle DOM; test/support/dom.ts swaps in one window per opened page and puts this one back.
import { Window } from "happy-dom";

const win = new Window({ url: "https://voto.test/", settings: { disableJavaScriptFileLoading: true, disableJavaScriptEvaluation: true, disableCSSFileLoading: true } });
// happy-dom has no `oninput` on the document, so React would treat the input event as unsupported (an old-IE fallback); browsers have it.
Object.defineProperty(win.document, "oninput", { value: null, configurable: true, writable: true });
const KEEP_BUN = new Set(["fetch", "crypto", "performance", "AbortController", "AbortSignal", "FormData", "File", "Blob", "URLSearchParams", "URL", "Headers", "Request", "Response", "console", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask", "structuredClone", "TextEncoder", "TextDecoder", "ReadableStream", "WritableStream", "TransformStream"]);
export const IDLE_GLOBALS: Record<string, unknown> = { window: win };
for (const k of ["document", "navigator", "location", "history", "localStorage", "sessionStorage", "HTMLElement", "HTMLInputElement", "HTMLButtonElement", "HTMLFormElement", "HTMLAnchorElement", "HTMLSelectElement", "HTMLTextAreaElement", "HTMLIFrameElement", "SVGElement", "Element", "Node", "NodeList", "Event", "CustomEvent", "MouseEvent", "KeyboardEvent", "FocusEvent", "InputEvent", "PointerEvent", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "MutationObserver", "ResizeObserver", "IntersectionObserver", "matchMedia", "DOMParser", "DocumentFragment", "Text", "Comment", "CSS", "screen"])
  if (k in win && !KEEP_BUN.has(k)) IDLE_GLOBALS[k] = (win as unknown as Record<string, unknown>)[k];
for (const [k, v] of Object.entries(IDLE_GLOBALS)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
