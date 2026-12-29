// The looks Astryx has no component for, as plain CSS on the theme's own variables: the sun-yellow opening of the board with its ballot
// box, the launch cards with a coloured cover, the open rows of products and the rules in pictures. The colours come from Voto's logo
// (public/icon.svg) and its accent; no page sets a colour of its own.
import { SEEDS } from "./theme-voto";

const TINTS = ["blue", "cyan", "green", "orange", "pink", "purple", "teal", "yellow"] as const;
export type Tint = (typeof TINTS)[number];

/** The same product always gets the same tint, on the server and in the browser. */
export function tintOf(name: string): Tint {
  let n = 0;
  for (const ch of name) n = (n * 31 + (ch.codePointAt(0) ?? 0)) % 9973;
  return TINTS[n % TINTS.length] as Tint;
}

/** Flat colours of the brand. `sun` is the box in the logo, `paper` a ballot. */
export const BRAND = { sun: "#FFC53D", ray: "#FFD36B", ink: "#1C1206", paper: "#FFFFFF", box: SEEDS.accent, boxDark: "#8E2408" } as const;

/** Covers are strong flat colours, not the pale tag colours: the logo stands on them in a white tile. */
const COVER: Record<Tint, string> = { blue: "#8FB8FF", cyan: "#7FDCEB", green: "#93DB9C", orange: "#FFB07A", pink: "#FFA6C9", purple: "#C9B1FF", teal: "#7FDCC4", yellow: "#FFD766" };

const tile = (t: Tint) => `.voto-tile[data-tint="${t}"]{--color-neutral:var(--color-background-${t});--color-text-primary:var(--color-text-${t})}.voto-cover[data-tint="${t}"],.voto-cover-band[data-tint="${t}"]{background:${COVER[t]}}`;
/** Outranks the headline rule in src/app/render.tsx, which repeats :not(#\#) four times. */
const own = (s: string) => `[data-astryx-theme="voto"] ${s}${":not(#\\#)".repeat(5)}`;

