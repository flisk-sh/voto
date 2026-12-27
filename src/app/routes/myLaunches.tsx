import { Badge, Banner, Button, Card, EmptyState, Heading, HStack, Layout, Link, Skeleton, Tab as TabItem, TabList, Text, Timestamp, VStack } from "@astryxdesign/core";
import { useLoaderData } from "react-router";
import { liveAt } from "../../domain/launch/calendar";
import { Page } from "../components/page";
import { ProductLogo } from "../components/product-logo";
import type { Me } from "../context";
import { PARTNER_INVITE_LABEL, partnerInvite } from "../lib/partner-invite";
import { formatPt, formatPtDay } from "../lib/time";

export interface MyLaunchRow { id: string; listing_id: string; day: string; state: string; is_relaunch: boolean; reject_reason: string | null; listing_name: string; logo_url?: string | null; website_url?: string | null; /** Waiting on a day that already started without it: the Maker picks a new one. */ needs_day?: boolean }
/** A listing the person claimed and has not launched yet. */
export interface WaitingListing { listing_id: string; name: string; logo_url: string | null }
export interface MyLaunchesLoaderData { me: Me; rows: MyLaunchRow[]; waiting: WaitingListing[]; tab: Tab; changed: { listing_id: string; name: string }[] }

export type Tab = "all" | "scheduled" | "live" | "past";
export const TABS: { id: Tab; label: string }[] = [{ id: "all", label: "All" }, { id: "scheduled", label: "Scheduled" }, { id: "live", label: "Live" }, { id: "past", label: "Past" }];
export type MyLaunchesState = "default" | "price_changed" | "empty" | "loading";

const GROUP: Record<string, Tab> = { scheduled: "scheduled", flagged: "scheduled", rejected: "scheduled", live: "live", revealed: "past", pulled: "past" };
export const inTab = (r: MyLaunchRow, tab: Tab) => tab === "all" || GROUP[r.state] === tab;

/** What a Maker reads about one launch, in words, from its state (AC-07, AC-11, AC-11b). */
export function stateLine(r: MyLaunchRow): { label: string; variant: "info" | "success" | "warning" | "neutral" | "error"; detail: string } {
  switch (r.state) {
    case "live": return { label: "Live", variant: "success", detail: `Live now. Votes are sealed until ${formatPtDay(r.day)} ends.` };
    case "scheduled":
      if (r.needs_day) return { label: "Pick a day", variant: "warning", detail: "A Moderator approved it, but it has no launch day yet. Pick a day 2 to 60 days ahead." };
      return { label: "Scheduled", variant: "info", detail: `Goes live at 00:01 PT on ${formatPtDay(r.day)} (${formatPt(liveAt(r.day))}).` };
    case "flagged": return { label: "Waiting for a Moderator", variant: "warning", detail: "It does not go live until a Moderator approves it." };
    case "rejected": return { label: "Not approved", variant: "error", detail: r.reject_reason ? `Reason: ${r.reject_reason}` : "A Moderator did not approve it." };
    case "revealed": return { label: "Revealed", variant: "neutral", detail: `Results of ${formatPtDay(r.day)} are open.` };
    default: return { label: "Removed", variant: "error", detail: "This launch was removed from its day." };
  }
}

export interface MyLaunchesViewProps {
  state: MyLaunchesState;
  me: Me | null;
  rows: MyLaunchRow[];
  waiting?: WaitingListing[];
  tab?: Tab;
  changed?: { listing_id: string; name: string }[];
  onFix?: (launchId: string) => void | Promise<void>;
}

function RowActions({ r, onFix }: { r: MyLaunchRow; onFix?: (launchId: string) => void | Promise<void> }) {
  const launched = r.state === "scheduled" || r.state === "live" || r.state === "revealed";
  const invite = launched ? partnerInvite(r.website_url, r.listing_name) : null;
  return (
    <HStack gap={2} wrap="wrap">
      {r.state === "rejected" ? <Button label="Edit" size="sm" variant="secondary" href={`/submit/form?listing=${r.listing_id}`} /> : null}
      {r.state === "rejected" ? <Button label="Send for review again" size="sm" variant="secondary" onClick={() => onFix?.(r.id)} /> : null}
      {r.state === "revealed" || r.state === "live" || r.state === "pulled" ? <Button label="Results" size="sm" variant="secondary" href={`/me/launches/${r.id}/results`} /> : null}
      {r.state === "scheduled" || r.state === "live" || r.state === "revealed" ? <Button label="Badge" size="sm" variant="secondary" href={`/me/launches/${r.id}/badge`} /> : null}
      {r.state === "scheduled" || r.state === "flagged" ? <Button label={r.needs_day ? "Pick a day" : "Edit"} size="sm" variant="secondary" href={`/submit/form?listing=${r.listing_id}`} /> : null}
      {invite ? <Button label={PARTNER_INVITE_LABEL} size="sm" variant="secondary" href={invite} /> : null}
    </HStack>
  );
}

