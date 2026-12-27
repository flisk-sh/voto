// The launch guide only (SCR-15), sent with that page: its reading column, contents, story and pictures. Colours are the brand's.
import { BRAND } from "./brand-css";

const line = "1px solid var(--color-border)";
/** The ground and the floor of each picture on the bright side. The same two colours are in scripts/guide-art.ts. */
const GROUNDS = [
  ["[data-scene=door] [data-side=here],.guide-step[data-step=link]", BRAND.sun, "#F2A91E"],
  ["[data-scene=stage] [data-side=here],.guide-step[data-step=tell]", "#FFA6C9", "#F284AE"],
  ["[data-scene=day] [data-side=here],.guide-step[data-step=day]", "#8FB8FF", "#6C9DF0"],
  ["[data-scene=place] [data-side=here],.guide-step[data-step=after]", "#93DB9C", "#6FC47B"],
  ["[data-scene=counts] [data-side=here]", "#C9B1FF", "#A98BEB"],
  [".guide-step[data-step=live]", "#7FDCC4", "#54BFA4"],
];
export const GUIDE_CSS = [
  // the story: pictures from edge to edge, night on the left and a colour of the brand on the right
  `.guide-open{max-width:1168px;box-sizing:border-box;margin-inline:auto;padding:56px 24px 48px;display:grid;gap:20px;justify-items:start}.guide .guide-open .voto-lead{font-size:22px}.guide-wide{display:block;width:100%;height:auto;max-height:680px;object-fit:cover;background:${BRAND.sun}}`,
  ".guide-scene{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.guide-scene>h2{grid-column:1/-1;text-align:center;padding:88px 24px 40px}",
  ".guide-half{display:grid;grid-template-rows:1fr auto;color-scheme:light;overflow:hidden;background:linear-gradient(to top,var(--floor) 60px,var(--ground) 60px)}.guide-half img{display:block;width:100%;height:auto;max-height:620px;object-fit:contain;background:linear-gradient(to top,var(--floor) 15.4%,var(--ground) 15.4%)}",
  ".guide .guide-half p{color:inherit;padding:44px 40px 8px;max-width:22em;margin-inline:auto;font-size:26px;line-height:1.3;letter-spacing:-.015em;font-weight:600;text-align:center;text-wrap:balance}.guide-half p b{display:block;font-size:17px;letter-spacing:0;margin-bottom:10px}",
  `.guide-half[data-side=there]{--ground:${BRAND.ink};--floor:#33230F;color:#FFF7E3}.guide-half[data-side=there] p b{color:${BRAND.sun}}.guide-half[data-side=here]{color:${BRAND.ink}}`,
  ...GROUNDS.map(([at, ground, floor]) => `${at}{--ground:${ground};--floor:${floor}}`),
  ".guide-reveal{padding-top:96px}.guide-reveal>div{max-width:760px;margin:0 auto 40px;padding-inline:24px;display:grid;gap:16px;text-align:center;justify-items:center}.guide .guide-reveal .guide-figure{position:relative;max-width:720px;margin:-56px auto 0;box-sizing:border-box;width:calc(100% - 32px)}",
  ".guide-turn{text-align:center;padding:104px 24px 48px}",
  `.guide-step{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:center;color-scheme:light;color:${BRAND.ink};background:linear-gradient(to top,var(--floor) 15.4%,var(--ground) 15.4%)}.guide-step img{display:block;width:100%;height:auto;max-height:620px;object-fit:contain}.guide-step[data-step=day] img,.guide-step[data-step=live] img{order:2}`,
  `.guide-step>div{display:grid;gap:16px;justify-items:start;max-width:440px;padding:32px 40px 96px;margin-inline:auto}.guide-step b{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:${BRAND.ink};color:${BRAND.paper};font-size:20px}.guide .guide-step p{font-size:22px;line-height:1.45}`,
  // where the browser can tie motion to the scroll, the two worlds slide in; everywhere else they simply stand there
  "@supports (animation-timeline:view()){@media (prefers-reduced-motion:no-preference){.guide-half img{animation:guide-in linear both;animation-timeline:view();animation-range:entry 0% cover 40%}[data-side=there] img{--from:-12%}[data-side=here] img{--from:12%}@keyframes guide-in{from{translate:var(--from) 0}}}}",
  // the questions and the chapters under the story
  ".guide-rest{display:grid;gap:88px;grid-template-columns:minmax(0,1fr);width:100%;padding-block-start:88px}",
  ".guide p,.guide li,.guide td,.guide th,.guide label{font-size:18px;line-height:1.6}.guide-link{color:var(--color-text-accent);text-decoration:underline;text-underline-offset:3px}.guide p.guide-small{font-size:15px;line-height:1.5;color:var(--color-text-secondary)}.guide-note{border-block:2px solid var(--color-text-accent);padding-block:16px}.guide p{margin:0;text-wrap:pretty}.guide [id]{scroll-margin-top:80px}",
  // the first questions
  ".guide-questions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 48px;margin-top:24px}.guide-questions>div{border-top:" + line + ";padding-block:20px}.guide-questions p{margin-top:6px;font-size:17px}",
  `.guide-questions>div:target{background:${BRAND.ray};color:${BRAND.ink};color-scheme:light;box-shadow:0 0 0 12px ${BRAND.ray};border-color:transparent;border-radius:4px}`,
  // the chapters: closed until needed
  ".guide-chapters{margin-top:24px;border-bottom:" + line + "}.guide-chapters>details{border-top:" + line + "}.guide-chapters>details>summary{font-size:22px;letter-spacing:-.015em;padding-block:20px}.guide-chapters>details>div{display:grid;gap:20px;grid-template-columns:minmax(0,1fr);max-width:720px;padding-block:4px 48px}.guide-h3{margin-top:12px!important}",
  ".guide-list{margin:0;padding-inline-start:26px;display:grid;gap:10px}ul.guide-list{list-style:disc}ol.guide-list{list-style:decimal}",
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
  ".guide-figure details{margin-top:24px;border-top:1px solid #e4ddd0;padding-top:16px}.guide summary{cursor:pointer;font-weight:600}.guide-figure summary{font-size:17px}.guide-figure details p{margin-top:10px;font-size:17px}",
  `.guide-card{display:grid;grid-template-columns:240px minmax(0,1fr);gap:32px;align-items:center}.guide-card .voto-cover{height:140px;position:relative;margin-bottom:14px}.guide-card .voto-cover>span{width:80px;height:80px;border-radius:20px;font-size:44px;font-weight:700;color:${BRAND.box}}.guide-card p{font-size:16px;line-height:1.45}.guide-card .voto-meta{font-size:14px;color:#5c5346}.guide-card .guide-card-name{font-size:20px;font-weight:600}`,
  `.guide sup{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:${BRAND.ink};color:${BRAND.paper};font-size:12px;font-weight:600;line-height:1;margin-inline-start:6px;position:static;vertical-align:middle}.guide .voto-cover sup{position:absolute;top:10px;right:10px}`,
  ".guide-badges{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px}.guide-badges>div{display:grid;gap:8px;font-size:15px}.guide-badges img{display:block;max-width:100%;height:auto}",
  ".guide-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:32px}.guide-two>div{display:grid;gap:14px;align-content:start}",
  ".guide-check{display:grid;gap:28px}.guide fieldset{border:0;margin:0;padding:0;display:grid;gap:10px}.guide legend{font-size:20px;font-weight:600;margin-bottom:10px;padding:0}.guide-check label{display:grid;grid-template-columns:22px minmax(0,1fr);gap:12px;cursor:pointer}",
  `.guide-check input{width:20px;height:20px;margin:4px 0 0;accent-color:${BRAND.box}}.guide-check input:checked+span{color:var(--color-text-secondary);text-decoration:line-through}`,
  ".guide-end{border-top:2px solid var(--color-text-primary);padding-top:32px;display:grid;gap:20px}.guide .guide-end .guide-small{margin-top:24px}",
  "@media (max-width:767px){.guide-rest{gap:64px;padding-block-start:56px}.guide-open{padding-block:32px}.guide .guide-open .voto-lead{font-size:19px}.guide-wide{height:320px;object-position:47% 100%}.guide-reveal .guide-wide{object-position:35% 100%}" +
    ".guide-scene,.guide-step{grid-template-columns:minmax(0,1fr)}.guide-scene>h2{padding:64px 24px 28px}.guide .guide-half p{font-size:22px;padding:32px 24px 4px}.guide-step{background:var(--ground)}.guide-step[data-step] img{order:0}.guide-step>div{padding:28px 24px 48px;width:100%;box-sizing:border-box;max-width:none}.guide .guide-step p{font-size:19px}" +
    ".guide-questions,.guide-two,.guide-votes,.guide-card,.guide-badges{grid-template-columns:minmax(0,1fr)}.guide-figure{padding:20px}.guide-day>div{grid-template-columns:minmax(0,1fr);gap:4px}.guide-hours>span{display:none}}",
].join("");
