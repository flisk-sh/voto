import { Badge, Button, Card, EmptyState, Heading, Item, Layout, Link, List, Skeleton, Text, VStack } from "@astryxdesign/core";
import { useLoaderData } from "react-router";
import { Page } from "../components/page";
import type { Me } from "../context";
import { formatPt, formatPtDay } from "../lib/time";

export interface CaseItem { id: string; kind: string; state: string; listing_id: string | null; launch_id: string | null; report_reason: string | null; note: string | null; created_at: string }
export interface ModQueueLoaderData { me: Me; denied: boolean; cases: CaseItem[]; hasNext: boolean; next: string | null; correctionDays: string[] }
export type ModQueueState = "default" | "empty" | "loading" | "denied";

export const GROUPS: { kind: string; title: string; open: string }[] = [
  { kind: "flagged_submission", title: "Flagged submissions", open: "Review" },
  { kind: "report", title: "Reports", open: "Decide" },
  { kind: "ban_review", title: "Ban reviews", open: "Look at the votes" },
  { kind: "appeal", title: "Appeals", open: "Decide" },
  { kind: "relaunch_request", title: "Relaunch requests", open: "Decide" },
];
const REASON: Record<string, string> = { spam: "Spam", wrong: "Wrong facts", organized_votes: "Organized votes" };

export interface ModQueueViewProps { state: ModQueueState; me: Me | null; cases: CaseItem[]; correctionDays?: string[]; next?: string | null }

/** SCR-12. A person who is not a Moderator sees nothing about the queue (AC-17). */
export function ModQueueView(v: ModQueueViewProps) {
  if (v.state === "denied")
    return (
      <Page me={v.me}>
        <Layout contentWidth={1120} padding={6} content={<Card padding={4}><VStack gap={3}><Heading level={2}>You do not have access to this page.</Heading><Button label="Back to today" href="/" /></VStack></Card>} />
      </Page>
    );
  const days = v.correctionDays ?? [];
  return (
    <Page me={v.me}>
      <Layout
       contentWidth={1120}
        padding={6}
        content={
          <VStack gap={4}>
            <Heading level={1}>Review queue</Heading>
            {v.state === "loading" ? (
              <VStack gap={2}><Skeleton height={64} /><Skeleton height={64} /></VStack>
            ) : v.state === "empty" || (!v.cases.length && !days.length) ? (
              <EmptyState title="Nothing is waiting" description="New reports, flagged submissions, appeals and relaunch requests show up here." />
            ) : (
              <>
                {GROUPS.map((g) => {
                  const rows = v.cases.filter((c) => c.kind === g.kind);
                  return rows.length ? (
                    <VStack key={g.kind} gap={2}>
                      <Heading level={2}>{g.title} <Badge label={String(rows.length)} variant="neutral" /></Heading>
                      <List>
                        {rows.map((c) => (
                          <Item
                            key={c.id}
                            label={<Link href={`/mod/cases/${c.id}`}>{c.report_reason ? REASON[c.report_reason] ?? c.report_reason : g.title.replace(/s$/, "")}</Link>}
                            description={<><Text>{c.note ?? "No note."}</Text><Text size="sm" color="secondary">{formatPt(c.created_at)}</Text></>}
                            endContent={<Button label={g.open} variant="secondary" href={`/mod/cases/${c.id}`} />}
                          />
                        ))}
                      </List>
                    </VStack>
                  ) : null;
                })}
                {days.length ? (
                  <VStack gap={2}>
                    <Heading level={2}>Correction window <Badge label={String(days.length)} variant="neutral" /></Heading>
                    <Text color="secondary">Days revealed less than 3 days ago can still be re-scored from a ban review.</Text>
                    <List>{days.map((d) => <Item key={d} label={<Link href={`/days/${d}`}>{formatPtDay(d)}</Link>} />)}</List>
                  </VStack>
                ) : null}
                {v.next ? <Link href={`/mod?after=${v.next}`}>More cases</Link> : null}
              </>
            )}
          </VStack>
        }
      />
    </Page>
  );
}

export default function ModQueueRoute() {
  const d = useLoaderData() as ModQueueLoaderData;
  return <ModQueueView state={d.denied ? "denied" : d.cases.length || d.correctionDays.length ? "default" : "empty"} me={d.me} cases={d.cases} correctionDays={d.correctionDays} next={d.next} />;
}
