import type { ReactNode } from "react";
import { tintOf } from "../../../theme/brand-css";
import { cssUrl } from "../lib/css-url";
import { labelOf } from "../lib/labels";
import type { LaunchCardData } from "./launch-row";
import { ProductLogo } from "./product-logo";

/** One launch on the board: its logo on a coloured cover, the facts of the listing and the vote. Never a count, a rank or a place. */
export function LaunchCard({ launch, vote }: { launch: LaunchCardData; vote: ReactNode }) {
  return (
    <article className="voto-launch">
      <div className="voto-cover" data-tint={tintOf(launch.name)}>
        {launch.picture_url ? <div className="voto-shot" style={{ backgroundImage: cssUrl(launch.picture_url) }} /> : null}
        <span><ProductLogo src={launch.logo_url} name={launch.name} size={96} /></span>
      </div>
      <div className="voto-launch-text">
        <div>
          <h3 className="voto-name"><a href={`/listings/${launch.listing_id}`}>{launch.name}</a></h3>
          {launch.tagline ? <p className="voto-line">{launch.tagline}</p> : null}
          <p className="voto-meta">{[launch.price_summary, labelOf(launch.category), launch.platforms.map(labelOf).join(", ")].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="voto-vote">{vote}</div>
      </div>
    </article>
  );
}
