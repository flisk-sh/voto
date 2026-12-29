import { Badge, Card, Heading, HStack, Item, Link, Text, Token } from "@astryxdesign/core";
import type { ReactNode } from "react";
import { labelOf } from "../lib/labels";
import { ProductLogo } from "./product-logo";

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
  picture_url?: string | null;
  stars_frozen?: number | null;
}

/** One launch as its own Card: logo, name, tagline, price, category and platforms, with the vote control or the score at the end. */
export function LaunchRow({ launch, trailing, marker }: { launch: LaunchCardData; trailing?: ReactNode; marker?: ReactNode }) {
  return (
    <div className="voto-lift">
    <Card padding={3} elevation="low">
      <Item
        density="spacious"
        align="start"
        marker={marker}
        startContent={<ProductLogo src={launch.logo_url} name={launch.name} />}
        label={
          <Heading level={3}>
            <Link size="lg" weight="semibold" color="primary" href={`/listings/${launch.listing_id}`}>{launch.name}</Link>
          </Heading>
        }
        description={
          <>
            {launch.tagline ? <Text>{launch.tagline}</Text> : null}
            <HStack gap={2} wrap="wrap" vAlign="center">
              <Text color="secondary" size="sm" weight="medium">{launch.price_summary}</Text>
              <Badge label={labelOf(launch.category)} variant="neutral" />
              {launch.platforms.map((p) => (
                <Token key={p} label={labelOf(p)} size="sm" />
              ))}
            </HStack>
          </>
        }
        endContent={trailing}
      />
    </Card>
    </div>
  );
}
