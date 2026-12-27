// The launch guide only (SCR-15), sent with that page: its reading column, contents, story and pictures. Colours are the brand's.
import { BRAND } from "./brand-css";

const line = "1px solid var(--color-border)";
export const GUIDE_CSS = [
  ".guide-hero{padding-block:56px}.guide-hero::before{background-image:repeating-conic-gradient(from 3deg at 88% 110%,#FFD36B 0 9deg,transparent 9deg 18deg)}.guide-hero .voto-inner{display:grid;gap:20px;justify-items:start}",
  ".guide{display:grid;gap:80px;grid-template-columns:minmax(0,1fr);width:100%;padding-block-start:24px}",
  ".guide p,.guide li,.guide td,.guide th,.guide label{font-size:18px;line-height:1.6}.guide-link{color:var(--color-text-accent);text-decoration:underline;text-underline-offset:3px}.guide p.guide-small{font-size:15px;line-height:1.5;color:var(--color-text-secondary)}.guide-note{border-block:2px solid var(--color-text-accent);padding-block:16px}.guide p{margin:0;text-wrap:pretty}.guide [id]{scroll-margin-top:80px}",
  // the first questions
  ".guide-questions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 48px;margin-top:24px}.guide-questions>div{border-top:" + line + ";padding-block:20px}.guide-questions p{margin-top:6px;font-size:17px}",
  `.guide-questions>div:target{background:${BRAND.ray};color:${BRAND.ink};color-scheme:light;box-shadow:0 0 0 12px ${BRAND.ray};border-color:transparent;border-radius:4px}`,
  // contents beside the text on a wide screen, above it on a phone
  ".guide-body{display:grid;grid-template-columns:240px minmax(0,680px);gap:80px;align-items:start}.guide nav{position:sticky;top:88px;border-top:2px solid var(--color-text-primary);padding-top:16px}",
  ".guide nav ol{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:10px}.guide nav li{font-size:15px;line-height:1.4}.guide nav a{color:var(--color-text-secondary);text-decoration:none}.guide nav a:hover{text-decoration:underline}.guide nav a[aria-current]{color:var(--color-text-accent);font-weight:600}",
  ".guide article{display:grid;gap:88px;grid-template-columns:minmax(0,1fr)}.guide article>section{display:grid;gap:20px;grid-template-columns:minmax(0,1fr)}.guide-h3{margin-top:12px!important}",
  ".guide-list{margin:0;padding-inline-start:26px;display:grid;gap:10px}ul.guide-list{list-style:disc}ol.guide-list{list-style:decimal}",
  // the story
  `.guide-story{border-radius:16px;padding:20px 24px;background:${BRAND.sun};color:${BRAND.ink};color-scheme:light}`,
  // tables and messages
  ".guide-table{overflow-x:auto}.guide-table table{width:100%;border-collapse:collapse}.guide-table th,.guide-table td{font-size:16px;line-height:1.45;padding:10px 14px 10px 0;text-align:start;vertical-align:top;border-bottom:" + line + "}",
  `.guide-message{border-radius:16px;padding:20px 24px;background:${BRAND.paper};color:${BRAND.ink};color-scheme:light;display:grid;gap:12px}.guide-message>div{display:flex;justify-content:space-between;align-items:center;gap:12px}.guide-message p{white-space:pre-wrap}`,
  // pictures
  `.guide-figure{margin:8px 0;border-radius:20px;padding:28px;background:${BRAND.paper};color:${BRAND.ink};color-scheme:light}.guide figcaption{margin-top:20px;font-size:15px;line-height:1.5;color:#5c5346}`,
  ".guide-day{display:grid;gap:12px}.guide-day>div{display:grid;grid-template-columns:112px minmax(0,1fr);gap:12px;align-items:center;font-size:15px}",
  `.guide-bar{position:relative;height:28px;border-radius:8px;background:#f1ece2;overflow:hidden}.guide-bar i{position:absolute;inset-block:0;background:${BRAND.sun}}.guide-bar em{position:absolute;inset-block:0;right:0;background:repeating-linear-gradient(45deg,${BRAND.ink} 0 3px,#f1ece2 3px 8px)}`,
  ".guide-hours>div{position:relative;height:20px}.guide-hours b{position:absolute;font-size:14px;font-weight:600;white-space:nowrap}",
  ".guide-votes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px;font-size:17px}.guide-votes>div>div{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}",
  `.guide [data-dot]{--dot:${BRAND.box}}.guide-votes i{width:28px;height:28px;border-radius:50%;box-sizing:border-box;display:grid;place-items:center;border:2px solid var(--dot)}`,
  `.guide-votes i[data-dot=full]{background:var(--dot)}.guide-votes i[data-dot=small]::after{content:"";width:8px;height:8px;border-radius:50%;background:var(--dot)}.guide [data-dot=none]{--dot:#a79f92}`,
  '.guide-key{white-space:nowrap;margin-inline-end:10px}.guide-key::before{content:"";display:inline-block;width:12px;height:12px;box-sizing:border-box;border-radius:50%;border:2px solid var(--dot);margin-inline-end:6px;vertical-align:-1px}.guide-key[data-dot=full]::before{background:var(--dot)}.guide-key[data-dot=small]::before{background:radial-gradient(var(--dot) 2px,transparent 2.5px)}',
  ".guide details{margin-top:24px;border-top:1px solid #e4ddd0;padding-top:16px}.guide summary{cursor:pointer;font-size:17px;font-weight:600}.guide details p{margin-top:10px;font-size:17px}",
  ".guide-rules{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}.guide-rules svg{display:block;width:100%;height:auto;border-radius:20px}",
  `.guide-card{display:grid;grid-template-columns:240px minmax(0,1fr);gap:32px;align-items:center}.guide-card .voto-cover{height:140px;position:relative;margin-bottom:14px}.guide-card .voto-cover>span{width:80px;height:80px;border-radius:20px;font-size:44px;font-weight:700;color:${BRAND.box}}.guide-card p{font-size:16px;line-height:1.45}.guide-card .voto-meta{font-size:14px;color:#5c5346}.guide-card .guide-card-name{font-size:20px;font-weight:600}`,
  `.guide sup{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:${BRAND.ink};color:${BRAND.paper};font-size:12px;font-weight:600;line-height:1;margin-inline-start:6px;position:static;vertical-align:middle}.guide .voto-cover sup{position:absolute;top:10px;right:10px}`,
  ".guide-badges{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px}.guide-badges>div{display:grid;gap:8px;font-size:15px}.guide-badges img{display:block;max-width:100%;height:auto}",
  ".guide-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:32px}.guide-two>div{display:grid;gap:14px;align-content:start}",
  ".guide-check{display:grid;gap:28px}.guide fieldset{border:0;margin:0;padding:0;display:grid;gap:10px}.guide legend{font-size:20px;font-weight:600;margin-bottom:10px;padding:0}.guide-check label{display:grid;grid-template-columns:22px minmax(0,1fr);gap:12px;cursor:pointer}",
  `.guide-check input{width:20px;height:20px;margin:4px 0 0;accent-color:${BRAND.box}}.guide-check input:checked+span{color:var(--color-text-secondary);text-decoration:line-through}`,
  ".guide-end{border-top:2px solid var(--color-text-primary);padding-top:32px}",
  "@media (max-width:1023px){.guide-body{grid-template-columns:minmax(0,1fr);gap:56px}.guide nav{position:static}.guide nav li{font-size:17px}}",
  "@media (max-width:767px){.guide{gap:56px}.guide article{gap:64px}.guide-hero{padding-block:36px}.guide-questions,.guide-two,.guide-votes{grid-template-columns:minmax(0,1fr)}.guide-card{grid-template-columns:minmax(0,1fr)}.guide-figure{padding:20px}.guide-badges{grid-template-columns:minmax(0,1fr)}.guide-day>div{grid-template-columns:minmax(0,1fr);gap:4px}.guide-hours>span{display:none}.guide-rules{gap:12px}}",
].join("");