/** One launch as a card: it reads the same on a phone, where a table was cut off at the state. */
function LaunchCard({ r, onFix }: { r: MyLaunchRow; onFix?: (launchId: string) => void | Promise<void> }) {
  const s = stateLine(r);
  return (
    <Card padding={4} elevation="low">
      <HStack gap={4} wrap="wrap" justify="between" vAlign="center">
        <HStack gap={4} vAlign="center">
          <ProductLogo src={r.logo_url} name={r.listing_name} />
          <VStack gap={1}>
            <HStack gap={2} wrap="wrap" vAlign="center">
              <Heading level={2}><Link size="lg" weight="semibold" color="primary" href={`/listings/${r.listing_id}`}>{r.listing_name}</Link></Heading>
              <Badge label={s.label} variant={s.variant} />
              {r.is_relaunch ? <Badge label="Relaunch" variant="neutral" /> : null}
            </HStack>
            <Text size="sm" weight="medium">Launch day <Timestamp value={liveAt(r.day)} format="date" timezoneID="America/Los_Angeles" hasTooltip={false} /></Text>
            <Text size="sm" color="secondary">{s.detail}</Text>
          </VStack>
        </HStack>
        <RowActions r={r} onFix={onFix} />
      </HStack>
    </Card>
  );
}

/** A claimed product that has no launch day yet, with the one step that is left. */
function WaitingCard({ l }: { l: WaitingListing }) {
  return (
    <Card padding={4} elevation="low">
      <HStack gap={4} wrap="wrap" justify="between" vAlign="center">
        <HStack gap={4} vAlign="center">
          <ProductLogo src={l.logo_url} name={l.name} />
          <VStack gap={1}>
            <HStack gap={2} wrap="wrap" vAlign="center">
              <Heading level={2}><Link size="lg" weight="semibold" color="primary" href={`/listings/${l.listing_id}`}>{l.name}</Link></Heading>
              <Badge label="Not launched yet" variant="warning" />
            </HStack>
            <Text size="sm" color="secondary">You claimed this listing. Check it and pick a launch day to put it on the front page.</Text>
          </VStack>
        </HStack>
        <Button label="Edit and launch it" size="sm" variant="primary" href={`/submit/form?listing=${l.listing_id}`} />
      </HStack>
    </Card>
  );
}

export function MyLaunchesView(v: MyLaunchesViewProps) {
  const tab = v.tab ?? "all";
  const rows = v.rows.filter((r) => inTab(r, tab));
  const waiting = tab === "all" ? (v.waiting ?? []) : [];
  const banner = v.changed?.length ? (
    <Banner status="warning" title="A price on your pricing page changed." description={`Update the price for ${v.changed.map((c) => c.name).join(", ")}.`} endContent={<Button label="Update the price" href={`/submit/form?listing=${v.changed[0]!.listing_id}&price=1`} />} />
  ) : undefined;
  return (
    <Page me={v.me} banner={banner} current="/me/launches">
      <Layout
        contentWidth={1120}
        padding={6}
        content={
          <VStack gap={5}>
            <HStack gap={3} wrap="wrap" hAlign="between" vAlign="center">
              <Heading level={1}>My launches</Heading>
              {v.rows.length ? <Button label="Submit a product" href="/submit" variant="primary" /> : null}
            </HStack>
            <TabList value={tab} onChange={() => {}} hasDivider>
              {TABS.map((t) => (
                <TabItem key={t.id} value={t.id} label={v.rows.length ? `${t.label} ${v.rows.filter((r) => inTab(r, t.id)).length}` : t.label} href={t.id === "all" ? "/me/launches" : `/me/launches?tab=${t.id}`} />
              ))}
            </TabList>
            {v.state === "loading" ? (
              <VStack gap={2}><Skeleton height={64} /><Skeleton height={64} /></VStack>
            ) : (v.state === "empty" || !v.rows.length) && !v.waiting?.length ? (
              <EmptyState title="You have not launched anything yet" description="Paste a link and launch your product in a few minutes." actions={<Button label="Submit a product" href="/submit" variant="primary" />} />
            ) : rows.length + waiting.length === 0 ? (
              <EmptyState title="Nothing here" description="No launches in this tab." />
            ) : (
              <VStack gap={3}>{waiting.map((l) => <WaitingCard key={l.listing_id} l={l} />)}{rows.map((r) => <LaunchCard key={r.id} r={r} onFix={v.onFix} />)}</VStack>
            )}
            <Text size="sm" color="secondary">Times are Pacific Time.</Text>
          </VStack>
        }
      />
    </Page>
  );
}

function launchesState(d: MyLaunchesLoaderData): "price_changed" | "default" | "empty" {
  if (d.changed.length) return "price_changed";
  return d.rows.length || d.waiting.length ? "default" : "empty";
}

export default function MyLaunchesRoute() {
  const data = useLoaderData() as MyLaunchesLoaderData;
  return (
    <MyLaunchesView
      state={launchesState(data)}
      me={data.me}
      rows={data.rows}
      waiting={data.waiting}
      tab={data.tab}
      changed={data.changed}
      onFix={async (id) => {
        const res = await fetch(`/api/v1/launches/${id}/review-requests`, { method: "POST" });
        if (res.ok) window.location.reload();
      }}
    />
  );
}
