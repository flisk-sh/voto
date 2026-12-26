import { Badge, Banner, Button, Card, CodeBlock, Heading, HStack, Layout, Link, Spinner, Text, useClipboard, useToast, VStack } from "@astryxdesign/core";
import { useState } from "react";
import { useLoaderData } from "react-router";
import { Page } from "../components/page";
import { ProductHeading } from "../components/product-heading";
import type { Me } from "../context";

export interface BadgeLoaderData { me: Me; listingId: string; name: string; logoUrl?: string | null; embed: string; imageUrl: string; verifiedAt: string | null; revealed: boolean }
export type BadgeState = "default" | "verifying" | "verified" | "not_found";

/** The snippet a Maker pastes on their site. The image and the link both come from this site; the listing text never goes in. */
export const embedCode = (origin: string, listingId: string) =>
  `<a href="${origin}/listings/${listingId}"><img src="${origin}/badge/${listingId}.svg" alt="Launching on Voto" width="220" height="48"></a>`;

export interface BadgeViewProps {
  state: BadgeState;
  me: Me | null;
  name: string;
  logoUrl?: string | null;
  listingId: string;
  embed: string;
  imageUrl: string;
  revealed?: boolean;
  onVerify?: () => void | Promise<void>;
  onCopy?: () => void | Promise<void>;
}

/** SCR-09. The badge says "Launching today" while sealed and never a count; after the reveal it shows rank and date (AC-27). */
export function BadgeView(v: BadgeViewProps) {
  const { copy, isCopied } = useClipboard({ announce: "Badge code copied." });
  const banner =
    v.state === "not_found" ? <Banner status="warning" title="We could not find the badge on your site yet." description="Publish the code on your website, then try again." endContent={<Button label="Try again" onClick={v.onVerify} />} />
    : v.state === "verified" ? <Banner status="success" title="Badge found. Your listing is marked as verified." />
    : undefined;
  return (
    <Page me={v.me} banner={banner}>
      <Layout
        contentWidth={1120}
        padding={6}
        content={
          <VStack gap={4}>
            <ProductHeading title={`Launch badge for ${v.name}`} name={v.name} logoUrl={v.logoUrl} />
            <Text color="secondary">Put this badge on your website. It says you are launching today while votes are sealed, and shows your rank after the day is revealed.</Text>
            <Card padding={4}>
              <VStack gap={3}>
                <Heading level={3}>Preview</Heading>
                <HStack gap={4} wrap="wrap">
                  <VStack gap={1}>
                    <img src={v.imageUrl} alt="The Voto launch badge" width={220} height={48} />
                    <Text size="sm" color="secondary">{v.revealed ? "Shows rank and date" : "While votes are sealed"}</Text>
                  </VStack>
                </HStack>
                <CodeBlock code={v.embed} title="Badge code" hasLanguageLabel={false} hasCopyButton={false} isWrapped width="100%" />
                <HStack gap={2} wrap="wrap">
                  <Button label={isCopied ? "Copied" : "Copy"} variant="secondary" onClick={async () => { if (await copy(v.embed)) await v.onCopy?.(); }} />
                  <Button label="Check my website" variant="primary" isLoading={v.state === "verifying"} onClick={v.onVerify} />
                  {v.state === "verified" ? <Badge label="Verified" variant="success" /> : null}
                </HStack>
                {v.state === "verifying" ? <Spinner label="Checking your website" /> : null}
              </VStack>
            </Card>
            <Link href="/me/launches">Back to my launches</Link>
          </VStack>
        }
      />
    </Page>
  );
}

export default function BadgeRoute() {
  const d = useLoaderData() as BadgeLoaderData;
  const toast = useToast();
  const [state, setState] = useState<BadgeState>(d.verifiedAt ? "verified" : "default");
  return (
    <BadgeView
      state={state}
      me={d.me}
      name={d.name}
      logoUrl={d.logoUrl}
      listingId={d.listingId}
      embed={d.embed}
      imageUrl={d.imageUrl}
      revealed={d.revealed}
      onCopy={async () => {
        toast({ body: "Badge code copied." });
      }}
      onVerify={async () => {
        setState("verifying");
        const res = await fetch(`/api/v1/listings/${d.listingId}/badge-verification`, { method: "POST" });
        if (res.ok) {
          toast({ body: "Badge found." });
          setState("verified");
        } else setState("not_found");
      }}
    />
  );
}

