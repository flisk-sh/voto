// theme-voto: a thin override of theme-neutral (docs/design-system.md, Token source).
// Seeds: ink navy #0F1B2D (text, dark surfaces), Voto orange #C93A12 (accent), page tint #EEF1F4.
import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";

export const SEEDS = { ink: "#0F1B2D", accent: "#C93A12", pageTint: "#EEF1F4" } as const;

export const votoTheme = defineTheme({
  name: "voto",
  extends: neutralTheme,
  tokens: {
    "--color-background-body": [SEEDS.pageTint, "#0B1320"],
    "--color-text-primary": [SEEDS.ink, "#F2F5F9"],
    "--color-accent": [SEEDS.accent, "#F2704A"],
    "--color-text-accent": [SEEDS.accent, "#F2704A"],
    "--color-on-accent": ["#FFFFFF", "#1A0A04"],
  },
});