export const BRAND_CSS = [
  ".voto-page{display:grid;gap:80px;grid-template-columns:minmax(0,1fr)}",
  ".voto-inner{max-width:1120px;margin-inline:auto}",
  // the yellow band is the same in light and dark mode, so everything on it takes its light value
  `.voto-hero{color-scheme:light;background:${BRAND.sun};color:${BRAND.ink};padding-inline:24px;overflow:hidden;position:relative;isolation:isolate}`,
  // sun rays from behind the ballot box, flat: one lighter yellow over the sun
  `.voto-hero::before{content:"";position:absolute;z-index:-1;inset:0;background:repeating-conic-gradient(from 3deg at 74% 88%,${BRAND.ray} 0 9deg,transparent 9deg 18deg)}`,
  ".voto-hero-grid{display:grid;grid-template-columns:minmax(0,1fr) 480px;gap:32px;min-height:440px}",
  ".voto-hero-text{align-self:center;padding-block:48px;display:flex;flex-direction:column;align-items:flex-start;gap:20px}",
  `${own(".voto-title")}{margin:0;font-size:min(62px,4.7vw);line-height:1;font-weight:600;letter-spacing:-.04em;text-wrap:balance}`,
  ".voto-lead{margin:0;font-size:20px;line-height:1.45;max-width:30em;text-wrap:pretty}",
  ".voto-hero-actions{display:flex;flex-wrap:wrap;gap:12px;align-items:center}",
  ".voto-clock{margin:0;font-size:16px;line-height:1.4}",
  ".voto-clock b{font-weight:600;font-variant-numeric:tabular-nums}",
  // the picture: product logos on ballots above a ballot box
  ".voto-box{pointer-events:none;position:relative;align-self:end;height:400px;width:480px}",
  ".voto-box svg{position:absolute;inset:auto 0 0;width:100%;display:block}",
  `.voto-ballot{position:absolute;box-sizing:border-box;width:88px;height:88px;border-radius:20px;background:${BRAND.paper} center/56px 56px no-repeat;box-shadow:0 10px 24px #6b3f0033}`,
  // section heads
  `${own(".voto-h2")}{margin:0;font-size:32px;line-height:1.15;font-weight:600;letter-spacing:-.025em}`,
  ".voto-sub{margin:0;font-size:17px;line-height:1.5;color:var(--color-text-secondary);max-width:44em;text-wrap:pretty}",
  // a launch: a coloured cover with the logo, then the words, then the vote
  ".voto-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:40px 28px}",
  ".voto-launch{position:relative;display:grid;grid-template-rows:auto 1fr;gap:16px;min-width:0}",
  ".voto-cover{display:grid;place-items:center;height:200px;border-radius:20px;color-scheme:light;transition:transform .18s ease}",
  ".voto-launch:hover .voto-cover{transform:translateY(-4px)}",
  `.voto-cover>span{display:grid;place-items:center;width:112px;height:112px;border-radius:26px;background:${BRAND.paper};box-shadow:0 10px 24px #00000024;transition:transform .18s ease}`,
  ".voto-launch:hover .voto-cover>span{transform:rotate(-4deg)}",
  ".voto-launch-text{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 16px;align-content:start;align-items:start}",
  `${own(".voto-name")}{margin:0;font-size:20px;line-height:1.3;font-weight:600;letter-spacing:-.015em}`,
  ".voto-name a{color:var(--color-text-primary);text-decoration:none}.voto-name a:hover{text-decoration:underline;text-underline-offset:3px}",
  ".voto-line{margin:0;font-size:16px;line-height:1.45;color:var(--color-text-primary);text-wrap:pretty}",
  ".voto-meta{margin:0;font-size:14px;line-height:1.5;color:var(--color-text-secondary)}",
  ".voto-vote{position:relative;z-index:1}",
  // an open vote is the main action of the page, so it looks like the primary button (Astryx draws a toggle that is off as plain text)
  `${own('.voto-cast:not(:disabled):not([aria-disabled="true"])')}{background-color:var(--color-accent);color:var(--color-on-accent)}`,
  // the open place after the last launch
  ".voto-open{display:grid;place-items:center;align-content:center;gap:12px;height:200px;border-radius:20px;border:2px dashed var(--color-border-emphasized);box-sizing:border-box;color:var(--color-text-secondary)}",
  // it never starts a line of its own on a wide screen
  "@media (min-width:1024px){.voto-open-place:nth-child(3n+1){display:none}}@media (min-width:768px) and (max-width:1023px){.voto-open-place:nth-child(2n+1){display:none}}",
  // the day nothing launches
  `.voto-empty{display:flex;flex-wrap:wrap;gap:20px 32px;align-items:center;justify-content:space-between;padding:32px;border-radius:20px;color-scheme:light;background:${BRAND.paper};color:${BRAND.ink}}`,
  // products Voto lists: open rows, no boxes
  ".voto-rows{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));column-gap:40px}",
  ".voto-row{position:relative;display:grid;grid-template-columns:64px minmax(0,1fr);gap:16px;align-items:start;padding-block:20px;border-top:1px solid var(--color-border)}",
  `${own(".voto-row .voto-name")}{font-size:18px}`,
  ".voto-launch .voto-name a::after,.voto-row .voto-name a::after{content:'';position:absolute;inset:0}",
  // the rules, each with its own small picture
  ".voto-rule{display:grid;gap:8px;align-content:start}",
  ".voto-rule svg{display:block;width:100%;height:auto;border-radius:20px;margin-bottom:12px}",
  // the head of a product's page
  ".voto-product{color-scheme:light;padding:56px 24px;color:#17130c}",
  ".voto-product-grid{display:grid;grid-template-columns:auto minmax(0,1fr);gap:32px;align-items:center}",
  `.voto-product-logo{display:grid;place-items:center;width:168px;height:168px;border-radius:36px;background:${BRAND.paper};box-shadow:0 14px 32px #00000024}`,
  `${own(".voto-product .voto-title")}{font-size:56px}`,
  ".voto-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:48px}",
  ".voto-product-text{display:flex;flex-direction:column;align-items:flex-start;gap:12px;min-width:0;overflow-wrap:anywhere}.voto-product .voto-line{color:inherit}.voto-product .voto-hero-actions{margin-top:12px}",
  ".voto-fact{border-top:2px solid var(--color-text-primary);padding-top:20px;min-width:0;display:grid;gap:16px;align-content:start}",
  ".voto-story{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:40px;align-items:start}",
  ".voto-side{display:grid;gap:32px;min-width:0}",
  ".voto-picture{aspect-ratio:16/10;border-radius:20px;background:var(--color-background-muted) center/cover no-repeat}",
  ".voto-about{margin:0;font-size:18px;line-height:1.6;white-space:pre-line;overflow-wrap:anywhere}",
  ".voto-cover{position:relative;overflow:hidden}.voto-shot{position:absolute;inset:0;background:center/cover no-repeat}",
  // with a picture the logo moves to the corner, on top of it
  ".voto-shot+span{position:relative;place-self:end start;margin:12px;zoom:.5}",
  ".voto-tile{display:inline-flex;flex:none}",
  ...TINTS.map(tile),
  // on a white tile the letters need no second box
  ".voto-cover .voto-tile[data-tint],.voto-product-logo .voto-tile[data-tint]{--color-neutral:transparent}",
  "@media (max-width:1023px){.voto-hero-grid{grid-template-columns:minmax(0,1fr) 380px}.voto-box{width:480px;transform:scale(.78);transform-origin:bottom right;justify-self:end}.voto-title:not(#\\#):not(#\\#):not(#\\#):not(#\\#):not(#\\#):not(#\\#){font-size:min(40px,4.2vw)}.voto-grid,.voto-rows{grid-template-columns:repeat(2,minmax(0,1fr))}}",
  // on a phone a launch is a row, so ten of them stay quick to read
  "@media (max-width:767px){.voto-hero::before{background-image:repeating-conic-gradient(from 3deg at 50% 84%,#FFD36B 0 9deg,transparent 9deg 18deg)}.voto-wide{display:none!important}.voto-hero-grid{grid-template-columns:minmax(0,1fr);gap:0;min-height:0}.voto-hero-text{padding-block:32px 8px;gap:16px}.voto-title:not(#\\#):not(#\\#):not(#\\#):not(#\\#):not(#\\#):not(#\\#){font-size:min(44px,8.8vw)}.voto-lead{font-size:18px}" +
    ".voto-page{gap:56px}.voto-box{height:400px;width:480px;margin:-140px 0 0;left:50%;transform:translateX(-50%) scale(.65);transform-origin:bottom center;justify-self:start}" +
    ".voto-h2:not(#\\#):not(#\\#):not(#\\#):not(#\\#):not(#\\#):not(#\\#){font-size:28px}.voto-grid,.voto-rows,.voto-facts{grid-template-columns:minmax(0,1fr)}.voto-grid{gap:24px}.voto-facts{gap:32px}" +
    ".voto-launch{grid-template-columns:72px minmax(0,1fr);grid-template-rows:auto}.voto-cover{height:72px;border-radius:18px}.voto-cover>span{width:52px;height:52px;border-radius:13px;box-shadow:none}.voto-cover>span>span{zoom:.5}.voto-open{height:72px;border-radius:18px}.voto-empty{padding:24px}" +
    ".voto-story{grid-template-columns:minmax(0,1fr);gap:32px}.voto-shot+span{display:none!important}.voto-product{padding-block:32px}.voto-product-grid{grid-template-columns:minmax(0,1fr);gap:20px}.voto-product-logo{width:112px;height:112px;border-radius:26px}.voto-product-logo>span{zoom:.7}}",
  "@media (prefers-reduced-motion:no-preference){.voto-ballot{animation:voto-drop .6s cubic-bezier(.2,.9,.3,1.15) backwards}.voto-ballot:nth-child(2n){animation-delay:.07s}.voto-ballot:nth-child(3n){animation-delay:.14s}@keyframes voto-drop{from{translate:0 -60px;opacity:0}}}",
  "@media (prefers-reduced-motion:reduce){.voto-cover,.voto-cover>span{transition:none!important;transform:none!important}}",
].join("");
