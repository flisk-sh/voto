import { Badge, Skeleton, VStack } from "@astryxdesign/core";
import { labelOf } from "../lib/labels";
import { ProductLogo } from "./product-logo";

/** A product Voto listed itself: facts only, no launch id, so nothing here can be voted on. */
export interface ListedProduct { id: string; name: string; tagline: string; category: string; logo_url: string | null; from_flisk: boolean }

/** Products under the launches that did not launch here (ADR-0016). The section says so, and has no vote button, count or rank. */
export function Listed({ products, deferRows }: { products: ListedProduct[]; /** The light page: the browser draws the rows. */ deferRows?: boolean }) {
  return (
    <section aria-labelledby="listed-products">
      <VStack gap={5}>
        <VStack gap={2}>
          <h2 className="voto-h2" id="listed-products">Products to discover</h2>
          <p className="voto-sub">Voto listed these. They have not launched here, so there is nothing to vote on. Is one yours? Open it and claim it.</p>
        </VStack>
        {deferRows ? (
          <>
            <Skeleton height={320} />
            <noscript>
              <ul>{products.map((p) => <li key={p.id}><a href={`/listings/${p.id}`}>{p.name}</a>: {p.tagline}</li>)}</ul>
            </noscript>
          </>
        ) : (
          <div className="voto-rows">
            {products.map((p) => (
              <ListedRow key={p.id} product={p} />
            ))}
          </div>
        )}
      </VStack>
    </section>
  );
}

/** One product Voto lists, as an open row: also used at the foot of a product's page. */
export function ListedRow({ product: p }: { product: ListedProduct }) {
  return (
    <article className="voto-row">
      <ProductLogo src={p.logo_url} name={p.name} />
      <div>
        <h3 className="voto-name"><a href={`/listings/${p.id}`}>{p.name}</a></h3>
        <p className="voto-line">{p.tagline}</p>
        <p className="voto-meta">{labelOf(p.category)}{p.from_flisk ? <> <Badge label="From Flisk" variant="neutral" /></> : null}</p>
      </div>
    </article>
  );
}
