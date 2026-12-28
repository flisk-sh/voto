import { Card, HStack, Link, Text, VStack } from "@astryxdesign/core";
import type { PartnerCard } from "../../adapters/ads/client";

/** A card from ads.flisk.si under the board (ADR-0015). It says what it is, has no vote button, and does not look like a launch row.
 * The whole card is the link: an empty layer inside the title's link covers it, so there is one link for a keyboard or a screen reader. Report lies above it. */
export function Partner({ card }: { card: PartnerCard }) {
  return (
    <aside aria-label="From the free ad exchange" style={{ position: "relative" }}>
      <Card padding={4}>
        <HStack gap={4} wrap="wrap" vAlign="center">
          <img src={card.image} alt="" width={176} height={99} loading="lazy" referrerPolicy="no-referrer" style={{ objectFit: "cover", borderRadius: 8 }} />
          <VStack gap={1}>
            <Text color="secondary" size="sm"><Text size="sm" weight="bold">{card.label}</Text> · {card.by} · {card.label === "Sponsored" ? "not a launch" : "not a launch, and nobody paid for it"}</Text>
            <Text weight="bold"><Link href={card.link} target="_blank" rel="sponsored noopener">{card.title}<span aria-hidden="true" data-whole-card="" style={{ position: "absolute", inset: 0 }} /></Link></Text>
            <Text>{card.text}</Text>
            {card.report ? <span style={{ position: "relative", zIndex: 1, alignSelf: "flex-start" }}><Text size="sm"><Link href={card.report} target="_blank" rel="noopener">Report this card</Link></Text></span> : null}
          </VStack>
        </HStack>
      </Card>
    </aside>
  );
}
