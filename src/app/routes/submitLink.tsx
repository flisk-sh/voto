import { Button, FormLayout, Heading, Layout, Link, Spinner, Text, TextInput, VStack } from "@astryxdesign/core";
import { useState } from "react";
import { useLoaderData } from "react-router";
import { Page } from "../components/page";
import type { Me } from "../context";
import { isPastedLink, markImportAsked } from "../lib/listing-form";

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
       contentWidth={1120}
        padding={6}
        content={
          <VStack gap={4}>
            <Heading level={1}>Launch your product</Heading>
            <Text color="secondary">Paste one link: your website, an app store page, a package page, a source repo or a Product Hunt page. We fill in the form for you to check.</Text>
            <form method="get" action="/submit/form" onSubmit={v.onSubmit ? (e) => { e.preventDefault(); v.onSubmit?.(); } : undefined}>
              <FormLayout>
                <TextInput
                  label="Link to your product"
                  htmlName="link"
                  type="url"
                  value={v.link}
                  onChange={v.onLinkChange}
                  placeholder="https://"
                  isRequired
                  isDisabled={importing}
                  status={v.state === "invalid" ? { type: "error", message: "That is not a link. Paste an address that starts with https://." } : undefined}
                />
                <Button label={importing ? "Reading the page" : "Fill in the form"} type="submit" variant="primary" isLoading={importing} />
                {importing ? <Spinner label="Reading the page" /> : null}
                <Text size="sm" color="secondary">
                  No link yet? <Link href="/submit/form">Fill in the form by hand</Link>.
                </Text>
              </FormLayout>
            </form>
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
        setBusy(true);
        markImportAsked(link); // this click is the ask: the next page reads the link without another one
        window.location.assign(`/submit/form?link=${encodeURIComponent(link.trim())}`);
      }}
    />
  );
}
