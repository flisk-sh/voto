import { Banner, Button, Card, CodeBlock, Divider, FormLayout, Layout, Link, Spinner, Text, TextInput, VStack } from "@astryxdesign/core";
import { useState } from "react";
import { useLoaderData } from "react-router";
import { Page } from "../components/page";
import { ProductHeading } from "../components/product-heading";
import type { Me } from "../context";

export type ClaimState = "default" | "checking" | "claimed" | "proof_missing" | "unreadable" | "expired" | "failed" | "banned" | "yours";
export interface ClaimLoaderData { me: Me; listingId: string; name: string; logoUrl?: string | null; code: string | null; claimId: string | null; state: "default" | "banned" | "yours"; hasMaker?: boolean; badgeCode: string }

export interface ClaimViewProps {
  state: ClaimState;
  me: Me | null;
  listingId: string;
  name: string;
  logoUrl?: string | null;
  code: string | null;
  badgeCode: string;
  /** Somebody else runs the listing now. Proving the website moves it to the person who proves it (ADR-0022). */
  hasMaker?: boolean;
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
    case "unreadable":
      return <Banner status="warning" title="We could not read your home page." description="It may refuse automated visits, answer slowly, be larger than 1 MB or send visitors to another address. Put the code in /.well-known/voto.txt instead, then try again." endContent={<Button label="Try again" onClick={v.onCheck} />} />;
    case "expired":
      return <Banner status="warning" title="This claim code ran out after 7 days." description="Start the claim again to get a new code." />;
    case "failed":
      return <Banner status="error" title="That did not work." description="Check your connection and try again." />;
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
  const blocked = v.state === "banned" || v.state === "claimed" || v.state === "yours";
  return (
    <Page me={v.me} banner={banner}>
      <Layout
        contentWidth={1120}
        padding={6}
        content={
          <VStack gap={4}>
            <ProductHeading title={`Claim ${v.name}`} name={v.name} logoUrl={v.logoUrl} />
            <Text color="secondary">{v.hasMaker ? "Someone else runs this listing. If this is your product, prove you run the website and the listing becomes yours, with its launches." : "Voto made this listing. Until it is claimed it can be read, but it never launches and takes no votes. Prove you run the website: put the claim code where only you can, then check."}</Text>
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

/** What the page shows when the server refuses a claim step: a listing that is theirs already, a banned account, or whatever fits the step. */
export function claimFailure(answer: { code?: string; details?: { expired?: boolean; unreadable?: boolean } }): ClaimState {
  if (answer.code === "listing.already_claimed") return "yours";
  if (answer.code === "account.banned") return "banned";
  if (answer.code !== "claim.proof_missing") return "failed";
  if (answer.details?.expired) return "expired";
  return answer.details?.unreadable ? "unreadable" : "proof_missing";
}

/** A claim step sent to the server. No answer at all (a lost connection) is a failed step, never a page that waits forever. */
async function step(url: string): Promise<{ ok: true; body: { id: string; code: string } } | { ok: false; state: ClaimState }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" } });
    if (res.status === 401) {
      window.location.assign(`/sign-in?next=${encodeURIComponent(window.location.pathname)}`);
      return { ok: false, state: "default" };
    }
    const body = (await res.json()) as { id: string; code: string };
    return res.ok ? { ok: true, body } : { ok: false, state: claimFailure(body as Parameters<typeof claimFailure>[0]) };
  } catch {
    return { ok: false, state: "failed" };
  }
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
      hasMaker={d.hasMaker}
      onStart={async () => {
        const out = await step(`/api/v1/listings/${d.listingId}/claims`);
        if (!out.ok) return setState(out.state);
        setClaim({ id: out.body.id, code: out.body.code });
        setState("default");
      }}
      onCheck={async () => {
        if (!claim.id) return;
        setState("checking");
        const out = await step(`/api/v1/claims/${claim.id}/check`);
        if (!out.ok && out.state === "expired") setClaim({ id: null, code: null }); // the page offers to start again
        setState(out.ok ? "claimed" : out.state);
      }}
    />
  );
}
