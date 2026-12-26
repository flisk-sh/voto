import { Banner, Button, Card, CodeBlock, Divider, FormLayout, Layout, Link, Spinner, Text, TextInput, VStack } from "@astryxdesign/core";
import { useState } from "react";
import { useLoaderData } from "react-router";
import { Page } from "../components/page";
import { ProductHeading } from "../components/product-heading";
import type { Me } from "../context";

export type ClaimState = "default" | "checking" | "claimed" | "proof_missing" | "already_claimed" | "banned" | "yours";
export interface ClaimLoaderData { me: Me; listingId: string; name: string; logoUrl?: string | null; code: string | null; claimId: string | null; state: "default" | "already_claimed" | "banned" | "yours"; badgeCode: string }

export interface ClaimViewProps {
  state: ClaimState;
  me: Me | null;
  listingId: string;
  name: string;
  logoUrl?: string | null;
  code: string | null;
  badgeCode: string;
  onCheck?: () => void | Promise<void>;
  /** Starts the claim (a POST from the button, never from opening the page). */
  onStart?: () => void | Promise<void>;
}

function claimBanner(v: ClaimViewProps) {
  switch (v.state) {
    case "claimed":
      return <Banner status="success" title="You are now the Maker of this listing." endContent={<Button label="Edit and launch it" href={`/submit/form?listing=${v.listingId}`} />} />;
    case "proof_missing":
      return <Banner status="warning" title="We could not find the claim code on your site yet." description="Put it in a meta tag on your home page or in /.well-known/voto.txt, then try again." endContent={<Button label="Try again" onClick={v.onCheck} />} />;
    case "already_claimed":
      return <Banner status="info" title="This listing already has a Maker." description="If this is your product, contact us and we will look at it." />;
    case "yours":
      return <Banner status="info" title="You already run this listing." endContent={<Button label="Edit your listing" href={`/submit/form?listing=${v.listingId}`} />} />;
    case "banned":
      return <Banner status="error" title="Your account is banned, so it cannot claim listings." endContent={<Link href="/me/notice">See why and how to appeal</Link>} />;
    default:
      return undefined;
  }
}

/** SCR-10. Prove you run the website by putting the claim code in a meta tag or in /.well-known/voto.txt (AC-30; the badge alone does not prove a claim, R28). */
export function ClaimView(v: ClaimViewProps) {
  const banner = claimBanner(v);
  const blocked = v.state === "already_claimed" || v.state === "banned" || v.state === "claimed" || v.state === "yours";
  return (
    <Page me={v.me} banner={banner}>
      <Layout
        contentWidth={1120}
        padding={6}
        content={
          <VStack gap={4}>
            <ProductHeading title={`Claim ${v.name}`} name={v.name} logoUrl={v.logoUrl} />
            <Text color="secondary">Voto made this listing. Until it is claimed it can be read, but it never launches and takes no votes. Prove you run the website: put the claim code where only you can, then check.</Text>
            {blocked ? null : v.code === null ? (
              <Card padding={4}>
                <VStack gap={3}>
                  <Text>Starting a claim makes a claim code for you. It stays valid for 7 days.</Text>
                  <Button label="Start the claim" variant="primary" onClick={v.onStart} />
                </VStack>
              </Card>
            ) : (
              <Card padding={4}>
                <FormLayout>
                  <Text weight="bold">1. Put this meta tag in the head of your home page</Text>
                  <CodeBlock code={`<meta name="voto-claim" content="${v.code ?? ""}">`} title="Meta tag" hasLanguageLabel={false} isWrapped width="100%" />
                  <Divider />
                  <Text weight="bold">2. Or make the file /.well-known/voto.txt with this code as a line</Text>
                  <TextInput label="Claim code" value={v.code ?? ""} isReadOnly />
                  <Button label="Check my website" variant="primary" isLoading={v.state === "checking"} onClick={v.onCheck} />
                  {v.state === "checking" ? <Spinner label="Checking your website" /> : null}
                </FormLayout>
              </Card>
            )}
            <Link href={`/listings/${v.listingId}`}>Back to the listing</Link>
          </VStack>
        }
      />
    </Page>
  );
}

/** What the page shows when the server refuses a claim step: a claim someone else holds, a banned account, or whatever fits the step. */
function claimFailure(code: string | undefined, otherwise: ClaimState): ClaimState {
  if (code === "listing.already_claimed") return "already_claimed";
  if (code === "account.banned") return "banned";
  return otherwise;
}

export default function ClaimRoute() {
  const d = useLoaderData() as ClaimLoaderData;
  const [state, setState] = useState<ClaimState>(d.state);
  const [claim, setClaim] = useState<{ id: string | null; code: string | null }>({ id: d.claimId, code: d.code });
  return (
    <ClaimView
      state={state}
      me={d.me}
      listingId={d.listingId}
      name={d.name}
      logoUrl={d.logoUrl}
      code={claim.code}
      badgeCode={d.badgeCode}
      onStart={async () => {
        const res = await fetch(`/api/v1/listings/${d.listingId}/claims`, { method: "POST" });
        if (res.ok) {
          const c = (await res.json()) as { id: string; code: string };
          return setClaim({ id: c.id, code: c.code });
        }
        const code = ((await res.json().catch(() => ({}))) as { code?: string }).code;
        setState(claimFailure(code, state));
      }}
      onCheck={async () => {
        if (!claim.id) return;
        setState("checking");
        const res = await fetch(`/api/v1/claims/${claim.id}/check`, { method: "POST", headers: { "content-type": "application/json" } });
        if (res.ok) return setState("claimed");
        const code = ((await res.json().catch(() => ({}))) as { code?: string }).code;
        setState(claimFailure(code, "proof_missing"));
      }}
    />
  );
}
