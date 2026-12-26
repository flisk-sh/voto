// theme-voto: Astryx Stone (warm stone and slate; Flisk Sans for headings and body, loaded from the shared flisk.si stylesheet) with Voto's orange accent.
// docs/design-system.md, Token source. Only the accent and the page ground are Voto's own; every other token is Stone's.
import { defineTheme } from "@astryxdesign/core/theme";
import { stoneTheme } from "@astryxdesign/theme-stone/built";

export const SEEDS = { ink: "#0F1B2D", accent: "#C93A12", pageTint: "#FFF7E3" } as const;

const SYSTEM = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export const votoTheme = defineTheme({
  name: "voto",
  extends: stoneTheme,
  // The families go through the typography axis: Stone repeats them in its phone block, which a plain token would not reach.
  // Text is 400; headlines are 450 with letter-spacing -0.016em (HEADLINE_CSS in src/app/render.tsx, because Stone resets the weight tokens in its phone block).
  typography: {
    body: { family: "Flisk Sans", fallbacks: SYSTEM },
    heading: { family: "Flisk Sans", fallbacks: SYSTEM },
    code: { family: "ui-monospace", fallbacks: '"SF Mono", Monaco, Consolas, monospace' },
  },
  tokens: {
    "--color-accent": [SEEDS.accent, "#F2704A"],
    "--color-text-accent": [SEEDS.accent, "#F2704A"],
    "--color-background-body": [SEEDS.pageTint, "#101018"], // the warm ground of every page; cards stay white
    "--color-on-accent": ["#FFFFFF", "#1A0A04"],
  },
});
