import { Badge, Card, Grid, Heading, HStack, Item, Link, Skeleton, Text, VStack } from "@astryxdesign/core";
import { labelOf } from "../lib/labels";
import { ProductLogo } from "./product-logo";

/** A product Voto listed itself: facts only, no launch id, so nothing here can be voted on. */
export interface ListedProduct { id: string; name: string; tagline: string; category: string; logo_url: string | null; from_flisk: boolean }

/** Products under the launches that did not launch here (ADR-0016). The section says so, and has no vote button, count or rank. */
export function Listed({ products, deferRows }: { products: ListedProduct[]; /** The light page: the browser draws the rows. */ deferRows?: boolean }) {
  return (
    <section aria-labelledby="listed-products">
      <VStack gap={3}>
        <VStack gap={1}>
          <Heading level={2} id="listed-products">Products to discover</Heading>
          <Text color="secondary">Voto listed these. They have not launched here, so there is nothing to vote on. Is one yours? Open it and claim it.</Text>
        </VStack>
        {deferRows ? (
          <>
            <Skeleton height={72} />
            <noscript>
              <ul>{products.map((p) => <li key={p.id}><a href={`/listings/${p.id}`}>{p.name}</a>: {p.tagline}</li>)}</ul>
            </noscript>
          </>
        ) : (
          <Grid columns={{ minWidth: 300, max: 3 }} gap={3}>
            {products.map((p) => (
              <div key={p.id} className="voto-lift">
              <Card padding={2}>
                <Item
                  density="spacious"
                  align="start"
                  startContent={<ProductLogo src={p.logo_url} name={p.name} size={48} />}
                  label={<Heading level={3} weight="semibold"><Link weight="semibold" color="primary" href={`/listings/${p.id}`}>{p.name}</Link></Heading>}
                  description={
                    <>
                      <Text>{p.tagline}</Text>
                      <HStack gap={2} wrap="wrap" vAlign="center">
                        <Badge label={labelOf(p.category)} variant="neutral" />
                        {p.from_flisk ? <Badge label="From Flisk" variant="info" /> : null}
                      </HStack>
                    </>
                  }
                />
              </Card>
              </div>
            ))}
          </Grid>
        )}
      </VStack>
    </section>
  );
}
