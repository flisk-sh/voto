import { Heading, HStack } from "@astryxdesign/core";
import { ProductLogo } from "./product-logo";

/** The title of a page about one product (its results, its badge, its claim), with the logo beside it. */
export function ProductHeading({ title, name, logoUrl }: { title: string; name: string; logoUrl?: string | null }) {
  return (
    <HStack gap={4} vAlign="center">
      {name ? <ProductLogo src={logoUrl} name={name} /> : null}
      <Heading level={1}>{title}</Heading>
    </HStack>
  );
}
