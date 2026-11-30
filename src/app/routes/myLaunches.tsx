import { Badge, Banner, Button, EmptyState, Heading, HStack, Item, Layout, Link, List, Skeleton, Text, VStack } from "@astryxdesign/core";
import { useLoaderData } from "react-router";
import { liveAt } from "../../domain/launch/calendar";
import { Page } from "../components/page";
import type { Me } from "../context";
import { formatPt, formatPtDay } from "../lib/time";

export interface MyLaunchRow { id: string; listing_id: string; day: string; state: string; is_relaunch: boolean; reject_reason: string | null; listing_name: string; /** Waiting on a day that already started without it: the Maker picks a new one. */ needs_day?: boolean }
export interface MyLaunchesLoaderData { me: Me; rows: MyLaunchRow[]; tab: Tab; changed: { listing_id: string; name: string }[] }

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
  tab?: Tab;
  changed?: { listing_id: string; name: string }[];
  onFix?: (launchId: string) => void | Promise<void>;
}

export function MyLaunchesView(v: MyLaunchesViewProps) {
  const tab = v.tab ?? "all";
  const rows = v.rows.filter((r) => inTab(r, tab));
  const banner = v.changed?.length ? (
    <Banner status="warning" title="A price on your pricing page changed." description={`Update the price for ${v.changed.map((c) => c.name).join(", ")}.`} endContent={<Button label="Update the price" href={`/submit/form?listing=${v.changed[0]!.listing_id}&price=1`} />} />
  ) : undefined;
  return (
    <Page me={v.me} banner={banner}>
      <Layout
       contentWidth={1120}
        padding={6}
        content={
          <VStack gap={4}>
            <HStack gap={3} wrap="wrap">
              <Heading level={1}>My launches</Heading>
              <Button label="Submit a product" href="/submit" variant="primary" />
            </HStack>
            <nav aria-label="Filter launches">
              <HStack gap={3} wrap="wrap">
                {TABS.map((t) => (
                  <Link key={t.id} href={t.id === "all" ? "/me/launches" : `/me/launches?tab=${t.id}`} aria-current={t.id === tab ? "page" : undefined}>
                    {t.id === tab ? <Text weight="bold">{t.label}</Text> : t.label}
                  </Link>
                ))}
              </HStack>
            </nav>
            {v.state === "loading" ? (
              <VStack gap={2}><Skeleton height={64} /><Skeleton height={64} /></VStack>
            ) : v.state === "empty" || !v.rows.length ? (
              <EmptyState title="You have not launched anything yet" description="Paste a link and launch your product in a few minutes." actions={<Button label="Submit a product" href="/submit" variant="primary" />} />
            ) : rows.length === 0 ? (
              <EmptyState title="Nothing here" description="No launches in this tab." />
            ) : (
              <List>
                {rows.map((r) => {
                  const s = stateLine(r);
                  return (
                    <Item
                      key={r.id}
                      label={<Link href={`/listings/${r.listing_id}`}>{r.listing_name}</Link>}
                      description={<VStack gap={1}><Text>{s.detail}</Text>{r.is_relaunch ? <Text size="sm" color="secondary">Relaunch</Text> : null}</VStack>}
                      startContent={<Badge label={s.label} variant={s.variant} />}
                      endContent={
                        <HStack gap={2} wrap="wrap">
                          {r.state === "rejected" ? <Button label="Fix it once" variant="secondary" onClick={() => v.onFix?.(r.id)} /> : null}
                          {r.state === "revealed" || r.state === "live" || r.state === "pulled" ? <Button label="Results" variant="secondary" href={`/me/launches/${r.id}/results`} /> : null}
                          {r.state === "scheduled" || r.state === "live" || r.state === "revealed" ? <Button label="Badge" variant="secondary" href={`/me/launches/${r.id}/badge`} /> : null}
                          {r.state === "scheduled" || r.state === "flagged" ? <Button label={r.needs_day ? "Pick a day" : "Edit"} variant="secondary" href={`/submit/form?listing=${r.listing_id}`} /> : null}
                        </HStack>
                      }
                    />
                  );
                })}
              </List>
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
  return d.rows.length ? "default" : "empty";
}

export default function MyLaunchesRoute() {
  const data = useLoaderData() as MyLaunchesLoaderData;
  return (
    <MyLaunchesView
      state={launchesState(data)}
      me={data.me}
      rows={data.rows}
      tab={data.tab}
      changed={data.changed}
      onFix={async (id) => {
        const res = await fetch(`/api/v1/launches/${id}/review-requests`, { method: "POST" });
        if (res.ok) window.location.reload();
      }}
    />
  );
}
