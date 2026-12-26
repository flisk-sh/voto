// The few looks Astryx has no component for, as plain CSS on the theme's own variables: the ink hero of the board, the coloured letter tile
// and the card that lifts under the pointer. The colours are Voto's ink and the ones in its logo (public/icon.svg); no page sets a colour inline.
import { SEEDS } from "./theme-voto";

const TINTS = ["blue", "cyan", "green", "orange", "pink", "purple", "teal", "yellow"] as const;
export type Tint = (typeof TINTS)[number];

/** The same product always gets the same tint, on the server and in the browser. */
export function tintOf(name: string): Tint {
  let n = 0;
  for (const ch of name) n = (n * 31 + (ch.codePointAt(0) ?? 0)) % 9973;
  return TINTS[n % TINTS.length] as Tint;
}

const tile = (t: Tint) => `.voto-tile[data-tint="${t}"]{--color-neutral:var(--color-background-${t});--color-text-primary:var(--color-text-${t})}`;

export const BRAND_CSS = [
  // color-scheme: dark turns every light-dark() token inside to its dark value, so Astryx's own components fit on the ink
  `.voto-hero{color-scheme:dark;position:relative;overflow:hidden;border-radius:var(--radius-page);padding:40px;color:var(--color-text-primary);background:radial-gradient(60% 120% at 100% 0,#b04bff59,transparent 70%),radial-gradient(50% 110% at 78% 110%,#ff5a5f73,transparent 70%),${SEEDS.ink}}`,
  ".voto-hero-grid{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:32px;align-items:center}",
  ".voto-clock{min-width:240px;padding:24px;border-radius:var(--radius-container);background:#ffffff14;border:1px solid #ffffff24}",
  ".voto-clock-time{font-size:40px;line-height:1.15;font-variant-numeric:tabular-nums;letter-spacing:-0.02em}",
  ".voto-tile{display:inline-flex;flex:none}",
  ...TINTS.map(tile),
  ".voto-lift>*{height:100%;transition:transform .15s ease,box-shadow .15s ease}",
  ".voto-lift:hover>*,.voto-lift:focus-within>*{transform:translateY(-2px);box-shadow:var(--shadow-high)}",
  "@media (prefers-reduced-motion:reduce){.voto-lift>*{transition:none}.voto-lift:hover>*,.voto-lift:focus-within>*{transform:none}}",
  "@media (max-width:639px){.voto-wide{display:none!important}.voto-hero{padding:24px}.voto-hero-grid{grid-template-columns:minmax(0,1fr);gap:20px}.voto-clock{padding:16px}.voto-clock-time{font-size:30px}}",
].join("");
