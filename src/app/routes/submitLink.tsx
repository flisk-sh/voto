import { Button, Card, FormLayout, Heading, Layout, Link, Spinner, Text, TextInput, VStack } from "@astryxdesign/core";
import { useState } from "react";
import { useLoaderData } from "react-router";
import { Page } from "../components/page";
import type { Me } from "../context";
import { asUrl, isPastedLink, markImportAsked } from "../lib/listing-form";

export type SubmitLinkState = "default" | "importing" | "invalid";
export interface SubmitLinkLoaderData { me: Me; link: string; invalid: boolean }

export interface SubmitLinkViewProps {
  state: SubmitLinkState;
  me: Me | null;
  link: string;
  onLinkChange?: (v: string) => void;
  onSubmit?: () => void;
}

/**
 * SCR-05. One link, one button. The form posts as a plain GET to SCR-06, whose loader does the reading, so it works before
 * any script runs (AC-25). A link that cannot be read continues on SCR-06 as its import_failed state (AC-26).
 */
export function SubmitLinkView(v: SubmitLinkViewProps) {
  const importing = v.state === "importing";
  return (
    <Page me={v.me}>
      <Layout
        contentWidth={640}
        padding={6}
        content={
          <VStack gap={6} hAlign="center">
            <VStack gap={3} hAlign="center">
              <Heading level={1} type="display-2" justify="center" textWrap="balance">Launch your product</Heading>
              <Text color="secondary" justify="center" textWrap="balance">Paste one link: your website, an app store page, a package page, a source repo or a Product Hunt page. We fill in the form for you to check.</Text>
            </VStack>
            <Card padding={6} width="100%">
              <form noValidate method="get" action="/submit/form" onSubmit={v.onSubmit ? (e) => { e.preventDefault(); v.onSubmit?.(); } : undefined}>
                <FormLayout>
                  <TextInput
                    label="Link to your product"
                    htmlName="link"
                    type="url"
                    hasAutoFocus={!v.link}
                    value={v.link}
                    onChange={v.onLinkChange}
                    placeholder="https://"
                    isRequired
                    isDisabled={importing}
                    status={v.state === "invalid" ? { type: "error", message: "That is not a link. Paste an address such as https://example.com." } : undefined}
                  />
                  <Button label={importing ? "Reading the page" : "Fill in the form"} type="submit" variant="primary" isLoading={importing} />
                  {importing ? <Spinner label="Reading the page" /> : null}
                </FormLayout>
              </form>
            </Card>
            <Text size="sm" color="secondary" justify="center">
              No link yet? <Link size="sm" href="/submit/form">Fill in the form by hand</Link>. First launch? <Link size="sm" href="/guide">Read the launch guide</Link>.
            </Text>
          </VStack>
        }
      />
    </Page>
  );
}

function linkState(busy: boolean, invalid: boolean): SubmitLinkState {
  if (busy) return "importing";
  return invalid ? "invalid" : "default";
}

export default function SubmitLinkRoute() {
  const data = useLoaderData() as SubmitLinkLoaderData;
  const [link, setLink] = useState(data.link);
  const [invalid, setInvalid] = useState(data.invalid);
  const [busy, setBusy] = useState(false);
  return (
    <SubmitLinkView
      me={data.me}
      state={linkState(busy, invalid)}
      link={link}
      onLinkChange={(x) => {
        setLink(x);
        setInvalid(false);
      }}
      onSubmit={() => {
        if (!isPastedLink(link)) return setInvalid(true);
        const url = asUrl(link);
        setBusy(true);
        markImportAsked(url); // this click is the ask: the next page reads the link without another one
        window.location.assign(`/submit/form?link=${encodeURIComponent(url)}`);
      }}
    />
  );
}
