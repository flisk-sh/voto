// The pictures of the launch guide (SCR-15), drawn in code so that they share one cast and one set of colours. `build:assets` writes
// them to public/assets/guide/*.svg. They are files and not inline SVG, because the page is rendered on a small CPU budget.
import { BRAND } from "../theme/brand-css";

const { sun, ray, ink, paper, box, boxDark } = BRAND;
const pink = "#FFA6C9", blue = "#8FB8FF", green = "#93DB9C", purple = "#C9B1FF", teal = "#7FDCC4", cream = "#FFF7E3";
/** The world outside: dark, with three browns for its things. */
const night = { ground: ink, floor: "#33230F", thing: "#4D3719", edge: "#7A5C30", light: "#FFE3A3" };

const W = 640, H = 520, FLOOR = 440;
type Mood = "happy" | "sad" | "flat" | "wow" | "asleep";
type Arms = "down" | "up" | "wave" | "hold" | "none";
interface Who { x: number; y?: number; s?: number; fill?: string; mood?: Mood; arms?: Arms; look?: number; turn?: number; limb?: string; bite?: boolean }

const line = (d: string, stroke: string, w = 7, extra = "") => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, r = 0, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${extra}/>`;
const dot = (x: number, y: number, r: number, fill: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const at = (x: number, y: number, inner: string, turn = 0, s = 1) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${s})">${inner}</g>`;
const word = (x: number, y: number, t: string, size: number, fill: string, anchor = "middle") => `<text x="${x}" y="${y}" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-weight="700" font-size="${size}" fill="${fill}" text-anchor="${anchor}">${t}</text>`;

const MOUTH: Record<Mood, string> = { happy: "M-13 -70q13 15 26 0", sad: "M-12 -62q12 -12 24 0", flat: "M-10 -66h20", wow: "M0 -72a7 8 0 1 0 .1 0", asleep: "M-7 -66h14" };
const ARMS: Record<Arms, string> = { down: "M-50 -76q-16 14 -14 34M50 -76q16 14 14 34", up: "M-50 -80q-20 -14 -20 -42M50 -80q20 -14 20 -42", wave: "M-50 -76q-16 14 -14 34M50 -80q22 -10 24 -42", hold: "M-50 -74q-14 12 -2 28M50 -76q22 2 34 -10", none: "" };
/** A product: a square with a face. Crumb, the one the story follows, is the white one with a bite out of its corner. */
function who({ x, y = FLOOR, s = 1, fill = paper, mood = "happy", arms = "down", look = 0, turn = 0, limb = ink, bite = fill === paper }: Who): string {
  const body = bite ? "M-26 -132H16a14 14 0 0 0 14 17a14 14 0 0 0 20 16V-56a26 26 0 0 1-26 26H-24a26 26 0 0 1-26-26V-106a26 26 0 0 1 24-26z" : "M-24 -132H24a26 26 0 0 1 26 26V-56a26 26 0 0 1-26 26H-24a26 26 0 0 1-26-26V-106a26 26 0 0 1 26-26z";
  const eyes = mood === "asleep" ? line(`M-25 -86q8 7 16 0M9 -86q8 7 16 0`, ink, 5) : dot(-17 + look, -88, 6.5, ink) + dot(17 + look, -88, 6.5, ink);
  const crumbs = bite ? dot(44, -127, 5, fill) + dot(58, -116, 3.5, fill) : "";
  return at(x, y, line("M-20 -34V-4h-9M20 -34V-4h9", limb, 8) + line(ARMS[arms], limb, 8) + `<path d="${body}" fill="${fill}"/>` + eyes + line(MOUTH[mood], ink, 5) + crumbs, turn, s);
}
const tick = (x: number, y: number, s: number, c: string) => line(`M${x - 14 * s} ${y}l${10 * s} ${11 * s} ${19 * s}-${23 * s}`, c, 7 * s);
const ballot = (x: number, y: number, turn: number, s = 1, fill: string = paper) => at(x, y, rect(-32, -42, 64, 84, fill, 10) + tick(-1, -2, 1, box), turn, s);
const coin = (x: number, y: number, r = 20) => dot(x, y, r, sun) + dot(x, y, r * 0.72, "#E09A0F") + word(x, y + r * 0.38, "$", r * 1.05, cream);
const rays = (cx: number, cy: number, fill: string, w = W) => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * 2 * Math.PI, b = a + Math.PI / 12, R = w * 1.3; return `<path d="M${cx} ${cy}L${(cx + R * Math.cos(a)).toFixed(0)} ${(cy + R * Math.sin(a)).toFixed(0)}L${(cx + R * Math.cos(b)).toFixed(0)} ${(cy + R * Math.sin(b)).toFixed(0)}z" fill="${fill}"/>`; }).join("");
const bigBox = (x: number, y: number, s = 1) => at(x, y, `<path d="M-130 -150l22-26h216l22 26z" fill="${boxDark}"/><path d="M-58 -168h116l6 10H-64z" fill="${ink}"/>` + rect(-140, -152, 280, 152, box, 12) + tick(-4, -78, 2.4, paper), 0, s);

