import { Badge, HStack, Item, Link, Text, Thumbnail } from "@astryxdesign/core";
import type { ReactNode } from "react";

/** A board or results row: listing facts only (LaunchCard in the contract). Never a count, a rank or a voted state on a sealed day. */
export interface LaunchCardData {
  launch_id: string;
  listing_id: string;
  name: string;
  tagline: string;
  category: string;
  kind: string;
  platforms: string[];
  pricing_model: string;
  price_summary: string;
  logo_url?: string | null;
  stars_frozen?: number | null;
}

export function LaunchRow({ launch, trailing, marker }: { launch: LaunchCardData; trailing?: ReactNode; marker?: ReactNode }) {
  return (
    <Item
      marker={marker}
      startContent={<Thumbnail src={launch.logo_url ?? undefined} alt="" label={launch.name} />}
      label={<Link href={`/listings/${launch.listing_id}`}>{launch.name}</Link>}
      description={
        <>
          <Text>{launch.tagline}</Text>
          <HStack gap={2} wrap="wrap">
            <Text color="secondary" size="sm">{launch.price_summary}</Text>
            <Badge label={launch.category} variant="neutral" />
            {launch.platforms.map((p) => (
              <Badge key={p} label={p} variant="neutral" />
            ))}
          </HStack>
        </>
      }
      endContent={trailing}
    />
  );
}
