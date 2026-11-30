import { Badge, Banner, Button, EmptyState, Heading, HStack, Layout, Skeleton, Text, Timestamp, Token, VStack } from "@astryxdesign/core";
import { useLoaderData } from "react-router";
import { addDays } from "../../domain/launch/calendar";
import { type LaunchCardData, LaunchRow } from "../components/launch-row";
import { Page } from "../components/page";
import type { Me } from "../context";
import { formatPt, formatPtDay } from "../lib/time";

export interface ResultItem { rank: number; score: number; launch: LaunchCardData; awards: { period_kind: string; period_key: string; place: number; issued_at: string }[] }
export interface DayResultsData {
  day: string;
  state: "revealed" | "final";
  revealed_at: string;
  corrected_at: string | null;
  correction_note: string | null;
  final_at: string | null;
  items: ResultItem[];
  has_next: boolean;
}
export interface ResultsLoaderData { me: Me | null; results: DayResultsData; today: string }


export type ResultsState = "default" | "corrected" | "final" | "loading" | "empty";

/** Which state the day is in, from the data (the correction date wins over the open window). */
export function resultsState(r: DayResultsData | null): ResultsState {
  if (!r) return "loading";
  if (r.items.length === 0) return "empty";
  if (r.state === "final") return "final";
  return r.corrected_at ? "corrected" : "default";
}

const placeLabel = (a: { period_kind: string; period_key: string; place: number }) => `${a.period_kind} award ${a.place}`;

export function ResultsView({ me, results, state = resultsState(results) }: { me: Me | null; results: DayResultsData | null; state?: ResultsState }) {
  const day = results?.day ?? "";
  return (
    <Page me={me}>
      <Layout contentWidth={1120} padding={6} content={
      <VStack gap={4}>
        <VStack gap={2}>
          {results && state !== "empty" ? (
            <HStack gap={2} vAlign="center">
              <Badge label={state === "final" ? "Final" : state === "corrected" ? "Corrected" : "Revealed"} variant={state === "final" ? "success" : state === "corrected" ? "warning" : "info"} />
              <Text color="secondary" size="sm">Revealed <Timestamp value={results.revealed_at} format="date_time" timezoneID="America/Los_Angeles" /></Text>
            </HStack>
          ) : null}
          <Heading level={1}>{results ? `Results for ${formatPtDay(day)}` : "Results"}</Heading>
        </VStack>
        {state === "default" && results ? <Banner status="info" title="These results may still be corrected." description={`The day closes for corrections 3 days after the reveal (revealed ${formatPt(results.revealed_at)}).`} /> : null}
        {state === "corrected" && results ? <Banner status="warning" title={`These results were corrected on ${formatPt(results.corrected_at!)}.`} description={results.correction_note ?? undefined} /> : null}
        {state === "loading" ? (
          <VStack gap={3} aria-busy="true">
            {[0, 1, 2].map((i) => <Skeleton key={i} height={72} index={i} />)}
          </VStack>
        ) : null}
        {state === "empty" ? <EmptyState title="No launches on this day" description="Nothing launched on this day, so there are no results." actions={<Button label="Back to today" href="/" />} /> : null}
        {results && (state === "default" || state === "corrected" || state === "final") ? (
          <VStack gap={3}>
            {results.items.map((r) => (
              <LaunchRow
                key={r.launch.launch_id}
                launch={r.launch}
                marker={<Token label={`#${r.rank}`} size="lg" color={r.rank === 1 ? "orange" : "default"} />}
                trailing={
                  <HStack gap={2} wrap="wrap">
                    <Text hasTabularNumbers weight="semibold">{`Score ${r.score}`}</Text>
                    {state === "final" ? r.awards.map((a) => <Badge key={`${a.period_kind}${a.period_key}${a.place}`} label={placeLabel(a)} variant="success" />) : null}
                  </HStack>
                }
              />
            ))}
          </VStack>
        ) : null}
        {results ? (
          <HStack gap={2} wrap="wrap">
            <Button label="Previous day" variant="secondary" href={`/days/${addDays(day, -1)}`} />
            <Button label="Today" variant="secondary" href="/" />
          </HStack>
        ) : null}
      </VStack>
      } />
    </Page>
  );
}

export default function DayResultsRoute() {
  const d = useLoaderData() as ResultsLoaderData;
  return <ResultsView me={d.me} results={d.results} />;
}