const svg = (ground: string, inner: string, w = W, h = H) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${rect(0, 0, w, h, ground)}${inner}</svg>`;
const dark = (inner: string) => svg(night.ground, rect(0, FLOOR, W, H - FLOOR, night.floor) + inner);
const lit = (ground: string, floor: string, inner: string) => svg(ground, rect(0, FLOOR, W, H - FLOOR, floor) + inner);
const nightWho = (o: Who) => who({ limb: night.edge, ...o });

/** A dial of 24 hours, midnight at the top; `hidden` hours from midnight are covered. */
function dial(cx: number, cy: number, r: number, hidden: number, cover: string, open: string, hand: string): string {
  const p = (h: number, k: number) => { const a = (h / 24) * 2 * Math.PI - Math.PI / 2; return `${(cx + k * Math.cos(a)).toFixed(1)} ${(cy + k * Math.sin(a)).toFixed(1)}`; };
  const slice = hidden >= 24 ? dot(cx, cy, r, cover) : `<path d="M${cx} ${cy}L${p(0, r)}A${r} ${r} 0 ${hidden > 12 ? 1 : 0} 1 ${p(hidden, r)}z" fill="${cover}"/>`;
  const marks = Array.from({ length: 24 }, (_, h) => line(`M${p(h, r + 12)}L${p(h, r + (h % 6 ? 18 : 26))}`, hand, h % 6 ? 4 : 7)).join("");
  return dot(cx, cy, r, open) + slice + marks;
}

export function guideArt(): Record<string, string> {
  return {
    // the opening: one wide picture, night on the left and day on the right
    hero: svg(night.ground, `<path d="M700 0H1600V640H620z" fill="${sun}"/><clipPath id="d"><path d="M700 0H1600V640H620z"/></clipPath><g clip-path="url(#d)">${rays(1180, 470, ray, 1100)}</g>` +
      `<path d="M0 540H630L620 640H0z" fill="${night.floor}"/><path d="M632 540H1600V640H620z" fill="#F2A91E"/>` +
      [[80, 90], [190, 50], [330, 110], [470, 60], [580, 130], [250, 180]].map(([x, y]) => dot(x!, y!, 4, night.light)).join("") +
      // a tall podium, seen from far below
      rect(300, 420, 100, 120, night.thing, 8) + rect(400, 330, 100, 210, night.edge, 8) + rect(500, 450, 90, 90, night.thing, 8) + word(350, 490, "2", 48, night.edge) + word(450, 410, "1", 60, night.ground) + word(545, 512, "3", 42, night.edge) +
      nightWho({ x: 350, y: 420, s: 0.7, fill: purple, mood: "flat", arms: "none" }) + nightWho({ x: 450, y: 330, s: 0.8, fill: green, arms: "up" }) + nightWho({ x: 545, y: 450, s: 0.62, fill: blue, mood: "flat", arms: "none" }) + nightWho({ x: 130, y: 540, s: 0.95, mood: "sad", look: 6 }) +
      bigBox(1180, 540, 1.35) + ballot(1040, 200, -14, 1.2) + ballot(1180, 120, 6, 1.35) + ballot(1330, 190, 14, 1.2) + ballot(1183, 262, 2, 1.1) +
      who({ x: 820, y: 540, s: 1.35, arms: "up" }) + who({ x: 945, y: 540, s: 0.9, fill: pink, look: 5 }) + who({ x: 1430, y: 540, s: 1, fill: blue, arms: "wave", look: -5 }) + who({ x: 1535, y: 540, s: 0.8, fill: green, look: -5 }), 1600, 640),

    // 1. the door
    "door-elsewhere": dark(rect(330, 130, 230, 310, night.thing, 14) + rect(310, 110, 270, 44, night.edge, 10) + rect(362, 190, 166, 110, night.light, 10) + coin(445, 245, 38) + rect(330, 318, 230, 16, night.edge) +
      rect(270, 330, 18, 110, night.edge, 6) + rect(186, 340, 100, 20, box, 8) + [200, 246].map((x) => rect(x, 340, 24, 20, cream)).join("") + nightWho({ x: 95, y: 440, s: 1.1, mood: "sad", arms: "down", look: 8 })),
    "door-voto": lit(sun, "#F2A91E", dot(400, 260, 235, ray) + rect(0, FLOOR, W, H - FLOOR, "#F2A91E") + `<path d="M280 440V210a120 120 0 0 1 240 0V440z" fill="${paper}"/><path d="M280 440V210a120 120 0 0 1 60-104V478l-60 0z" fill="${box}"/>` + dot(322, 300, 8, cream) +
      who({ x: 430, y: 440, s: 1.05, fill: green, arms: "wave" }) + who({ x: 200, y: 470, s: 1.2, arms: "up", look: 7 }) + who({ x: 70, y: 455, s: 0.85, fill: pink, look: 6 })),

    // 2. who gets in
    "stage-elsewhere": dark(`<path d="M150 0h70l110 440H60z" fill="${night.light}" opacity=".22"/>` + rect(60, 410, 270, 30, night.edge, 8) + nightWho({ x: 130, y: 410, s: 0.85, fill: green, arms: "up" }) + nightWho({ x: 250, y: 410, s: 0.85, fill: blue }) +
      line("M370 440V340M600 440V340", night.edge, 12) + line("M370 352q115 66 230 0", box, 12) + dot(370, 332, 12, sun) + dot(600, 332, 12, sun) + nightWho({ x: 425, y: 496, s: 0.95, mood: "sad", look: -7 }) + nightWho({ x: 535, y: 490, s: 0.8, fill: pink, mood: "flat", look: -7 })),
    "stage-voto": lit(pink, "#F284AE", `<path d="M250 0h140l200 400H50z" fill="${paper}" opacity=".38"/>` + rect(20, 400, 600, 40, box, 10) + [0, 1, 2, 3, 4].map((i) => who({ x: 90 + i * 115, y: 400, s: i === 2 ? 1.15 : 0.85, fill: [blue, green, paper, purple, teal][i]!, arms: i === 2 ? "up" : i % 2 ? "wave" : "down" })).join("")),

    // 3. the day
    "day-elsewhere": dark(dial(320, 235, 165, 4, night.edge, night.light, night.edge) + rect(228, 252, 60, 62, box, 6) + rect(290, 214, 60, 100, box, 6) + rect(352, 272, 60, 42, box, 6) + word(258, 296, "2", 30, cream) + word(320, 262, "1", 34, cream) + word(320, 32, "00:00", 22, night.light) + word(512, 142, "04:00", 22, night.light) + word(382, 304, "3", 26, cream) +
      nightWho({ x: 320, y: 214, s: 0.55, fill: green, arms: "up", limb: ink }) + nightWho({ x: 560, y: 480, s: 0.9, mood: "sad", look: -7 })),
    "day-voto": lit(blue, "#6C9DF0", dial(320, 235, 165, 24, ink, ink, ink) + [[235, 150], [400, 140], [430, 290], [215, 300], [310, 105]].map(([x, y]) => dot(x!, y!, 4, night.light)).join("") + rect(222, 172, 196, 130, paper, 12) + line("M226 180l94 68 94-68", ink, 6) + word(320, 32, "00:00", 22, ink) + dot(320, 250, 27, box) + tick(319, 251, 0.75, paper) +
      who({ x: 565, y: 485, s: 1, mood: "asleep", arms: "none", turn: 4 }) + word(604, 318, "z", 34, ink) + word(580, 342, "z", 24, ink) + who({ x: 80, y: 475, s: 0.8, fill: green, mood: "asleep", arms: "none" })),

    // 4. places for sale
    "place-elsewhere": dark([[60, 70, 420, sun], [60, 300, 420, night.thing]].map(([x, y, w, c]) => rect(x as number, y as number, w as number, 96, c as string, 14)).join("") + rect(60, 185, 420, 96, night.thing, 14) +
      rect(80, 88, 60, 60, ink, 14) + rect(160, 98, 180, 16, ink, 8) + rect(160, 126, 110, 12, "#B57A0B", 6) + [203, 318].map((y) => rect(80, y, 60, 60, night.edge, 14) + rect(160, y + 10, 200, 16, night.edge, 8) + rect(160, y + 38, 130, 12, night.edge, 6)).join("") +
      at(480, 120, `<path d="M-60 -34h86l34 34-34 34h-86a8 8 0 0 1-8-8v-52a8 8 0 0 1 8-8z" fill="${box}"/>` + dot(34, 0, 7, night.ground) + word(-22, 13, "$", 38, cream), -14, 1.2) + nightWho({ x: 530, y: 490, s: 1, mood: "sad", arms: "hold", look: -7 }) + coin(614, 396, 18)),
    "place-voto": lit(green, "#6FC47B", [[150, -7, [paper, box, sun]], [330, 4, [box, sun, paper]], [510, -3, [sun, paper, box]]].map(([x, t, cs]) => at(x as number, 180, rect(-78, -140, 156, 280, cream, 18) + (cs as string[]).map((c, i) => rect(-62, -124 + i * 88, 56, 72, c === paper ? pink : c, 12) + rect(4, -112 + i * 88, 58, 12, ink, 6) + rect(4, -90 + i * 88, 38, 10, "#B9A98A", 5)).join(""), t as number)).join("") +
      who({ x: 150, y: 480, s: 0.8, fill: purple }) + who({ x: 330, y: 490, s: 1, arms: "up" }) + who({ x: 510, y: 480, s: 0.8, fill: blue, arms: "wave" })),

    // 5. what counts
    "counts-elsewhere": dark([[120, 9], [260, 6], [400, 3], [540, 0]].map(([x, n]) => Array.from({ length: n! }, (_, i) => `<ellipse cx="${x}" cy="${FLOOR - 12 - i * 24}" rx="50" ry="14" fill="#E09A0F"/><ellipse cx="${x}" cy="${FLOOR - 18 - i * 24}" rx="50" ry="14" fill="${sun}"/>`).join("")).join("") +
      nightWho({ x: 120, y: FLOOR - 212, s: 0.75, fill: purple, arms: "up" }) + nightWho({ x: 260, y: FLOOR - 140, s: 0.75, fill: teal }) + nightWho({ x: 400, y: FLOOR - 68, s: 0.75, fill: pink, mood: "flat" }) + nightWho({ x: 540, y: 460, s: 0.95, mood: "sad", look: -7 })),
    "counts-voto": lit(purple, "#A98BEB", [[70, 130, -16], [180, 80, 8], [320, 60, -4], [465, 85, 12], [570, 140, -10]].map(([x, y, t]) => at(x!, y!, `<path d="M0 34C-46 2 -38 -34 -14 -34q10 0 14 12q4-12 14-12c24 0 32 36-14 68z" fill="${box}"/>`, t, 1)).join("") + who({ x: 320, y: 445, s: 1.7, arms: "up" }) +
      who({ x: 95, y: 470, s: 0.9, fill: sun, look: 7, arms: "wave" }) + who({ x: 200, y: 495, s: 0.75, fill: teal, look: 7 }) + who({ x: 450, y: 495, s: 0.75, fill: pink, look: -7 }) + who({ x: 550, y: 470, s: 0.9, fill: green, look: -7 })),

    // the reveal, wide
    reveal: svg(sun, rays(800, 430, ray, 1100) + rect(0, 560, 1600, 80, "#F2A91E") + bigBox(800, 560, 1.7) + [[560, 210, -22], [670, 120, -10], [800, 80, 3], [930, 120, 12], [1040, 210, 24], [800, 220, -4]].map(([x, y, t]) => ballot(x!, y!, t!, 1.25)).join("") +
      who({ x: 400, y: 560, s: 1.6, arms: "up", look: 6 }) + who({ x: 230, y: 565, s: 1.1, fill: green, mood: "wow", look: 6 }) + who({ x: 90, y: 560, s: 0.9, fill: pink, look: 6 }) + who({ x: 1200, y: 560, s: 1.3, fill: blue, arms: "up", look: -6 }) + who({ x: 1370, y: 565, s: 1.1, fill: purple, mood: "wow", look: -6 }) + who({ x: 1510, y: 560, s: 0.9, fill: teal, look: -6 }), 1600, 640),

    // your launch, one picture a step
    "step-link": lit(sun, "#F2A91E", rect(50, 70, 440, 300, paper, 20) + rect(50, 70, 440, 48, ink, 20) + rect(50, 100, 440, 18, ink) + [78, 102, 126].map((x) => dot(x, 94, 7, sun)).join("") + rect(78, 146, 384, 54, cream, 14) + word(98, 181, "crumb.example", 24, ink, "start") + rect(354, 153, 100, 40, box, 20) + tick(403, 174, 0.8, paper) +
      rect(78, 226, 96, 96, pink, 20) + rect(196, 236, 200, 20, ink, 10) + rect(196, 270, 260, 14, "#D9CDB4", 7) + rect(196, 298, 170, 14, "#D9CDB4", 7) + who({ x: 548, y: 490, s: 1.1, arms: "wave", look: -6 })),
    "step-day": lit(blue, "#6C9DF0", rect(60, 90, 420, 330, paper, 20) + rect(60, 90, 420, 70, box, 20) + rect(60, 130, 420, 30, box) + [140, 400].map((x) => rect(x - 7, 66, 14, 48, ink, 7)).join("") + Array.from({ length: 21 }, (_, i) => rect(86 + (i % 7) * 54, 184 + Math.floor(i / 7) * 74, 42, 56, i === 11 ? sun : cream, 10)).join("") + tick(322, 287, 1, box) + who({ x: 548, y: 490, s: 1.1, arms: "up", look: -7 })),
    "step-tell": lit(pink, "#F284AE", `<path d="M250 250l190-110v260L250 310z" fill="${box}"/>` + rect(206, 238, 60, 84, boxDark, 14) + `<ellipse cx="440" cy="270" rx="26" ry="130" fill="${boxDark}"/>` + line("M500 210l54-34M512 270h64M500 330l54 34", ink, 12) + who({ x: 118, y: 455, s: 1.35, arms: "hold", look: 7 }) + line("M231 340l5-20", ink, 11) + who({ x: 560, y: 500, s: 0.7, fill: blue, mood: "wow", look: -7 }) + who({ x: 460, y: 505, s: 0.65, fill: green, look: -7 })),
    "step-live": lit(teal, "#54BFA4", line("M70 400A260 260 0 0 1 570 400", paper, 8, 'stroke-dasharray="2 22"') + dot(320, 140, 48, sun) + dot(105, 290, 26, paper) + dot(535, 290, 34, "#F2874B") + at(320, 290, rect(-150, -60, 300, 120, paper, 24) + `<path d="M-30 58l0 40 40-40z" fill="${paper}"/>` + rect(-120, -30, 190, 16, ink, 8) + rect(-120, 0, 240, 14, "#D9CDB4", 7) + rect(-120, 26, 150, 14, "#D9CDB4", 7)) + who({ x: 250, y: 515, s: 0.95, arms: "wave" }) + who({ x: 420, y: 510, s: 0.75, fill: purple, look: -7 }) + who({ x: 520, y: 505, s: 0.7, fill: pink, look: -7 })),
    "step-after": lit(green, "#6FC47B", rect(330, 70, 230, 300, paper, 18) + [120, 180, 240, 300].map((y, i) => rect(356, y, 34, 34, i < 2 ? box : cream, 9) + (i < 2 ? tick(372, y + 17, 0.65, paper) : "") + rect(406, y + 10, i % 2 ? 100 : 128, 14, i < 2 ? "#D9CDB4" : ink, 7)).join("") + who({ x: 190, y: 470, s: 1.5, arms: "hold", look: 7 }) + line("M318 340l56-70", ink, 12)),
  };
}
