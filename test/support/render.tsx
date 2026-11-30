import { Theme } from "@astryxdesign/core/theme";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { renderPage } from "../../src/app/render";
import { votoTheme } from "../../theme/theme-voto";
import type { World } from "./world";

/** Server-render a view in the Voto theme; returns the HTML. */
export function html(el: ReactElement): string {
  return renderToString(
    <Theme theme={votoTheme} mode="light">
      <MemoryRouter>{el}</MemoryRouter>
    </Theme>,
  );
}
/** The visible text of an HTML string: tags removed, entities decoded, spaces collapsed. */
export function text(h: string): string {
  return h
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}
/** Render a whole page through the loaders against a world, as the Worker does. */
export async function page(w: World, path: string, cookie?: string): Promise<{ status: number; html: string; text: string; headers: Headers }> {
  const res = await renderPage(new Request(`https://voto.test${path}`, { headers: cookie ? { cookie } : {} }), w.deps);
  const h = await res.text();
  return { status: res.status, html: h, text: text(h), headers: res.headers };
}
