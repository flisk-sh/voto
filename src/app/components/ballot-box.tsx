import { BRAND } from "../../../theme/brand-css";

/** Where each ballot hangs above the box: left and top in px, and its turn in degrees. The last one is halfway into the slot. */
const PLACES = [
  [8, 92, -12], [96, 20, 7], [196, 52, -6], [300, 6, 10], [384, 98, 14], [106, 124, 9], [292, 112, -9], [196, 168, 4],
] as const;

/** The logo as a background, so one that does not load leaves a blank ballot and not a broken-image mark. */
const cssUrl = (src: string) => `url("${src.replace(/["\\\s]/g, encodeURIComponent)}")`;

/** The picture of the board: logos of products listed on Voto, over a ballot box. A picture only: it says nothing about votes, so it is hidden from assistive technology. */
export function BallotBox({ logos }: { logos: string[] }) {
  const shown = logos.slice(0, PLACES.length);
  const from = PLACES.length - shown.length; // with few logos the ones nearest the slot stay
  return (
    <div className="voto-box" aria-hidden="true">
      {shown.map((src, i) => {
        const [left, top, turn] = PLACES[from + i] ?? PLACES[0];
        return <span key={src} className="voto-ballot" style={{ left, top, rotate: `${turn}deg`, backgroundImage: cssUrl(src) }} />;
      })}
      <svg viewBox="0 0 480 170" aria-hidden="true">
        <path d="M58 24 86 0h308l28 24z" fill={BRAND.boxDark} />
        <path d="M150 8h180l6 9H144z" fill={BRAND.ink} />
        <path d="M40 24h400a12 12 0 0 1 12 12v134H28V36a12 12 0 0 1 12-12z" fill={BRAND.box} />
        <path d="M208 98l24 24 44-50" fill="none" stroke={BRAND.paper} strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
