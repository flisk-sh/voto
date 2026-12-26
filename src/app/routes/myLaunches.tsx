import { Badge, Banner, Button, Card, EmptyState, Grid, Heading, HStack, Layout, Link, pixel, proportional, Skeleton, Tab as TabItem, TabList, Table, type TableColumn, Text, Timestamp, useTableSortable, useTableSortableState, VStack } from "@astryxdesign/core";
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

type Row = MyLaunchRow & Record<string, unknown>;
const COMPARATORS = { product: (a: Row, b: Row) => a.listing_name.localeCompare(b.listing_name), day: (a: Row, b: Row) => a.day.localeCompare(b.day), state: (a: Row, b: Row) => stateLine(a).label.localeCompare(stateLine(b).label) };

const columnsFor = (onFix?: (launchId: string) => void | Promise<void>): TableColumn<Row>[] => [
  {
    key: "product",
    header: "Product",
    width: proportional(2),
    sortable: true,
    renderCell: (r) => (
      <VStack gap={0.5}>
        <Link href={`/listings/${r.listing_id}`}>{r.listing_name}</Link>
        {r.is_relaunch ? <Text size="sm" color="secondary">Relaunch</Text> : null}
      </VStack>
    ),
  },
  {
    key: "day",
    header: "Day",
    width: pixel(140),
    sortable: true,
    renderCell: (r) => <Timestamp value={liveAt(r.day)} format="date" timezoneID="America/Los_Angeles" hasTooltip={false} />,
  },
  {
    key: "state",
    header: "State",
    width: proportional(3),
    sortable: true,
    renderCell: (r) => {
      const s = stateLine(r);
      return (
        <VStack gap={1}>
          <HStack gap={2} vAlign="center">
            <Badge label={s.label} variant={s.variant} />
          </HStack>
          <Text size="sm" color="secondary">{s.detail}</Text>
        </VStack>
      );
    },
  },
  {
    key: "actions",
    header: "Actions",
    width: proportional(2),
    renderCell: (r) => <RowActions r={r} onFix={onFix} />,
  },
];

function RowActions({ r, onFix }: { r: MyLaunchRow; onFix?: (launchId: string) => void | Promise<void> }) {
  return (
    <HStack gap={2} wrap="wrap">
      {r.state === "rejected" ? <Button label="Fix it once" size="sm" variant="secondary" onClick={() => onFix?.(r.id)} /> : null}
      {r.state === "revealed" || r.state === "live" || r.state === "pulled" ? <Button label="Results" size="sm" variant="secondary" href={`/me/launches/${r.id}/results`} /> : null}
      {r.state === "scheduled" || r.state === "live" || r.state === "revealed" ? <Button label="Badge" size="sm" variant="secondary" href={`/me/launches/${r.id}/badge`} /> : null}
      {r.state === "scheduled" || r.state === "flagged" ? <Button label={r.needs_day ? "Pick a day" : "Edit"} size="sm" variant="secondary" href={`/submit/form?listing=${r.listing_id}`} /> : null}
    </HStack>
  );
}

function Summary({ rows }: { rows: MyLaunchRow[] }) {
  const n = (tab: Tab) => rows.filter((r) => inTab(r, tab)).length;
  const tiles = [{ label: "All launches", value: rows.length }, { label: "Scheduled", value: n("scheduled") }, { label: "Live", value: n("live") }, { label: "Past", value: n("past") }];
  return (
    <Grid columns={{ minWidth: 160, max: 4, repeat: "fit" }} gap={3}>
      {tiles.map((t) => (
        <Card key={t.label} padding={4}>
          <VStack gap={1}>
            <Text type="label" color="secondary">{t.label}</Text>
            <Heading level={2} accessibilityLevel={3}>{t.value}</Heading>
          </VStack>
        </Card>
      ))}
    </Grid>
  );
}

function LaunchTable({ rows, onFix }: { rows: MyLaunchRow[]; onFix?: (launchId: string) => void | Promise<void> }) {
  const { sortedData, sortConfig } = useTableSortableState<Row>({ data: rows as Row[], comparators: COMPARATORS });
  const sort = useTableSortable<Row>(sortConfig);
  return <Table<Row> data={sortedData} columns={columnsFor(onFix)} idKey="id" density="balanced" hasHover plugins={{ sort }} />;
}

export function MyLaunchesView(v: MyLaunchesViewProps) {
  const tab = v.tab ?? "all";
  const rows = v.rows.filter((r) => inTab(r, tab));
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
            {v.state !== "loading" && v.rows.length ? <Summary rows={v.rows} /> : null}
            <TabList value={tab} onChange={() => {}} hasDivider>
              {TABS.map((t) => (
                <TabItem key={t.id} value={t.id} label={t.label} href={t.id === "all" ? "/me/launches" : `/me/launches?tab=${t.id}`} />
              ))}
            </TabList>
            {v.state === "loading" ? (
              <VStack gap={2}><Skeleton height={64} /><Skeleton height={64} /></VStack>
            ) : v.state === "empty" || !v.rows.length ? (
              <EmptyState title="You have not launched anything yet" description="Paste a link and launch your product in a few minutes." actions={<Button label="Submit a product" href="/submit" variant="primary" />} />
            ) : rows.length === 0 ? (
              <EmptyState title="Nothing here" description="No launches in this tab." />
            ) : (
              <LaunchTable rows={rows} onFix={v.onFix} />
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
