import { Badge, Banner, Button, Card, EmptyState, Grid, Heading, HStack, InfoTip, Layout, Link, MetadataList, MetadataListItem, ProgressBar, Skeleton, Text, Timestamp, VStack } from "@astryxdesign/core";
import { useLoaderData } from "react-router";
import { Page } from "../components/page";
import { ProductHeading } from "../components/product-heading";
import type { Me } from "../context";
import { formatPtDay } from "../lib/time";

export interface MakerView { votes_received: number; not_counted: { automated: number; coordinated_groups: number; low_trust_accounts: number } }
export interface LaunchResultsData { launch_id: string; day: string; rank: number | null; score: number; corrected_at: string | null; awards: { period_kind: string; period_key: string; place: number }[]; maker_view?: MakerView }
export interface MyResultsLoaderData { me: Me; name: string; logoUrl?: string | null; listingId: string; launchId: string; results: LaunchResultsData | null; sealed: boolean; day: string; pulled: boolean; isMaker: boolean }

export type MyResultsState = "default" | "sealed" | "corrected" | "pulled" | "public_only" | "loading";

/** The three broad groups, each in plain words. Never a voter, never a rule (AC-15, probing abuse case). */
export const GROUPS: { key: keyof MakerView["not_counted"]; label: string; help: string }[] = [
  { key: "automated", label: "Automated", help: "Votes that looked like they came from a script or a bot." },
  { key: "coordinated_groups", label: "Coordinated groups", help: "Votes from accounts that seemed to act together." },
  { key: "low_trust_accounts", label: "Low-trust accounts", help: "Votes from accounts that are too new or too quiet to count in full." },
];

export interface MyResultsViewProps { state: MyResultsState; me: Me | null; name: string; logoUrl?: string | null; listingId: string; day: string; results: LaunchResultsData | null }

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card padding={4}>
      <VStack gap={1}>
        <Text type="label" color="secondary">{label}</Text>
        <Heading level={2} accessibilityLevel={3}>{value}</Heading>
      </VStack>
    </Card>
  );
}

export function MyResultsView(v: MyResultsViewProps) {
  const r = v.results;
  const banner =
    v.state === "sealed" ? <Banner status="info" title="Votes are sealed." description={`Results of ${formatPtDay(v.day)} open after the day ends at 24:00 Pacific Time. Nothing about votes is shown before then.`} />
    : v.state === "corrected" && r?.corrected_at ? <Banner status="warning" title="These results were corrected." description={<>The day was re-scored on <Timestamp value={r.corrected_at} format="date_time" />.</>} />
    : v.state === "pulled" ? <Banner status="error" title="This launch was removed from its day." description={<>See <Link href="/me/notice">your account notice</Link> for the reason and how to appeal.</>} />
    : undefined;
  return (
    <Page me={v.me} banner={banner}>
      <Layout
        contentWidth={1120}
        padding={6}
        content={
          <VStack gap={4}>
            <ProductHeading title={v.name ? `Results for ${v.name}` : "Results"} name={v.name} logoUrl={v.logoUrl} />
            {v.state === "loading" ? (
              <VStack gap={2}><Skeleton height={96} /><Skeleton height={96} /></VStack>
            ) : v.state === "sealed" || v.state === "pulled" || !r ? (
              <EmptyState title={v.state === "pulled" ? "No results for this launch" : "Not yet"} description={v.state === "pulled" ? "It was removed from its day, so it has no rank." : "Come back after the day ends."} />
            ) : (
              <>
                <Grid columns={{ minWidth: 200 }} gap={3}>
                  {r.rank !== null ? <Stat label="Rank" value={r.rank} /> : null}
                  <Stat label="Score" value={r.score} />
                </Grid>
                {r.awards.length ? (
                  <HStack gap={2} wrap="wrap">
                    {r.awards.map((a) => <Badge key={`${a.period_kind}${a.period_key}`} label={`${a.period_kind} ${a.period_key}, place ${a.place}`} variant="success" />)}
                  </HStack>
                ) : null}
                {r.maker_view && v.state !== "public_only" ? (
                  <Card padding={4}>
                    <VStack gap={4}>
                      <Heading level={2}>Your votes</Heading>
                      <MetadataList>
                        <MetadataListItem label="Votes received">{r.maker_view.votes_received}</MetadataListItem>
                        <MetadataListItem label="Votes' worth not counted">{GROUPS.reduce((n, g) => n + r.maker_view!.not_counted[g.key], 0)}</MetadataListItem>
                      </MetadataList>
                      <VStack gap={3}>
                        {GROUPS.map((g) => (
                          <VStack key={g.key} gap={1}>
                            <HStack gap={1} vAlign="center" hAlign="between">
                              <HStack gap={1} vAlign="center">{g.label}<InfoTip content={g.help} label={`What is ${g.label}`} /></HStack>
                              <Text hasTabularNumbers>{r.maker_view!.not_counted[g.key]}</Text>
                            </HStack>
                            <ProgressBar label={g.label} isLabelHidden value={r.maker_view!.not_counted[g.key]} max={Math.max(1, r.maker_view!.votes_received)} variant="warning" />
                          </VStack>
                        ))}
                      </VStack>
                      <Button label="Get the launch badge" href={`/me/launches/${r.launch_id}/badge`} variant="secondary" />
                    </VStack>
                  </Card>
                ) : (
                  <Text color="secondary">Only the rank and the score are public.</Text>
                )}
              </>
            )}
            <Link href={`/listings/${v.listingId}`}>Back to the listing</Link>
          </VStack>
        }
      />
    </Page>
  );
}

export function resultsStateOf(d: MyResultsLoaderData): MyResultsState {
  if (d.sealed) return "sealed";
  if (d.pulled) return "pulled";
  if (!d.isMaker) return "public_only";
  return d.results?.corrected_at ? "corrected" : "default";
}

export default function MyResultsRoute() {
  const d = useLoaderData() as MyResultsLoaderData;
  return <MyResultsView state={resultsStateOf(d)} me={d.me} name={d.name} logoUrl={d.logoUrl} listingId={d.listingId} day={d.day} results={d.results} />;
}
