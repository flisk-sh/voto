import { Card, HStack, Link, Text, VStack } from "@astryxdesign/core";
import type { PartnerCard } from "../../adapters/ads/client";

/** A card from ads.flisk.si under the board (ADR-0015). It says what it is, has no vote button, and does not look like a launch row. */
export function Partner({ card }: { card: PartnerCard }) {
  return (
    <aside aria-label="From the free ad exchange">
      <Card padding={4}>
        <HStack gap={4} wrap="wrap" vAlign="center">
          <img src={card.image} alt="" width={176} height={99} loading="lazy" referrerPolicy="no-referrer" style={{ objectFit: "cover", borderRadius: 8 }} />
          <VStack gap={1}>
            <Text color="secondary" size="sm"><Text size="sm" weight="bold">{card.label}</Text> · {card.by} · not a launch, and nobody paid for it</Text>
            <Text weight="bold"><Link href={card.link} target="_blank" rel="sponsored noopener">{card.title}</Link></Text>
            <Text>{card.text}</Text>
            {card.report ? <Text size="sm"><Link href={card.report} target="_blank" rel="noopener">Report this card</Link></Text> : null}
          </VStack>
        </HStack>
      </Card>
    </aside>
  );
}
