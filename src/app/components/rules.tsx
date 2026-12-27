import { VStack } from "@astryxdesign/core";
import type { ReactNode } from "react";
import { BRAND } from "../../../theme/brand-css";

const Tick = ({ x, y, s = 1, color = BRAND.box }: { x: number; y: number; s?: number; color?: string }) => (
  <path d={`M${x - 14 * s} ${y}l${10 * s} ${11 * s} ${19 * s}-${23 * s}`} fill="none" stroke={color} strokeWidth={7 * s} strokeLinecap="round" strokeLinejoin="round" />
);
const Picture = ({ ground, children }: { ground: string; children: ReactNode }) => (
  <svg viewBox="0 0 340 190" aria-hidden="true"><rect width="340" height="190" fill={ground} />{children}</svg>
);

/** An envelope closed with a wax seal. */
const Sealed = () => (
  <Picture ground={BRAND.sun}>
    <rect x="80" y="38" width="180" height="118" rx="12" fill={BRAND.paper} />
    <path d="M82 46l88 64 88-64" fill="none" stroke={BRAND.ink} strokeWidth="5" strokeLinejoin="round" />
    <circle cx="170" cy="112" r="25" fill={BRAND.box} />
    <Tick x={169} y={113} s={0.7} color={BRAND.paper} />
  </Picture>
);
/** The same four products in two orders. */
const Shuffled = () => {
  const row = (y: number, colours: string[]) => colours.map((c, i) => <rect key={c} x={60 + i * 58} y={y} width="46" height="46" rx="12" fill={c} />);
  const [a, b, c, d] = [BRAND.box, BRAND.sun, BRAND.paper, BRAND.ink];
  return <Picture ground="#FFA6C9">{row(38, [a, b, c, d])}{row(106, [c, a, d, b])}</Picture>;
};
/** The box, open, with the ballots out. */
const Opened = () => (
  <Picture ground="#8FB8FF">
    <g transform="rotate(-10 120 70)"><rect x="92" y="28" width="58" height="76" rx="10" fill={BRAND.paper} /><Tick x={119} y={62} /></g>
    <g transform="rotate(8 222 66)"><rect x="192" y="26" width="58" height="76" rx="10" fill={BRAND.paper} /><Tick x={219} y={60} /></g>
    <rect x="142" y="16" width="58" height="84" rx="10" fill={BRAND.paper} /><Tick x={169} y={52} />
    <path d="M70 102 88 86h164l18 16z" fill={BRAND.boxDark} />
    <path d="M64 102h212v88H64z" fill={BRAND.box} />
  </Picture>
);

export const RULES = [
  { title: "Hidden while it runs.", text: "Counts and ranks stay hidden until the day ends, makers included, so nobody wins by being ahead early.", art: <Sealed /> },
  { title: "Your own order.", text: "Everyone gets a different shuffle, so no slot is worth buying.", art: <Shuffled /> },
  { title: "Opened at the end.", text: "After the day ends, results open with every vote counted by how much it can be trusted.", art: <Opened /> },
];

export function HowRankingWorks() {
  return (
    <VStack gap={5}>
      <h2 className="voto-h2">Why your vote matters</h2>
      <div className="voto-grid">
        {RULES.map((r) => (
          <div key={r.title} className="voto-rule">
            {r.art}
            <h3 className="voto-name">{r.title}</h3>
            <p className="voto-line">{r.text}</p>
          </div>
        ))}
      </div>
    </VStack>
  );
}
